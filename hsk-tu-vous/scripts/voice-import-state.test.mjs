import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { assertImportedAudioHash, hasCurrentImportedVoice } from "./voice-import-state.mjs";
import { narrationHash, episodeContentHash, assertInstagramReviewBase, assertSeparateCtaReviewBase } from "./lib.mjs";

const profile = { provider: "gemini-api", profileId: "ru-v1", locale: "ru-RU" };
const bytes = Buffer.from("voice");
const episode = () => {
  const value = {
    id: "lesson", languageCode: "ru-RU", voiceProvider: "gemini-api", voiceLocale: "ru-RU",
    voiceProfileId: "ru-v1", audioSrc: "generated/lesson/voice.mp3",
    captionSource: "gemini-word-timestamps", captions: [{ text: "你好", startMs: 0, endMs: 200 }],
    scenes: [{ id: "lesson", narration: "你好" }],
  };
  value.voiceTextHash = narrationHash(value);
  value.audioSha256 = createHash("sha256").update(bytes).digest("hex");
  return value;
};

test("reuses only a matching imported voice whose current file hash is intact", async () => {
  const valid = episode();
  assert.equal(await hasCurrentImportedVoice(valid, profile, {
    projectRoot: "/project", readFile: async () => bytes,
  }), true);
  assert.equal(await hasCurrentImportedVoice({ ...valid, voiceProfileId: "tg-v1" }, profile, {
    projectRoot: "/project", readFile: async () => bytes,
  }), false);
  assert.equal(await hasCurrentImportedVoice({ ...valid, audioSha256: "bad" }, profile, {
    projectRoot: "/project", readFile: async () => bytes,
  }), false);
  // Previously a missing SHA-256 was treated as an intact first take.
  for (const audioSha256 of [undefined, null, "", "0".repeat(63)]) {
    let reads = 0;
    assert.equal(await hasCurrentImportedVoice({ ...valid, audioSha256 }, profile, {
      projectRoot: "/project",
      readFile: async () => { reads++; return bytes; },
    }), false);
    assert.equal(reads, 0, "Unverified audio must never enter the reuse path");
  }
  assert.equal(await hasCurrentImportedVoice({ ...valid, audioSrc: "../private.mp3" }, profile, {
    projectRoot: "/project", readFile: async () => bytes,
  }), false);
  assert.equal(await hasCurrentImportedVoice(valid, profile, {
    projectRoot: "/project", readFile: async () => { const error = new Error("missing"); error.code = "ENOENT"; throw error; },
  }), false);
});

test("rejects changed imported audio when its recorded hash no longer matches", () => {
  const value = { audioSha256: createHash("sha256").update(Buffer.from("first take")).digest("hex") };
  assertImportedAudioHash(value, Buffer.from("first take"));
  for(const audioSha256 of [undefined,null,"","x","a".repeat(63)])
    assert.throws(()=>assertImportedAudioHash({audioSha256},bytes),/missing its verified SHA/);
  assert.throws(() => assertImportedAudioHash(value, Buffer.from("replacement")), /hash does not match/);
});

test("isolated Instagram reuse binds exact shared source while allowing imported candidate timing",()=>{
 const base={...episode(),contentIdentity:{type:"lesson",sourceHash:"a".repeat(64)},scenes:[
   {id:"lesson",kind:"example",narration:"你好",startMs:0,endMs:400,visualBeats:[{hero:"你好"}]},
   {id:"cta",kind:"cta",narration:"Original profile",startMs:400,endMs:1000}
 ]};
 const candidate=structuredClone(base);
 Object.assign(candidate,{ctaReviewOnly:true,ctaPlatform:"instagram",ctaReviewBaseHash:episodeContentHash(base)});
 candidate.scenes[0].durationFrames=12;
 candidate.scenes[1].narration="HSK comment to Direct";
 candidate.scenes[1].endMs=1400;
 candidate.audioSha256="b".repeat(64);
 assert.equal(assertInstagramReviewBase(base,candidate),true);
 assert.equal(assertInstagramReviewBase({...base,publishingStatus:"pending-owner-review"},candidate),true);
 for(const change of [{audioSha256:"c".repeat(64)},{captions:[{text:"你好",startMs:5,endMs:210}]},
   {scenes:[{...base.scenes[0],visualBeats:[{hero:"changed"}]},base.scenes[1]]}])
   assert.throws(()=>assertInstagramReviewBase({...base,...change},candidate),/source changed or is unbound/);
 assert.throws(()=>assertInstagramReviewBase(base,{...candidate,ctaReviewBaseHash:undefined}),/unbound/);
 const altered=structuredClone(candidate);altered.scenes[0].narration="changed body";
 assert.throws(()=>assertInstagramReviewBase(base,altered),/source changed/);
});

test("TikTok and Threads cannot reuse a different locale or changed authored body",()=>{
  const base={...episode(),contentIdentity:{type:"lesson",sourceHash:"a".repeat(64)}};
  for(const platform of ["tiktok","threads"]){
    const candidate={...structuredClone(base),ctaPlatform:platform};
    assert.equal(assertSeparateCtaReviewBase(base,candidate,platform),true);
    assert.throws(()=>assertSeparateCtaReviewBase(base,{...candidate,languageCode:"tg-TJ"},platform),/source changed/);
    const changed=structuredClone(candidate);changed.scenes[0].narration="changed";
    assert.throws(()=>assertSeparateCtaReviewBase(base,changed,platform),/source changed/);
    assert.throws(()=>assertSeparateCtaReviewBase(base,{...candidate,ctaPlatform:"facebook"},platform),/source changed/);
  }
});
