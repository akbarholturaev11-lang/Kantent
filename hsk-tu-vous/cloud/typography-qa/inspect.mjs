import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
const root=process.cwd();
const hashFile=async file=>{const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex')};
for(const k of ['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy'])delete process.env[k];
process.env.NO_PROXY='127.0.0.1,localhost,::1';
process.env.no_proxy=process.env.NO_PROXY;
const browser=path.resolve(process.env.KANTENT_TYPOGRAPHY_BROWSER_EXECUTABLE||'chrome-headless-shell-linux64/chrome-headless-shell');
const expectedBrowserSha=process.env.KANTENT_TYPOGRAPHY_EXPECT_BROWSER_SHA256||(process.platform==='linux'&&process.arch==='x64'?'47e823e3a14b431ffa8dc88f97db6a854cd92e04800c01fc765c16a18d393d72':null);
assert.match(expectedBrowserSha||'',/^[a-f0-9]{64}$/,'Review the exact official pinned browser binary SHA for this platform first');
const browserSha=await hashFile(browser);assert.equal(browserSha,expectedBrowserSha,'Browser SHA256 is not the approved pinned binary');
const browserVersion=execFileSync(browser,['--version'],{encoding:'utf8'}).trim();
assert.match(browserVersion,/149\.0\.7790\.0$/,'Unexpected Chromium revision');
const lock=JSON.parse(await fs.readFile('package-lock.json','utf8'));
const fonts={};
for(const [name,version,integrity]of [
 ['inter','6.0.1','sha512-VFakf7imBMTVCdtuReS2pq/Bg7oD+aN6iEl50LgA9Xtw8+IiI94JDRfTNhzbtSrOB5a30GddSB0xLOxqvaa8Hw=='],
 ['noto-sans-sc','6.0.0','sha512-7ukq47X81+lp2uwxGYx6dETci1sVB0NifOSPudREu93I00wl4BWDehfxy9s3PKLniLbu/xQefFqWTbbMC8mZrg==']]){
 const dir='node_modules/@fontsource-variable/'+name;
 const item=lock.packages[dir];assert.equal(item.version,version);assert.equal(item.integrity,integrity);
 const license=await fs.readFile(dir+'/LICENSE','utf8');assert.match(license,/SIL OPEN FONT LICENSE Version 1.1/);
 fonts[name]={version,integrity,license:'OFL-1.1',licenseSha256:await hashFile(dir+'/LICENSE')};
}

const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{const rel=req.url==='/'?'fixture.html':decodeURIComponent(req.url.split('?')[0].slice(1));if(!/^fixture\.html$|^node_modules\/@fontsource-variable\/(inter|noto-sans-sc)\/(index\.css|files\/[a-zA-Z0-9._-]+\.woff2)$/.test(rel)){res.writeHead(404).end();return}const data=await fs.readFile(path.join(root,rel));res.writeHead(200,{'Content-Type':mime[path.extname(rel)]||'application/octet-stream'});res.end(data)}catch{res.writeHead(404).end()}});
server.listen(0,'127.0.0.1');await once(server,'listening');
const child=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-component-update','--no-first-run','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+path.join(root,'chrome-profile'),'about:blank'],{stdio:['ignore','ignore','pipe'],env:{...process.env,NO_PROXY:'127.0.0.1,localhost,::1'}});
let stderr='';let browserPort;
try{
 const wsEndpoint=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Browser start timeout')),10000);child.stderr.on('data',d=>{stderr+=d;const m=stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});child.on('exit',()=>{clearTimeout(timer);reject(Error('Browser exited: '+stderr.slice(-1200)))})});
 browserPort=new URL(wsEndpoint).port;
 const tabs=await (await fetch('http://127.0.0.1:'+browserPort+'/json/list')).json();const tab=tabs.find(t=>t.type==='page');const ws=new WebSocket(tab.webSocketDebuggerUrl);await once(ws,'open');let seq=0;const pending=new Map();ws.addEventListener('message',e=>{const d=JSON.parse(e.data);if(d.id&&pending.has(d.id)){const p=pending.get(d.id);pending.delete(d.id);d.error?p.reject(Error(d.error.message)):p.resolve(d.result)}});const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 await cdp('Page.enable');await cdp('DOM.enable');await cdp('CSS.enable');await cdp('Runtime.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:4368,height:1240,deviceScaleFactor:1,mobile:false});
 await cdp('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 let result;for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,250));const ready=await cdp('Runtime.evaluate',{expression:'Boolean(window.fixtureReady)',returnByValue:true});if(ready.result.value){result=await cdp('Runtime.evaluate',{expression:'window.fixtureReady',awaitPromise:true,returnByValue:true});break}}if(!result?.result?.value)throw Error('No fixture metrics');
 const metrics=result.result.value;const doc=await cdp('DOM.getDocument');
 for(let i=0;i<4;i++){const v=metrics.variants[i];v.actualFonts={};for(const [name,selector] of [['latin','#fixture'+i+' .route .token span'],['hanzi','#fixture'+i+' .hanzi-glyph'],['pinyin','#fixture'+i+' .pinyin']]){const x=await cdp('DOM.querySelector',{nodeId:doc.root.nodeId,selector});const fonts=await cdp('CSS.getPlatformFontsForNode',{nodeId:x.nodeId});v.actualFonts[name]=fonts.fonts}
 v.actualHanziFonts=[];for(let k=1;k<=5;k++){const x=await cdp('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#fixture'+i+' .hanzi-cell:nth-child('+k+') .hanzi-glyph'});const fonts=await cdp('CSS.getPlatformFontsForNode',{nodeId:x.nodeId});v.actualHanziFonts.push(fonts.fonts)}
 }
 const candidate=metrics.variants[2];assert.equal(candidate.name,'Pinned with orphan dash guard');
 assert.equal(candidate.route.lines,2);assert.equal(candidate.route.orphanDash,false);assert.equal(candidate.route.overflow,false);assert.ok(candidate.route.size>=70.2&&candidate.route.size<=78);assert.equal(candidate.answer.lines,1);assert.equal(candidate.answer.size,78);
 assert.equal(candidate.hanziPinyin.inkWithinSafeBounds,true);assert.ok(Math.abs(candidate.hanziPinyin.pinyinCenterError)<=1);assert.ok(candidate.hanziPinyin.glyphs.every(g=>g.cssWeight==='700'));assert.equal(candidate.hanziPinyin.glyphs[0].cssFontSize,'172.444px');assert.equal(candidate.hanziPinyin.pinyinCssWeight,'600');
 assert.ok(candidate.actualFonts.latin.every(f=>f.isCustomFont&&f.familyName==='Inter'));assert.ok(candidate.actualFonts.pinyin.every(f=>f.isCustomFont&&f.familyName==='Inter'));assert.equal(candidate.actualFonts.pinyin.reduce((n,f)=>n+f.glyphCount,0),15);assert.ok(candidate.actualHanziFonts.length===5&&candidate.actualHanziFonts.every(fs=>fs.length&&fs.every(f=>f.isCustomFont&&f.familyName.startsWith('Noto Sans SC'))));
 metrics.environment={platform:process.platform,arch:process.arch,node:process.version,browserVersion,browserSha256:browserSha,fontLockSha256:await hashFile('package-lock.json'),fixtureSha256:await hashFile('fixture.html'),fonts};
 metrics.verdict='Synthetic candidate line-layout and glyph-coverage PASS; not actual original-video parity';

 const shot=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await fs.writeFile('synthetic-typography.png',Buffer.from(shot.data,'base64'));metrics.syntheticScreenshotSha256=await hashFile('synthetic-typography.png');await fs.writeFile('synthetic-metrics.json',JSON.stringify(metrics,null,2)+'\n');console.log(JSON.stringify(metrics,null,2));ws.close();
}finally{child.kill('SIGTERM');server.close()}
