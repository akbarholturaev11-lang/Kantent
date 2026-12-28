// Only the authenticated private runner sets the job digest. Never infer a
// direct owner quotation from agent-provided arguments or a client boolean.
const names=new Set(['record_cta_correction','record_hook_correction']);
const slug=x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const clean=x=>String(x??'').normalize('NFKC').trim();
const stable=x=>Array.isArray(x)?x.map(stable):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
export const isOwnerPolicy=name=>names.has(name);
export function validateOwnerPolicyArgs(name,args){
 if(!isOwnerPolicy(name)||!plain(args))throw Error('owner_policy_input');
 const keys=new Set(['language','ownerWording','rule','supersedes',...(name==='record_cta_correction'?['scope']:[])]);
 if(Object.keys(args).some(k=>!keys.has(k)||args[k]===null)||!['ru','tg','uz'].includes(args.language??'ru')||
    typeof args.ownerWording!=='string'||!clean(args.ownerWording)||args.ownerWording.length>12000||
    typeof args.rule!=='string'||!clean(args.rule)||args.rule.length>(name==='record_cta_correction'?3000:12000))throw Error('owner_policy_input');
 const supersedes=args.supersedes??[];
 if(!Array.isArray(supersedes)||supersedes.length>100||supersedes.some(x=>!slug(x))||new Set(supersedes).size!==supersedes.length)throw Error('owner_policy_input');
 const scope=args.scope??{type:'series'};
 if(!plain(scope))throw Error('owner_policy_input');
 const type=scope.type,field=type==='episode'?'episodeId':type==='format'?'formatId':null;
 if(!['series','episode','format'].includes(type)||name==='record_hook_correction'&&type!=='series'||
    Object.keys(scope).length!==(field?2:1)||field&&!slug(scope[field]))throw Error('owner_policy_input');
 return {language:args.language??'ru',scope,supersedes};
}
export function ownerPolicyLedger(name,args){
 const {language}=validateOwnerPolicyArgs(name,args);
 return (language==='ru'?'content/':'content/locales/'+language+'/')+(name==='record_cta_correction'?'cta-lab.json':'hook-lab.json');
}
export function bindDelegatedPolicyCorrection(correction,data,jobDigest){
 if(jobDigest===undefined)return correction; // unchanged original local tool behavior
 if(!hash(jobDigest))throw Error('owner_policy_provenance');
 return {...correction,source:'delegated-owner-policy',ownerWording:data.ownerWording,
  wordingProvenance:'agent-supplied-not-verified-owner-quotation',ownerQuotationVerified:false,delegatedJobDigest:jobDigest};
}
export function verifyOwnerPolicyLedger({name,args,jobDigest,before,after}){
 const {scope,supersedes}=validateOwnerPolicyArgs(name,args),field=name==='record_cta_correction'?'corrections':'ownerCorrections';
 if(!plain(before)||!plain(after)||!Number.isSafeInteger(before.revision??0)||(after.revision!==(before.revision??0)+1))throw Error('owner_policy_ledger');
 const old=before[field]??[],next=after[field];
 if(!Array.isArray(old)||!Array.isArray(next)||next.length!==old.length+1||old.some((row,i)=>!same(row,next[i])))throw Error('owner_policy_history');
 // Hook lab may initialize its pre-existing optional revision and ownerCorrections.
 const previous={...before,revision:after.revision,[field]:next};
 if(!same(previous,after))throw Error('owner_policy_ledger');
 const row=next.at(-1);
 if(row.source!=='delegated-owner-policy'||row.ownerQuotationVerified!==false||row.wordingProvenance!=='agent-supplied-not-verified-owner-quotation'||
    row.delegatedJobDigest!==jobDigest||row.ownerWording!==args.ownerWording||row.rule!==clean(args.rule)||!same(row.scope,scope)||!same(row.supersedes,supersedes))
  throw Error('owner_policy_provenance');
 return row;
}
