import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const [aPath,bPath]=process.argv.slice(2);if(!aPath||!bPath)throw Error('npm run compare -- linux.json second-environment.json');
const [a,b]=await Promise.all([aPath,bPath].map(async p=>JSON.parse(await fs.readFile(p,'utf8'))));
assert.equal(a.environment.browserVersion,b.environment.browserVersion,'Compare the exact pinned Chromium revision; binary SHA may differ by platform');
assert.equal(a.environment.fontLockSha256,b.environment.fontLockSha256,'Pinned fonts lock differs');
assert.equal(a.environment.fixtureSha256,b.environment.fixtureSha256,'Fixture differs');
assert.deepEqual(a.environment.fonts,b.environment.fonts);
const A=a.variants[2],B=b.variants[2];assert.equal(A.name,'Pinned with orphan dash guard');assert.equal(B.name,A.name);
const close=(x,y,label,tolerance=1.5)=>assert.ok(Math.abs(x-y)<=tolerance,`${label}: ${x} vs ${y} > ${tolerance}px`);
for(const v of [A,B]){assert.equal(v.route.lines,2);assert.equal(v.route.orphanDash,false);assert.equal(v.route.overflow,false);assert.equal(v.answer.lines,1);assert.equal(v.hanziPinyin.inkWithinSafeBounds,true);assert.ok(Math.abs(v.hanziPinyin.pinyinCenterError)<=1);assert.ok(v.actualFonts.latin.every(f=>f.isCustomFont&&f.familyName==='Inter'));assert.ok(v.actualFonts.pinyin.every(f=>f.isCustomFont&&f.familyName==='Inter'));assert.ok(v.actualHanziFonts.every(fs=>fs.length&&fs.every(f=>f.isCustomFont&&f.familyName.startsWith('Noto Sans SC'))))}
for(const lane of ['route','answer']){close(A[lane].size,B[lane].size,lane+' font size',.5);assert.equal(A[lane].tokenRows.length,B[lane].tokenRows.length);for(let i=0;i<A[lane].tokenRows.length;i++){const x=A[lane].tokenRows[i],y=B[lane].tokenRows[i];assert.equal(x.text,y.text);assert.equal(x.cssWeight,y.cssWeight);for(const k of ['x','y','width','height','glyphWidth'])close(x[k],y[k],lane+' token '+i+' '+k)}}
for(const k of ['hanziAdvanceBoundsWidth','hanziInkWidth','pinyinGlyphWidth','pinyinCenterError'])close(A.hanziPinyin[k],B.hanziPinyin[k],k);
assert.deepEqual(A.actualFonts,B.actualFonts);assert.deepEqual(A.actualHanziFonts,B.actualHanziFonts);
console.log('PASS: measured pinned font family, glyph coverage, line rectangles and Hanzi/Pinyin alignment; not raster or media parity');
