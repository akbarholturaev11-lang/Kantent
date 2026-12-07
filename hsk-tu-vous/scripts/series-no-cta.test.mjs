// Owner rule 2026-12-07: a serial part ends on its story's question with no CTA
// on any platform; its post description starts with «Конец N-й части».
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {PROJECT_ROOT} from "./lib.mjs";
import {seriesPartWithoutCta, seriesPartEndLine, ctaFreeEpisode} from "./cta-endings.mjs";
import {composeLessonCta} from "./episode-cta-assembly.mjs";
import {validateCtaEpisode} from "./cta-lab.mjs";
import {prepareExportEpisodes, ctaFreeExportIdentity} from "./platform-exports.mjs";
import {liveCtaCopies} from "./live-event-render.mjs";
import {publicationVersionFields} from "./expert-publication.mjs";
import {selectApprovedArtifact} from "./zernio-publication-core.mjs";
import {connectedPublicationReceipt} from "./publication-ledger.mjs";
import {validatePublicationMapping} from "./content-attribution.mjs";

const read = async (file) => JSON.parse(await fs.readFile(path.join(PROJECT_ROOT, file), "utf8"));
const ru = await read("content/cta-lab.json");
const tg = await read("content/locales/tg/cta-lab.json");

const part = (date, n = 1, languageCode = "ru-RU") => ({
  id: `serial-test-${n}-${date.replaceAll("-", "")}`, date, languageCode, title: "Серия", caption: "Чья сумка?", hashtags: ["#HSKAI"],
  scenes: [
    {id: "hook", kind: "hook", narration: "В метро две одинаковые сумки.", durationFrames: 90},
    {id: "turn", kind: "example", narration: "Чья это сумка?", durationFrames: 90},
  ],
});
const identity = (episode, n = 1) => ({...episode, contentIdentity: {id: episode.id, type: "series-part", language: "ru",
  sourceHash: "a".repeat(64), series: {id: "serial-test", part: n, totalParts: 2}}});

test("serial parts from the owner's date end without a CTA on every platform", () => {
  assert.equal(seriesPartWithoutCta(ru, {contentType: "series-part", date: "2026-12-12"}), true);
  assert.equal(seriesPartWithoutCta(ru, {contentType: "series-part", date: "2026-12-06"}), false, "earlier parts keep their ending");
  assert.equal(seriesPartWithoutCta(ru, {contentType: "lesson", date: "2026-12-12"}), false);
  assert.equal(seriesPartWithoutCta(ru, {contentType: "advertisement", date: "2026-12-12"}), false);
  for (const platform of ["instagram", "youtube", "facebook", "tiktok", "threads"]) {
    const episode = composeLessonCta(part("2026-12-12"), ru, {platform, contentType: "series-part", series: {id: "serial-test", part: 1, totalParts: 2}});
    assert.equal(episode.endingPolicy, "no-cta", platform);
    assert.equal(episode.scenes.some((scene) => scene.kind === "cta"), false, platform);
    assert.equal(episode.cta, undefined);
    assert.equal(episode.ctaEnding, undefined);
  }
  const earlier = composeLessonCta(part("2026-12-05"), ru, {contentType: "series-part", series: {id: "serial-test", part: 1, totalParts: 2}});
  assert.equal(earlier.scenes.at(-1).kind, "cta", "a part before the date keeps its follow ending");
});

test("only a dated serial part may claim the CTA-free ending", () => {
  const ok = identity(composeLessonCta(part("2026-12-12"), ru, {contentType: "series-part", series: {id: "serial-test", part: 1, totalParts: 2}}));
  assert.equal(ctaFreeEpisode(ok), true);
  assert.deepEqual(validateCtaEpisode(ok, ru).errors, []);
  const lesson = {...ok, contentIdentity: {...ok.contentIdentity, type: "lesson", series: undefined}};
  assert.equal(validateCtaEpisode(lesson, ru).valid, false, "a lesson cannot skip its CTA");
  const early = {...ok, date: "2026-12-05"};
  assert.equal(validateCtaEpisode(early, ru).valid, false);
  const sneaky = {...ok, scenes: [...ok.scenes, {id: "cta", kind: "cta", narration: "Подпишись."}]};
  assert.equal(validateCtaEpisode(sneaky, ru).valid, false, "no CTA scene may come back");
});

test("every platform gets the same CTA-free video and no CTA registration", () => {
  const base = identity(composeLessonCta(part("2026-12-12"), ru, {contentType: "series-part", series: {id: "serial-test", part: 1, totalParts: 2}}));
  const {episodes, registrations} = prepareExportEpisodes(base, ru);
  assert.deepEqual(registrations, []);
  assert.ok(Object.keys(episodes).includes("youtube") && Object.keys(episodes).includes("tiktok"));
  for (const episode of Object.values(episodes)) assert.deepEqual(episode, base);
  assert.equal(ctaFreeExportIdentity(base).endingPolicy, "no-cta");
  assert.match(ctaFreeExportIdentity(base).contentVersionId, /^serial-test-1-20261212-[0-9a-f]{24}$/);
});

test("the post description starts with the part's end line in each language", () => {
  assert.equal(seriesPartEndLine(ru, 1), "Конец 1-й части");
  assert.equal(seriesPartEndLine(ru, 2), "Конец 2-й части");
  assert.equal(seriesPartEndLine(tg, 1), "Охири қисми 1");
  assert.equal(seriesPartEndLine(tg, 2), "Охири қисми 2");
});

test("a CTA-free serial part needs no CTA live events", async () => {
  const base = identity(composeLessonCta(part("2026-12-12"), ru, {contentType: "series-part", series: {id: "serial-test", part: 1, totalParts: 2}}));
  assert.deepEqual(await liveCtaCopies(base), []);
});

test("CTA-free serial part supports publication version, artifact selection, receipt and attribution", () => {
  const base = identity(composeLessonCta(part("2026-12-12"), ru, {contentType: "series-part", series: {id: "serial-test", part: 1, totalParts: 2}}));
  const id = ctaFreeExportIdentity(base);
  const contentHash = "c".repeat(64);
  const contentVersionId = `${base.id}-${contentHash.slice(0, 24)}`;
  assert.deepEqual(publicationVersionFields({episodeId: base.id, contentHash, contentVersionId}), {contentVersionId, endingPolicy: "no-cta"});
  assert.throws(() => publicationVersionFields({episodeId: base.id, contentHash, contentVersionId, ctaExperimentId: "cta-v1"}), /Invalid CTA-free transfer identity/);

  const videoSha256 = "d".repeat(64);
  const postSha256 = "e".repeat(64);
  const manifest = {
    schemaVersion: 1, episodeId: base.id, sourceCommit: "f".repeat(40), published: false,
    publicationAuthorized: false, state: "rendered-pending-owner-approval",
    languages: {ru: {instagram: {video: "ru/instagram/video.mp4", sha256: videoSha256, postSha256, contentHash, contentVersionId, endingPolicy: "no-cta"}}},
  };
  const selected = selectApprovedArtifact(manifest, {language: "ru", platform: "instagram", videoSha256, postSha256});
  assert.equal(selected.contentVersionId, contentVersionId);
  assert.equal(selected.endingPolicy, "no-cta");
  assert.equal(selected.ctaExperimentId, undefined);

  const now = Date.parse("2026-12-12T10:00:00Z");
  const receipt = connectedPublicationReceipt({
    result: {platform: "instagram", accountId: "acc1", accountName: "hskai.app", postId: "a".repeat(24), status: "scheduled", scheduledFor: "2026-12-12T20:00:00+08:00", resultVerifiedBy: "Zernio GET /v1/posts/{id}", verifiedAt: "2026-12-12T10:00:00Z"},
    target: {platform: "instagram", accountId: "acc1", accountName: "hskai.app", caption: "Чья сумка?", scheduledFor: "2026-12-12T20:00:00+08:00"},
    approval: {approvedAt: "2026-12-12T09:55:00Z", publicationIntent: {mode: "scheduled", timezone: "Asia/Shanghai"}},
    exported: {video: "instagram/video.mp4", videoSha256, postSha256, contentHash, contentVersionId, endingPolicy: "no-cta"},
    contentIdentity: base.contentIdentity,
    now,
  });
  assert.equal(receipt.contentVersionId, contentVersionId);
  assert.equal(receipt.endingPolicy, "no-cta");
  assert.equal(receipt.ctaExperimentId, undefined);

  const mapping = {
    content: base.contentIdentity, platform: "instagram", accountId: "acc1", accountUsername: "hskai.app",
    zernioPostId: "a".repeat(24), platformPostId: null, status: "scheduled",
    videoSha256, approvedVideoSha256: videoSha256,
    approvedAt: "2026-12-12T09:55:00Z", verifiedAt: "2026-12-12T10:00:00Z",
    contentHash, contentVersionId, endingPolicy: "no-cta",
    source: {provider: "Zernio", endpoint: "Zernio GET /v1/posts/{id}"},
  };
  assert.deepEqual(validatePublicationMapping(mapping), []);
  assert.ok(validatePublicationMapping({...mapping, ctaExperimentId: "cta-v1"}).some((e) => e.includes("CTA-free receipt")));
  assert.ok(id.contentVersionId.startsWith(`${base.id}-`));
});
