import fs from "node:fs";
import assert from "node:assert/strict";
const [referencePath,actualPath]=process.argv.slice(2);
assert.ok(referencePath&&actualPath,"node scripts/cloud-typography-compare.mjs <reference-json> <actual-json>");
const ref=JSON.parse(fs.readFileSync(referencePath,"utf8")), actual=JSON.parse(fs.readFileSync(actualPath,"utf8"));
for(const e of [ref,actual]){
  assert.equal(e.repeatIdentical,true);assert.equal(e.missingFontRejected,true);
  assert.match(e.provenance.browserVersion,/\b149\.0\.7790\.0\b/);
  assert.match(e.provenance.browserSha256,/^[0-9a-f]{64}$/);
  assert.equal(e.candidate.metrics.candidate,true);assert.equal(e.candidate.metrics.orphan,false);
  assert.equal(e.candidate.metrics.route.length,5);
  assert.match(e.candidate.metrics.hanzi.family,/Noto Sans SC Variable/);
  assert.match(e.candidate.metrics.pinyin.family,/Inter Variable/);
  assert.match(e.candidate.metrics.caption.family,/Inter Variable/);
  assert.ok(e.candidate.platformFonts&&Object.keys(e.candidate.platformFonts).length===8,"real CDP glyph fonts required");
  for(const [k,fonts] of Object.entries(e.candidate.platformFonts)){
    const family=k==="route-4"||k==="hanzi"?/Noto Sans SC/i:/Inter/i;
    assert.ok(fonts.length&&fonts.every(f=>f.isCustomFont&&f.glyphCount>0&&family.test(f.familyName)),"unexpected actual glyph fallback: "+k);
  }
}
for(const key of ["lockSha256","fixtureSha256","fontLicenses"])assert.deepEqual(actual.provenance[key],ref.provenance[key],key);
const a=actual.candidate.metrics,r=ref.candidate.metrics;
assert.deepEqual(actual.candidate.platformFonts,ref.candidate.platformFonts,"actual CDP glyph fonts and counts changed");
const rows=[...a.route,a.hanzi,a.pinyin,a.caption], expected=[...r.route,r.hanzi,r.pinyin,r.caption];
let worst=0;
for(const [i,x] of rows.entries()){
  const y=expected[i];
  assert.equal(x.family,y.family,"font stack");assert.equal(x.weight,y.weight,"font weight");
  assert.ok(Math.abs(x.size-y.size)<=.5,"font size tolerance row "+i);
  for(const k of ["x","y","w","h"]){assert.ok(Number.isFinite(x[k])&&Number.isFinite(y[k]));const d=Math.abs(x[k]-y[k]);worst=Math.max(worst,d);assert.ok(d<=1.5,"line/glyph rect tolerance row "+i+" "+k+" delta "+d);}
}
console.log(JSON.stringify({candidateGeometry:"PASS",maxDeltaCssPx:worst,platforms:[ref.provenance.platform,actual.provenance.platform],note:"Synthetic geometry only, not proof of actual approved video parity."}));
