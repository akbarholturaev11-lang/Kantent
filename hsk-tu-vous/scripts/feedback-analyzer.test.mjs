import assert from 'node:assert/strict';
import test from 'node:test';
import {validateObservation,validateDataset,deriveMetrics,analyzeObservations,durationBand} from './feedback-analyzer.mjs';
const source=()=>({
 platform:'instagram',platformPostId:'17961571305238269',accountUsername:'hskai.app',
 publishedAt:'2026-10-07T10:31:38.000Z',observedAt:'2026-10-09T20:11:11.872Z',window:'lifetime',
 postUrl:'https://www.instagram.com/reel/DeMJlaMAOQc/',
 episodeId:null,hookFormat:null,hskLevel:null,effectStyle:null,
 source:{provider:'Zernio',endpoint:'analytics_get_analytics',syncedAt:'2026-10-09T20:11:11.872Z'},
 metrics:{views:721,reach:674,likes:24,comments:3,saves:12,shares:9,avgWatchMs:5266,skipRatePercent:70.6,durationSeconds:34}
});
test('requires provenance and all metric fields',()=>{
 const o=source();delete o.source;delete o.metrics.saves;assert.match(validateObservation(o).join(' '),/provenance/);assert.match(validateObservation(o).join(' '),/saves/);
});
test('null for absent metrics is not zero',()=>{
 const o=source();o.metrics.saves=null;o.metrics.avgWatchMs=null;
 assert.deepEqual(validateObservation(o),[]);assert.equal(deriveMetrics(o).savesPer1000Views,null);assert.equal(deriveMetrics(o).averageWatchRatio,null);
});
test('rejects inflated percentages and negative values',()=>{
 const o=source();o.metrics.skipRatePercent=101;o.metrics.views=-3;
 assert.match(validateObservation(o).join(' '),/out of bounds/);assert.match(validateObservation(o).join(' '),/views/);
});
test('rejects duplicate snapshot',()=>{
 assert.throws(()=>validateDataset({schemaVersion:1,observations:[source(),source()]}),/Duplicate/);
});
test('new snapshot updates a post, does not count it twice',()=>{
 const o=source(),n=structuredClone(o);n.observedAt='2026-10-10T20:11:11.872Z';n.metrics.views=800;
 const r=analyzeObservations([o,n], {}, {asOf:'2026-10-11T00:00:00.000Z'});assert.equal(r.observationCount,2);assert.equal(r.distinctPostWindows,1);assert.equal(r.posts[0].views,800);
});
test('lifetime results cannot produce comparability verdicts',()=>{
 const o=source();o.hookFormat='question';o.hskLevel='HSK 1';
 const r=analyzeObservations([o]);assert.equal(r.comparableGroups.length,0);assert.equal(r.decision,'no-automatic-winner');
});
test('fixed-window cohorts keep HSK level separate',()=>{
 const a=source();a.window='24h';a.hookFormat='question';a.hskLevel='HSK 1';a.episodeId='sample-hsk1';
 attachExactWindow(a);
 const b=structuredClone(a);b.platformPostId='17961571305238268';b.hskLevel='HSK 2';b.episodeId='sample-hsk2';
 const r=analyzeObservations([a,b],{}, {asOf:'2026-10-10T20:11:11.872Z'});assert.equal(r.comparableGroups.length,2);assert.ok(r.comparableGroups.every(x=>x.readiness==='insufficient-sample'));
});
test('provider watch time is milliseconds',()=>{
 const m=deriveMetrics(source());assert.equal(m.averageWatchSeconds,5.266);assert.equal(m.averageWatchRatio,0.1549);assert.equal(m.savesPer1000Views,16.64);assert.equal(durationBand(22),'under-25s');
});

const asOf = '2026-10-10T20:11:11.872Z';
// Test-only example of explicit metric-period provenance. Ordinary Zernio
// analytics_get_analytics and calendar-day timelines NEVER provide this proof.
function attachExactWindow(o) {
 const hours={'24h':24,'72h':72,'7d':168}[o.window];
 if (!hours) return o;
 o.source.endpoint='provider_exact_post_age_insights';
 o.source.windowEvidence={kind:'provider-exact-post-age',window:o.window,
   startAt:o.publishedAt,endAt:new Date(Date.parse(o.publishedAt)+hours*3600000).toISOString(),
   providerRecordId:'native-fixed-window-example'};
 return o;
}
function fixed({id='17961571305238269',date='2026-10-01T10:31:38.000Z',window='7d',format='question',level='HSK 1'}={}){
 const o=source();o.platformPostId=id;o.publishedAt=date;o.window=window;
 o.episodeId='episode-'+id;o.hookFormat=format;o.hskLevel=level;
 return attachExactWindow(o);
}
test('rolling 30 days filters by publication date, not Zernio collection date',()=>{
 const included=fixed({id:'17961571305238269',date:'2026-09-12T10:31:38.000Z'});
 const old=fixed({id:'17961571305238268',date:'2026-09-09T10:31:38.000Z'});
 const r=analyzeObservations([included,old],{analysisLookbackDays:30},{asOf});
 assert.equal(r.posts.length,1);assert.equal(r.posts[0].postId,included.platformPostId);
 assert.equal(r.historicalPostWindowsExcluded,1);assert.equal(r.analysisWindow.publishedLookbackDays,30);
});
test('exact cutoff is inclusive, future snapshots do not leak into asOf',()=>{
 const cutoff=fixed({id:'17961571305238269',date:'2026-09-10T20:11:11.872Z'});
 const future=structuredClone(cutoff);future.observedAt='2026-10-12T20:11:11.872Z';
 const r=analyzeObservations([cutoff,future],{analysisLookbackDays:30},{asOf});
 assert.equal(r.posts.length,1);assert.equal(r.futureSnapshotsExcluded,1);
});
test('24h cohorts can only be early signals, even with three eligible posts',()=>{
 const arr=['17961571305238269','17961571305238268','17961571305238267']
   .map(id=>fixed({id,window:'24h'}));
 const r=analyzeObservations(arr,{analysisLookbackDays:30,minimumPostsPerFormat:3,minimumViewsPerPost:500},{asOf});
 assert.equal(r.comparableGroups[0].readiness,'early-signal-only');
 assert.equal(r.performanceChangeEvidence,'insufficient-evidence');
});
test('three matched 7d posts allow only owner-review evidence, never auto-winner',()=>{
 const arr=['17961571305238269','17961571305238268','17961571305238267']
   .map(id=>fixed({id}));
 const r=analyzeObservations(arr,{analysisLookbackDays:30,minimumPostsPerFormat:3,minimumViewsPerPost:500},{asOf});
 assert.equal(r.comparableGroups[0].phase,'primary');
 assert.equal(r.comparableGroups[0].readiness,'descriptive-only-owner-review');
 assert.equal(r.performanceChangeEvidence,'owner-review-required');
 assert.equal(r.decision,'no-automatic-winner');
});
test('fixed 7d window cannot be labelled for a two-day-old post',()=>{
 const r=fixed({date:'2026-10-07T10:31:38.000Z'});
 assert.match(validateObservation(r).join(' '),/claimed before required post age/);
});
test('lifetime engagement never becomes 7d evidence in the last 30 days',()=>{
 const r=analyzeObservations([source()],{analysisLookbackDays:30},{asOf});
 assert.equal(r.recentPostWindows,1);
 assert.equal(r.performanceChangeEvidence,'insufficient-evidence');
});
test('missing episode mapping prevents format comparison',()=>{
 const r=fixed();r.episodeId=null;
 const out=analyzeObservations([r],{analysisLookbackDays:30},{asOf});
 assert.equal(out.comparableGroups.length,0);
});

test('YouTube lifetime posts accept absent reach/skip fields without inventing data', () => {
 const o=source();
 o.platform='youtube';
 o.platformPostId='d_tEjT35RDE';
 o.postUrl='https://www.youtube.com/watch?v=d_tEjT35RDE';
 delete o.metrics.reach;
 delete o.metrics.skipRatePercent;
 o.metrics.saves=null;
 o.metrics.shares=null;
 o.metrics.avgWatchMs=null;
 assert.deepEqual(validateObservation(o),[]);
 const metrics=deriveMetrics(o);
 assert.equal(metrics.skipRatePercent,null);
 assert.equal(metrics.averageWatchRatio,null);
 assert.equal(metrics.savesPer1000Views,null);
 assert.equal(analyzeObservations([o],{}, {asOf:'2026-10-11T00:00:00.000Z'}).comparableGroups.length,0);
 const invalid=structuredClone(o);
 invalid.postUrl='https://example.org/watch?id=fake';
 assert.match(validateObservation(invalid).join(' '),/invalid postUrl/);
 delete invalid.metrics.likes;
 assert.match(validateObservation(invalid).join(' '),/invalid metric likes/);
});

test('Facebook observations accept the shared page URL while retaining account attribution', () => {
 const o=source();
 o.platform='facebook';
 o.accountUsername='Akbarholturaev';
 o.platformPostId='123456789012345678901234';
 o.postUrl='https://www.facebook.com/akbarholturaev/videos/123456789012345678901234/';
 assert.deepEqual(validateObservation(o),[]);
});

test("adaptive retention cohorts require verified pattern-to-episode attribution", () => {
 const baseline=fixed({id:'17961571305238269',window:'7d'});
 baseline.creativeFormatId='street-situation';
 baseline.storytellingPattern='direct';
 const adaptive=fixed({id:'17961571305238268',window:'7d'});
 adaptive.creativeFormatId='street-situation';
 adaptive.storytellingPattern='single-rehook';
 assert.deepEqual(validateObservation(baseline),[]);
 const report=analyzeObservations([baseline,adaptive],{minimumPostsPerFormat:3},{asOf});
 assert.equal(report.comparableGroups.length,2);
 const missing=structuredClone(baseline);missing.episodeId=null;
 assert.match(validateObservation(missing).join(' '),/storytellingPattern/);
 const fake=structuredClone(baseline);fake.storytellingPattern='8block-viral-magic';
 assert.match(validateObservation(fake).join(' '),/storytellingPattern/);
});

test('a seven-day-old lifetime snapshot cannot be promoted to 7d without native period evidence',()=>{
 const o=fixed();
 delete o.source.windowEvidence;
 assert.match(validateObservation(o).join(' '),/missing exact provider-fixed-window evidence/);
 const cumulative=fixed();cumulative.source.endpoint='analytics_get_analytics';
 assert.match(validateObservation(cumulative).join(' '),/missing exact provider-fixed-window evidence/);
 const calendar=fixed();calendar.source.endpoint='analytics_get_daily_metrics';
 assert.match(validateObservation(calendar).join(' '),/missing exact provider-fixed-window evidence/);
});
test('fixed-window receipts must cover the exact post-age interval and end by observation',()=>{
 const o=fixed();
 assert.deepEqual(validateObservation(o),[]);
 const forged=structuredClone(o);forged.source.windowEvidence.endAt='2026-10-08T00:00:00.000Z';
 assert.match(validateObservation(forged).join(' '),/missing exact provider-fixed-window evidence/);
});
test('different verified creative formats never share a comparison group',()=>{
 const a=fixed({id:'17961571305238269'}),b=fixed({id:'17961571305238268'});
 a.creativeFormatId='street-situation';b.creativeFormatId='speed-quiz';
 const r=analyzeObservations([a,b],{minimumPostsPerFormat:2},{asOf});
 assert.equal(r.comparableGroups.length,2);
 assert.equal(r.comparableGroups.every(group=>group.readiness==='insufficient-sample'),true);
});

test('each post carries its content-type goal and goal metrics (owner rule 2026-11-09)',()=>{
 const lesson=source();lesson.content={id:'x',type:'lesson',language:'ru',sourceHash:'a'.repeat(64)};
 const m=deriveMetrics(lesson);assert.equal(m.goal,'direct-acquisition');assert.equal(m.goalPrimaryMetric,'commentsPer1000Views');
 assert.equal(m.commentsPer1000Views,lesson.metrics.views?+(1000*lesson.metrics.comments/lesson.metrics.views).toFixed(2):null);
 assert.equal(m.followsPer1000Views,null);
 const serial=structuredClone(lesson);serial.content.type='series-part';serial.metrics.follows=3;
 const s=deriveMetrics(serial);assert.equal(s.goal,'audience-growth');assert.ok(s.followsPer1000Views>0);
 assert.equal(deriveMetrics({...source(),content:undefined}).goal,null);
 const bad=structuredClone(serial);bad.metrics.follows=-1;assert.ok(validateObservation(bad).includes('invalid metric follows'));
});

test("Threads video observations retain missing metrics as unknown and exclude text posts",async()=>{
 const {validateObservation,deriveMetrics}=await import("./feedback-analyzer.mjs");
 const o={platform:"threads",accountUsername:"hskai.app",platformPostId:"test123456",mediaType:"video",publishedAt:"2026-12-01T00:00:00Z",observedAt:"2026-12-02T00:00:00Z",window:"lifetime",source:{provider:"Zernio",endpoint:"posts_list",syncedAt:"2026-12-02T00:00:00Z"},metrics:{views:100,likes:5,comments:1,shares:1}};
 assert.deepEqual(validateObservation(o),[]);
 assert.equal(deriveMetrics(o).averageWatchRatio,null);
 assert.equal(deriveMetrics(o).savesPer1000Views,null);
 assert.ok(validateObservation({...o,mediaType:"text"}).length);
 const {mediaType,...unknown}=o;assert.ok(validateObservation(unknown).length);
});
