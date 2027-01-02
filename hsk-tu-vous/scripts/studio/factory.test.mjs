import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import {
  issue,
  issueId,
  lanes,
  weekOf,
  verifyProduct,
} from "./cloud/issue.mjs";
import { prepare, identities } from "./cloud/production-input.mjs";
import { timedCopy } from "./cloud/spoken.mjs";
import { topics } from "./cloud/practice.mjs";
import { locate } from "./stage-plan.mjs";
import { hash, norm } from "./base.mjs";
const week = "2026-12-28";
const date = (i) =>
  new Date(Date.parse(week) + i * 604800000).toISOString().slice(0, 10);
const feedback = { decisions: [] };
const route = { platform: "instagram", accountId: "ig-one" };

test("UTC week restart across a year boundary and separate private lanes", () => {
  assert.equal(weekOf("2027-01-03T23:59:59Z"), week);
  assert.equal(weekOf("2027-01-04T00:00:00Z"), date(1));
  assert.equal(new Set(lanes.map((l) => issueId(l, week))).size, 3);
  assert.throws(() => issue("wrong", week, feedback));
  assert.throws(() => issue("hsk-ai", "2027-01-03", feedback));
});

test("all native RU practice combinations bind to verified examples, an ordered storyboard and no automatic publication", () => {
  for (const lane of lanes) {
    const seen = new Set();
    for (let n = 0; n <= topics * 3; n++) {
      const draft = issue(lane, date(n), feedback);
      const { story, narration, parts } = draft;
      assert.equal(draft.publication, false);
      assert.equal(hash(narration), story.scriptHash);
      assert.equal(story.shots.length, parts.length);
      if (n) assert.ok(draft.evidence.revision);
      if (lane === "shop")
        assert.ok(story.shots.some((s) => s.angle === "prop:product"));
      if (lane === "hsk-ai")
        assert.ok(
          story.shots.some(
            (s) => s.say?.[1] && narration.includes(norm(s.say[0])),
          ),
        );
      if (lane === "professional")
        assert.ok(!/скачай|купи|закажи курс/iu.test(narration));
      let index = 0;
      const tokens = narration
        .split(" ")
        .map((text, i) => ({ text, startMs: i }));
      for (const [i, s] of story.shots.entries()) {
        assert.equal(locate(tokens, s.cue, s.occurrence), index);
        index += parts[i].split(" ").length;
      }
      assert.ok(!seen.has(story.scriptHash));
      seen.add(story.scriptHash);
    }
  }
});

test("only the matching channel can change its own opening", () => {
  const baseline = issue("hsk-ai", date(1), feedback);
  const d = {
    lane: "hsk-ai",
    language: "ru",
    ...route,
    adaptation: { action: "propose-trial", variable: "opening" },
  };
  for (const foreign of [
    { language: "tg" },
    { lane: "shop" },
    { platform: "tiktok" },
    { accountId: "ig-two" },
  ])
    assert.deepEqual(
      issue(
        "hsk-ai",
        date(1),
        { decisions: [{ ...d, ...foreign }] },
        "ru",
        route,
      ),
      baseline,
    );
  assert.deepEqual(issue("hsk-ai", date(1), { decisions: [d] }), baseline);
  assert.deepEqual(
    issue("hsk-ai", date(1), { decisions: [d, d] }, "ru", route),
    baseline,
  );
  const trial = issue("hsk-ai", date(1), { decisions: [d] }, "ru", route);
  assert.notEqual(trial.parts[0], baseline.parts[0]);
  assert.deepEqual(trial.parts.slice(2), baseline.parts.slice(2));
});
test("review cache is immutable and a lens correction preserves voice identity", async () => {
  const draft = issue("professional", week, feedback);
  const saved = Buffer.from(JSON.stringify(draft));
  const got = await prepare(
    async (k, body) => {
      assert.equal(body, undefined);
      assert.equal(k, issueId("professional", week) + "/script");
      return saved;
    },
    "professional",
    week,
    new Date(),
  );
  const fix = structuredClone(draft);
  fix.story.shots[0].angle = "pair";
  assert.equal(identities(fix).voiceId, got.voiceId);
  assert.notEqual(identities(fix).key, got.key);
  await assert.rejects(
    prepare(async () => saved, "shop", week, new Date()),
    /script identity/,
  );
});
test("only complete measured speech can drive a caption, including split Hanzi", () => {
  const job = {
    narration: "Скажи 买单！",
    story: { shots: [{ say: ["买单！", "Mǎidān!"] }] },
  };
  const measured = ["Скажи", "买", "单"].map((text, i) => ({
    text,
    startOffset: i + "s",
    endOffset: i + ".5s",
  }));
  const rows = timedCopy(job, measured, 3000);
  assert.deepEqual(rows[1], { text: "买单！", startMs: 1000, endMs: 2500 });
  assert.throws(() => timedCopy(job, measured.slice(0, -1), 3000), /mismatch/);
  assert.throws(
    () => timedCopy(job, [...measured, measured[0]], 3000),
    /mismatch/,
  );
});
test("an invalid SHOP snapshot cannot produce a sales claim or substitute media", () => {
  assert.throws(
    () => verifyProduct({ skus: [] }, Buffer.from("wrong")),
    /SHOP/,
  );
});

test("separate opening and pacing trials affect only the requested part of each rehearsal", () => {
  for (const lane of lanes) {
    const base = issue(lane, date(2), feedback);
    const trial = (variable) =>
      issue(
        lane,
        date(2),
        {
          decisions: [
            {
              lane,
              language: "ru",
              ...route,
              adaptation: { action: "propose-trial", variable },
            },
          ],
        },
        "ru",
        route,
      );
    const opening = trial("opening");
    const pacing = trial("pacing");
    assert.notEqual(opening.parts[0], base.parts[0]);
    assert.deepEqual(opening.parts.slice(2), base.parts.slice(2));
    assert.equal(pacing.parts[0], base.parts[0]);
    assert.equal(pacing.parts.length, base.parts.length - 1);
    assert.deepEqual(pacing.evidence, base.evidence);
    assert.equal(pacing.publication, false);
  }
});

import { localTopics } from "./cloud/local-story.mjs";
import { voiceFor, tajikSpeech, reserveSpeech } from "./cloud/local-voice.mjs";
test("nine independent routes preserve RU receipts and keep local copy and direction distinct", () => {
  const ids = new Set();
  for (const lane of lanes) {
    assert.equal(issueId(lane, week), hash(["private-ru-v2", lane, week]));
    for (const language of ["ru", "tg", "uz"]) {
      ids.add(issueId(lane, week, language));
      const draft = issue(lane, week, feedback, language);
      assert.equal(draft.story.language, language);
      assert.equal(draft.publication, false);
      assert.ok(
        draft.narration.match(
          language === "uz" ? /[A-Za-z]/u : /\p{Script=Cyrillic}/u,
        ),
      );
      if (language === "uz")
        assert.doesNotMatch(
          JSON.stringify(draft.story),
          /\p{Script=Cyrillic}/u,
        );
      assert.equal(identities(draft).profile.locale.slice(0, 2), language);
    }
  }
  assert.equal(ids.size, 9);
  assert.throws(() => issue("shop", week, feedback, "tj"));
});
test("localized weekly stories anchor every cue and never borrow another account's trial", () => {
  for (const language of ["uz", "tg"])
    for (const lane of lanes) {
      const seen = new Set();
      for (let i = 0; i <= localTopics * 3; i++) {
        const job = issue(lane, date(i), feedback, language);
        assert.ok(!seen.has(job.story.scriptHash));
        seen.add(job.story.scriptHash);
        if (i || lane === "hsk-ai") assert.ok(job.evidence.sourceHash);
        const tokens = job.narration
          .split(/\s+/u)
          .map((text, startMs) => ({ text, startMs }));
        let off = 0;
        for (const [j, s] of job.story.shots.entries()) {
          assert.equal(locate(tokens, s.cue, s.occurrence), off);
          off += job.parts[j].split(/\s+/u).length;
        }
      }
      const trial = (language, variable) => ({
        lane,
        language,
        ...route,
        adaptation: { action: "propose-trial", variable },
      });
      const base = issue(lane, date(3), feedback, language);
      const apply = (lang, v) =>
        issue(lane, date(3), { decisions: [trial(lang, v)] }, language, route);
      assert.deepEqual(apply("ru", "opening"), base);
      assert.notEqual(apply(language, "opening").parts[0], base.parts[0]);
      assert.ok(apply(language, "pacing").parts.length < base.parts.length);
    }
});
test("Tajik uses selected voices and no backup when quota is unavailable", async () => {
  assert.equal(voiceFor("hsk-ai", "tg").voiceName, "Kore");
  for (const lane of ["shop", "professional"])
    assert.equal(voiceFor(lane, "tg").voiceName, "Puck");
  let calls = 0;
  await assert.rejects(
    tajikSpeech(
      voiceFor("professional", "tg"),
      "Салом",
      "test",
      async (url, opts) => {
        calls++;
        assert.equal(
          new URL(url).hostname,
          "generativelanguage.googleapis.com",
        );
        assert.equal(
          JSON.parse(opts.body).generation_config.speech_config[0].voice,
          "Puck",
        );
        return new Response("", { status: 429 });
      },
    ),
    /429/,
  );
  assert.equal(calls, 1);

  // Owner 2027-01-01: TG Professional tries Gemini Direct Free Tier first,
  // and falls back to OpenRouter ONLY when Gemini Direct hits free quota (429)
  // and backup is explicitly enabled; never falls back on 401 or when disabled.
  const tgExpert = voiceFor("professional", "tg");
  assert.equal(tgExpert.backupTransport, "openrouter");
  assert.equal(voiceFor("shop", "tg").backupTransport, undefined);
  const fakeWav = Buffer.concat([
    Buffer.from("RIFF"),
    Buffer.alloc(4),
    Buffer.from("WAVE"),
    Buffer.alloc(40),
  ]);
  let directCalls = 0,
    backupCalls = 0;
  const fallbackWav = await reserveSpeech(
    tgExpert,
    "Салом",
    async () => {},
    {
      env: {
        GEMINI_API_KEY: "gem-free",
        STUDIO_TG_FREE_TIER: "confirmed-primary",
        HSK_AI_OPENROUTER_FALLBACK_ENABLED: "true",
        OPENROUTER_API_KEY: "or-backup",
      },
      send: async () => {
        directCalls++;
        return new Response("", { status: 429 });
      },
      synthesizeBackup: async (args) => {
        backupCalls++;
        assert.equal(args.apiKey, "or-backup");
        assert.equal(args.model, "gemini-3.8-flash-tts");
        assert.equal(args.voice, "Puck");
        return fakeWav;
      },
    },
  );
  assert.equal(directCalls, 1);
  assert.equal(backupCalls, 1);
  assert.deepEqual(fallbackWav, fakeWav);

  // On 401 (auth error, not quota/availability), OpenRouter backup MUST NOT run.
  let authBackupCalls = 0;
  await assert.rejects(
    reserveSpeech(tgExpert, "Салом", async () => {}, {
      env: {
        GEMINI_API_KEY: "gem-free",
        STUDIO_TG_FREE_TIER: "confirmed-primary",
        HSK_AI_OPENROUTER_FALLBACK_ENABLED: "true",
        OPENROUTER_API_KEY: "or-backup",
      },
      send: async () => new Response("", { status: 401 }),
      synthesizeBackup: async () => {
        authBackupCalls++;
        return fakeWav;
      },
    }),
    /401/,
  );
  assert.equal(authBackupCalls, 0);

  // Missing OPENROUTER_API_KEY while fallback is enabled MUST fail BEFORE claiming the R2 voice lock.
  let prematureClaims = 0;
  await assert.rejects(
    reserveSpeech(
      tgExpert,
      "Салом",
      async () => {
        prematureClaims++;
      },
      {
        env: {
          GEMINI_API_KEY: "gem-free",
          STUDIO_TG_FREE_TIER: "confirmed-primary",
          HSK_AI_OPENROUTER_FALLBACK_ENABLED: "true",
        },
        send: async () => new Response("", { status: 200 }),
      },
    ),
    /OPENROUTER_API_KEY is missing/,
  );
  assert.equal(prematureClaims, 0);

  // Region-unsupported HTTP 400 from Gemini Direct on a remote runner MUST trigger OpenRouter backup
  let regionFallbackCalls = 0;
  const regionOut = await reserveSpeech(tgExpert, "Салом", async () => {}, {
    env: {
      GEMINI_API_KEY: "gem-free",
      STUDIO_TG_FREE_TIER: "confirmed-primary",
      HSK_AI_OPENROUTER_FALLBACK_ENABLED: "true",
      OPENROUTER_API_KEY: "or-backup",
    },
    send: async () =>
      new Response(
        JSON.stringify({
          error: { message: "User location is not supported for the API use" },
        }),
        { status: 400 },
      ),
    synthesizeBackup: async () => {
      regionFallbackCalls++;
      return fakeWav;
    },
  });
  assert.equal(regionFallbackCalls, 1);
  assert.deepEqual(regionOut, fakeWav);

  // Multi-speaker RU serial: verifies $0 free route once, claims once, routes each turn
  // to its character's locked voiceName, stitches cleanly via real FFmpeg, and fails closed
  // on narration mismatch before claiming.
  const ruExpert = voiceFor("professional", "ru");
  const toneWav = (hz) =>
    execFileSync(
      "ffmpeg",
      [
        "-v", "error", "-f", "lavfi", "-i",
        `sine=frequency=${hz}:sample_rate=24000:duration=0.35`,
        "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", "-f", "wav", "pipe:1",
      ],
      { maxBuffer: 2 * 1024 ** 2 },
    );
  const turns = [
    { speaker: "farid", voiceName: "868377a7b08f4c0d9acf8c9f059571aa", text: "Я попросил одну." },
    { speaker: "akbar", voiceName: "48ec28a45588422b977a86460c11977f", text: "Одну. Я же слышал." },
    { speaker: "xiaoyu", voiceName: "a7b8d6d0a7b84fe093822d5d2877b002", text: "А одну чего?" },
  ];
  const multiNarration = turns.map((t) => t.text).join(" ");
  const freeProof = {
    expiresMs: Date.now() + 60_000,
    providerReadbackSha256: "f".repeat(64),
    routes: [
      { locale: "ru-RU", model: "fish-audio/s3-pro:free", maximumAdditionalCostMicros: 0 },
    ],
  };
  let badClaims = 0;
  await assert.rejects(
    reserveSpeech(ruExpert, "Другой текст.", async () => { badClaims++; }, {
      env: { OPENROUTER_API_KEY: "or-free-test" },
      turns,
      readFreeRoute: async () => freeProof,
      synthesize: async () => toneWav(440),
    }),
    /speech turns narration mismatch/,
  );
  assert.equal(badClaims, 0);

  let multiClaims = 0;
  const calledVoices = [];
  const stitched = await reserveSpeech(
    ruExpert,
    multiNarration,
    async (proofHash) => {
      multiClaims++;
      assert.equal(proofHash, freeProof.providerReadbackSha256);
    },
    {
      env: { OPENROUTER_API_KEY: "or-free-test" },
      turns,
      readFreeRoute: async () => freeProof,
      synthesize: async (args) => {
        calledVoices.push([args.voice, args.text]);
        return toneWav(260 + calledVoices.length * 120);
      },
    },
  );
  assert.equal(multiClaims, 1);
  assert.deepEqual(
    calledVoices.map(([v]) => v),
    turns.map((t) => t.voiceName),
  );
  assert.equal(stitched.toString("ascii", 0, 4), "RIFF");
  assert.equal(stitched.toString("ascii", 8, 12), "WAVE");
  assert.ok(stitched.length > 48_000, "stitched 3-turn WAV with pauses must exceed 1s PCM");
});

import {
  confirmTajikTiming,
  recognizeWords,
  measuredWords,
  measureTake,
  reviewedTake,
} from "./cloud/review-timing.mjs";
test("reference timing follows measured UTF-8 boundaries, rejecting shifted or missing points", () => {
  const text = "Як об";
  const rows = measuredWords(text, "3 120\n5 240\n8 460\n10 550\n", 600);
  assert.deepEqual(
    rows.map((r) => r.text),
    text.split(" "),
  );
  assert.equal(rows[0].endMs, 240);
  assert.equal(rows[1].endMs, 550);
  for (const bad of [
    "3 120\n8 460\n10 550",
    "5 220\n10 180",
    "5 200\n10 900",
    "5 0\n10 250",
  ])
    assert.throws(() => measuredWords(text, bad, 600));
});
test("a new, silent or substituted recording cannot inherit evidence from a listened take", () => {
  const job = issue("shop", week, feedback, "tg");
  job.profileId = identities(job).profile.profileId;
  const audio = Buffer.from("substitution");
  assert.equal(reviewedTake(job, audio), false);
  assert.throws(
    () =>
      measureTake({
        job,
        audio,
        durationMs: 2000,
        result: { wordAnnotations: [] },
      }),
    /mismatch/,
  );
});

test("context must decode every word and agree with raw DTW and audible PCM", () => {
  const text = "Suv ber menga";
  const times = "4 180\n8 440\n14 740\n";
  const raw = {
    points: [180, 440, 740],
    wordAnnotations: ["Su", "ber", "menga"].map((text, i) => ({
      text,
      startOffset: [0.18, 0.44, 0.74][i] + "s",
    })),
  };
  const pcm = Buffer.from(new Float32Array(16000).fill(0.08).buffer);
  const attempt = (transcript = text, result = raw, samples = pcm) =>
    recognizeWords(
      text,
      times + "ASR: " + transcript + "\n",
      1000,
      result,
      samples,
    );
  assert.deepEqual(
    attempt().map((w) => w.endMs),
    raw.points,
  );
  for (const other of [
    "Suv menga",
    "Suv ber ber menga",
    "Suv ol menga",
    "Suv menga ber",
  ])
    assert.throws(() => attempt(other), /mismatch/);
  assert.throws(
    () => recognizeWords(text, times, 1000, raw, pcm),
    /missing ASR/,
  );
  assert.throws(() => attempt(text, { ...raw, points: [180, 740] }), /point/);
  assert.throws(
    () => attempt(text, { ...raw, points: [180, 740, 440] }),
    /raw DTW/,
  );
  assert.throws(
    () => attempt(text, { ...raw, wordAnnotations: [] }),
    /insufficient/,
  );
  assert.throws(
    () =>
      attempt(text, {
        ...raw,
        wordAnnotations: [...raw.wordAnnotations, raw.wordAnnotations[2]],
      }),
    /extra/,
  );
  const cut = Buffer.from(pcm);
  cut.fill(0, 300 * 64, 500 * 64);
  assert.throws(() => attempt(text, raw, cut), /silent word 2/);
});

test("a standalone space before Mandarin cannot stand in for acoustic speech", () => {
  const words = "Як 等一下";
  const tokens = "5 160\n6 520\n15 1100\n";
  const live = measuredWords(words, tokens, 1500, { lexical: true });
  assert.equal(live[1].startMs, 995);
  assert.equal(measuredWords(words, tokens, 1500)[1].startMs, 415);
});

test("Tajik spelling variants only corroborate a full contextual decode", () => {
  const text = "Ҳамин гӯӣ";
  const pcm = Buffer.from(new Float32Array(16000).fill(0.08).buffer);
  const raw = {
    points: [180, 440],
    wordAnnotations: [
      { text: "Хамін", startOffset: "0.18s" },
      { text: "гӯй", startOffset: "0.44s" },
    ],
  };
  const run = (heard, lang) =>
    recognizeWords(
      text,
      "11 180\n18 440\nASR: " + heard + "\n",
      1000,
      raw,
      pcm,
      lang,
    );
  assert.equal(run(text, "tg").length, 2);
  assert.throws(() => run(text, "uz"), /insufficient/);
  assert.throws(() => run("Хамін гӯй", "tg"), /mismatch/);
});

test("punctuation consumes UTF-8 offsets without introducing a speech cue", () => {
  const rows = measuredWords("a — b", "2 120\n6 200\n8 340\n", 500);
  assert.deepEqual(
    rows.map((w) => [w.text, w.endMs]),
    [
      ["a", 120],
      ["b", 340],
    ],
  );
  assert.throws(() => measuredWords("a — b", "2 120\n5 200\n8 340\n", 500));
});

test("a private Tajik gap needs a second complete timing pass and distinct word onsets", async () => {
  const text = "Як ду се чор";
  const points = [180, 400, 650, 900];
  const pcm = Buffer.from(new Float32Array(16000).fill(0.08).buffer);
  const wordAnnotations = text
    .split(" ")
    .map((text, i) => ({ text, startOffset: points[i] / 1000 + "s" }));
  const times = "5 180\n10 400\n15 650\n22 900\nASR: " + text;
  const raw = {
    points: [180, 900],
    wordAnnotations: [wordAnnotations[0], wordAnnotations[3]],
  };
  function failed(samples = pcm, output = times) {
    try {
      recognizeWords(text, output, 1000, raw, samples, "tg");
    } catch (e) {
      return e;
    }
    assert.fail("gap accepted without confirmation");
  }
  const gap = failed();
  assert.match(gap.message, /missing acoustic point at word 2/);
  const confirmed = await confirmTajikTiming(gap, 1000, async () => ({
    points,
    wordAnnotations,
  }));
  assert.deepEqual(confirmed.confirmedWords, [2, 3]);
  assert.deepEqual(
    confirmed.words.map((w) => w.endMs),
    points,
  );
  for (const other of [
    { points: points.slice(1), wordAnnotations },
    { points: [180, 400, 400, 900], wordAnnotations },
    { points, wordAnnotations: wordAnnotations.slice(2) },
    { points: [180, 400, 650, 1100], wordAnnotations },
  ])
    await assert.rejects(
      confirmTajikTiming(gap, 1000, async () => other),
      /point|raw DTW/,
    );
  const silent = Buffer.from(pcm);
  silent.fill(0, 290 * 64, 405 * 64);
  for (const err of [failed(silent), failed(pcm, times.replace("ду ", ""))]) {
    await assert.rejects(
      confirmTajikTiming(err, 1000, () => assert.fail("should not recheck")),
      /silent|mismatch/,
    );
  }
});
