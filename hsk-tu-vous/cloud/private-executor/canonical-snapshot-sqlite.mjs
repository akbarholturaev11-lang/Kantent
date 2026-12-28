// Offline reference implementation of the private-snapshot-store contract.
// This SQLite store is NOT a Cloudflare/D1/R2 deployment or a substitute for
// real owner OAuth. It is used for restart/CAS/receipt acceptance in tests.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {verifiedSnapshot} from './canonical-workspace.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
export function openOfflineSnapshotStore(file){
 const db=new DatabaseSync(file);db.exec(`
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS heads(owner TEXT PRIMARY KEY, epoch INTEGER NOT NULL, digest TEXT NOT NULL, manifest TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS blobs(owner TEXT NOT NULL, sha TEXT NOT NULL, value BLOB NOT NULL, PRIMARY KEY(owner,sha));
 CREATE TABLE IF NOT EXISTS jobs(owner TEXT NOT NULL,digest TEXT NOT NULL,epoch INTEGER NOT NULL,previous TEXT NOT NULL,fence INTEGER NOT NULL,lease INTEGER NOT NULL,result TEXT,PRIMARY KEY(owner,digest));`);
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const x=f();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}};
 const head=o=>db.prepare('SELECT * FROM heads WHERE owner=?').get(o);
 const jobrow=j=>db.prepare('SELECT * FROM jobs WHERE owner=? AND digest=?').get(j.ownerId,j.digest);
 const valid=(j,r,h)=>h?.epoch===j.epoch&&h.digest===j.snapshotDigest&&r?.epoch===j.epoch&&r.previous===j.snapshotDigest;
 return{
  close:()=>db.close(),
  seed(manifest,epoch){const s=verifiedSnapshot(manifest);db.prepare('INSERT INTO heads VALUES(?,?,?,?)').run(manifest.ownerId,epoch,s.digest,JSON.stringify(s.value));return s.digest},
  snapshot(owner){const h=head(owner);return h&&{epoch:h.epoch,digest:h.digest,manifest:JSON.parse(h.manifest)}},
  changeEpoch(owner,epoch){db.prepare('UPDATE heads SET epoch=? WHERE owner=?').run(epoch,owner)},
  claim(j){return tx(()=>{
   const h=head(j.ownerId),row=jobrow(j);if(h?.epoch!==j.epoch)return{state:'blocked',reason:'stale-epoch'};
   if(row?.result&&row.epoch===j.epoch&&row.previous===j.snapshotDigest)return{state:'replay',result:JSON.parse(row.result)};
   if(h.digest!==j.snapshotDigest)return{state:'blocked',reason:'stale-snapshot'};
   if(row?.lease>Date.now())return{state:'blocked',reason:'active-lease'};
   const f=(row?.fence??0)+1,lease=Date.now()+60000;
   db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?,NULL) ON CONFLICT(owner,digest) DO UPDATE SET fence=excluded.fence,lease=excluded.lease').run(j.ownerId,j.digest,j.epoch,j.snapshotDigest,f,lease);
   return{state:'claimed',fence:f,manifest:JSON.parse(h.manifest)};
  })},
  readBlob(owner,hash,bytes){const b=db.prepare('SELECT value FROM blobs WHERE owner=? AND sha=?').get(owner,hash)?.value;
   if(!b||b.length!==bytes||sha(b)!==hash)throw Error('blob-missing');return b},
  putBlob({ownerId,sha256,bytes}){if(!(bytes instanceof Uint8Array)||sha(bytes)!==sha256)throw Error('blob-mismatch');
   db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?,?)').run(ownerId,sha256,bytes);
   const b=db.prepare('SELECT value FROM blobs WHERE owner=? AND sha=?').get(ownerId,sha256)?.value;
   if(!b||b.length!==bytes.length||sha(b)!==sha256)throw Error('blob-conflict');return{ownerId,sha256,bytes:b.length};},
  commit(j,f,p){return tx(()=>{
   const r=jobrow(j),h=head(j.ownerId);if(!valid(j,r,h)||r.fence!==f||r.lease<=Date.now()||r.result)throw Error('stale-commit');
   const next=verifiedSnapshot(p.next),q=p.receipt;
   if(p.state!=='prepared'||q.ownerId!==j.ownerId||q.epoch!==j.epoch||q.jobDigest!==j.digest||q.snapshotDigest!==j.snapshotDigest||q.nextDigest!==next.digest||next.value.ownerId!==j.ownerId||next.value.sourceRevision!==JSON.parse(h.manifest).sourceRevision||q.sourceRevision!==next.value.sourceRevision)throw Error('receipt-mismatch');
   for(const e of next.value.entries)if(!e.deleted){const b=db.prepare('SELECT value FROM blobs WHERE owner=? AND sha=?').get(j.ownerId,e.sha256)?.value;
    if(!b||b.length!==e.bytes||sha(b)!==e.sha256)throw Error('unverified-blob');}
   const result={state:'committed',value:p.value,receipt:q};
   const x=db.prepare('UPDATE heads SET digest=?,manifest=? WHERE owner=? AND epoch=? AND digest=?').run(next.digest,JSON.stringify(next.value),j.ownerId,j.epoch,j.snapshotDigest);
   if(x.changes!==1)throw Error('cas-failed');
   const z=db.prepare('UPDATE jobs SET result=?,lease=0 WHERE owner=? AND digest=? AND fence=? AND result IS NULL').run(JSON.stringify(result),j.ownerId,j.digest,f);
   if(z.changes!==1)throw Error('receipt-cas-failed');return result;
  })},
  release(j,f){db.prepare('UPDATE jobs SET lease=0 WHERE owner=? AND digest=? AND fence=? AND result IS NULL').run(j.ownerId,j.digest,f)}
 };
}
