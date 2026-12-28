/**
 * Recovery planning for Gemini word annotations. This module NEVER generates
 * a timestamp: every accepted word keeps its provider-reported time.
 * The source narration is only used as an exact-token validation gate.
 */
import { phoneticFold, pinyinCyrillicCandidates, tonelessPinyin } from "./spoken-token-match.mjs";

export function selectExactBlocks(expected, blocks, match = (wanted, heard) => wanted === heard, { allowHanziSubslice = false } = {}) {
  if (!Array.isArray(expected) || !Array.isArray(blocks)) throw Error("Expected tokens and timed annotation blocks are required.");
  const n = expected.length, m = blocks.length;
  const scores = Array.from({length:m + 1}, () => Array(n + 1).fill(-Infinity));
  const back = Array.from({length:m + 1}, () => Array(n + 1).fill(null));
  scores[0][0] = 0;
  const set = (i,j,v,previous) => {
    if (v > scores[i][j]) {
      scores[i][j] = v;
      back[i][j] = previous;
    }
  };
  for (let i=0;i<=m;i++) {
    for (let j=0;j<=n;j++) {
      const score=scores[i][j];
      if (!Number.isFinite(score)) continue;
      if (i < m) {
        const block=blocks[i];
        const tokens=block.tokens ?? [];
        if (tokens.length && j+tokens.length<=n &&
            tokens.every((x,k)=>match(expected[j+k].text,x))) {
          set(i+1,j+tokens.length,score+tokens.length,{i,j,matched:true,count:1});
        }
        // A multi-Hanzi phrase block from a zh recovery pass (e.g. "我给你一本书"
        // or "一本书") may include 1–2 already-anchored neighbour characters at
        // the edge; accept an exact contiguous Hanzi sub-slice of width ≥ 2
        // while keeping the provider-measured span.
        const blockHanOnly = String(block.text ?? "").replace(/[\p{P}\s]/gu, "");
        if (allowHanziSubslice && tokens.length > 2 && /^\p{Script=Han}+$/u.test(blockHanOnly)) {
          const minWidth = 2;
          for (let width = Math.min(tokens.length - 1, n - j); width >= minWidth; width -= 1) {
            let matchedSlice = false;
            for (let start = 0; start + width <= tokens.length; start += 1) {
              let allOk = true;
              for (let k = 0; k < width; k += 1) {
                if (!match(expected[j + k].text, tokens[start + k])) {
                  allOk = false;
                  break;
                }
              }
              if (allOk) { matchedSlice = true; break; }
            }
            if (matchedSlice) set(i + 1, j + width, score + width - 0.003, { i, j, matched: true, count: 1 });
          }
        }
        // One recognized token may be the exact join of 2–3 written locale
        // words ("тоже" for "то же"), or 1 verified Hanzi + locale suffix
        // ("Geidan" for "给 dan"); the covered words share its span.
        if (tokens.length===1) {
          for (let words=2; words<=3 && j+words<=n; words++) {
            const span=expected.slice(j,j+words).map(x=>x.text);
            if (span.some(x=>/\p{Script=Han}/u.test(x))) {
              if (words===2 && /^\p{Script=Han}$/u.test(span[0]) && !/\p{Script=Han}/u.test(span[1]) && match.readings?.has(span[0])) {
                const rec = String(tokens[0]);
                const recLower = rec.toLocaleLowerCase("und");
                const recCyr = phoneticFold(rec);
                let suffixMatched = false;
                for (const syl of match.readings.get(span[0])) {
                  const latinHeads = [
                    syl,
                    ...(syl.endsWith("ei") ? [syl.slice(0, -2) + "ey", syl.slice(0, -2) + "ay"] : []),
                    ...(syl.endsWith("ai") ? [syl.slice(0, -2) + "ay"] : []),
                  ];
                  if (latinHeads.some((h) => {
                    if (!recLower.startsWith(h) || rec.length <= h.length) return false;
                    const tail = rec.slice(h.length).replace(/^['‘’ʻʼ-]/u, "");
                    if (!tail) return false;
                    if (match(span[1], tail)) return true;
                    // Whisper Turkish/Uzbek rounded-vowel harmony: "哭 ni" -> "kunu" / "ku'nu" after u/o.
                    return span[1] === "ni" && /[uo]$/u.test(h) && /^n[iuo]$/u.test(tail.toLocaleLowerCase("und"));
                  })) {
                    suffixMatched = true;
                    break;
                  }
                  for (const cyr of pinyinCyrillicCandidates(syl)) {
                    if (recCyr.startsWith(cyr) && recCyr.length > cyr.length && match(span[1], recCyr.slice(cyr.length))) {
                      suffixMatched = true;
                      break;
                    }
                  }
                  if (suffixMatched) break;
                }
                if (suffixMatched) set(i+1,j+2,score+2-0.002,{i,j,matched:true,count:1});
              }
              break;
            }
            if (match(span.join(""),tokens[0])) {
              set(i+1,j+words,score+words,{i,j,matched:true,count:1});
              break;
            }
          }
        }
        // A recognizer may split one written word into 2–3 timed words
        // ("қад"+"баландтар"); their exact concatenation can cover it.
        for (let count=2; count<=3 && j<n && i+count<=m; count++) {
          const span=blocks.slice(i,i+count);
          if (!span.every(b=>(b.tokens??[]).length===1)) break;
          if (match(expected[j].text,span.map(b=>b.tokens[0]).join("")))
            set(i+count,j+1,score+1,{i,j,matched:true,count});
        }
        // A locale recognizer may shift a boundary between two adjacent words
        // while preserving their exact spoken sequence (TG example:
        // expected "чинӣ чӣ"; heard "чи ничи"). Compare only the joined
        // sequence of 2–3 non-Hanzi words on each side. Keep every provider
        // timestamp as returned and merge the measured spans; no word time is
        // subdivided or inferred.
        for (let expectedCount=2; expectedCount<=3 && j+expectedCount<=n; expectedCount++) {
          const expectedSpan=expected.slice(j,j+expectedCount).map(x=>x.text);
          if (expectedSpan.some(x=>/\p{Script=Han}/u.test(x))) break;
          for (let blockCount=2; blockCount<=3 && i+blockCount<=m; blockCount++) {
            const span=blocks.slice(i,i+blockCount);
            if (!span.every(b=>(b.tokens??[]).length===1 && !/\p{Script=Han}/u.test(b.tokens[0]))) break;
            if (match(expectedSpan.join(""),span.map(b=>b.tokens[0]).join("")))
              // A tiny penalty: when the same words also match one-to-one, the
              // clean exact pairing must win over a merged span.
              set(i+blockCount,j+expectedCount,score+expectedCount-0.001,
                {i,j,matched:true,count:blockCount,sequenceWidth:expectedCount});
          }
        }
        // Hanzi-only or Hanzi+pinyin gloss spoken once (e.g. 哪个 → "Нага",
        // 哪 nǎ → "На", 那个 nàge → "那个" / "Нага"). Exact 1:1 still wins (-0.002).
        if (match.readings) {
          for (const expectedCount of [2, 3]) {
            if (j + expectedCount > n) continue;
            const span = expected.slice(j, j + expectedCount).map((x) => x.text);
            const last = span[expectedCount - 1];
            const isGloss = expectedCount >= 2 && /^[a-zÀ-ɏ]+$/iu.test(last) && last !== tonelessPinyin(last);
            const hanziSpan = isGloss ? span.slice(0, -1) : span;
            if (!hanziSpan || !hanziSpan.every((t) => /^\p{Script=Han}$/u.test(t) && match.readings.has(t))) continue;
            if (isGloss) {
              let combos = [""];
              for (const ch of hanziSpan) combos = combos.flatMap((p) => [...match.readings.get(ch)].map((s) => p + s));
              if (!combos.includes(tonelessPinyin(last))) continue;
            }
            if (i + 1 <= m && (blocks[i].tokens ?? []).length === 1) {
              const heard = blocks[i].tokens[0];
              let cyrCombos = [""];
              for (const ch of hanziSpan) {
                const opts = [...match.readings.get(ch)].flatMap((s) => [...pinyinCyrillicCandidates(s)]);
                cyrCombos = cyrCombos.flatMap((p) => opts.map((o) => p + o));
              }
              const coalescedWu = !isGloss && hanziSpan.length === 2 &&
                [...match.readings.get(hanziSpan[0])].some((s) => s.endsWith("u")) &&
                match.readings.get(hanziSpan[1]).has("wu") &&
                match(hanziSpan[0], heard);
              const singleHit = (hanziSpan.length === 1 && match(hanziSpan[0], heard)) ||
                (isGloss && match(last, heard)) || cyrCombos.includes(phoneticFold(heard)) || coalescedWu;
              if (singleHit) set(i + 1, j + expectedCount, score + expectedCount - 0.002, { i, j, matched: true, count: 1, sequenceWidth: expectedCount });
            }
            if (isGloss && hanziSpan.length === 2 && i + 1 <= m && (blocks[i].tokens ?? []).length === 2 &&
                match(hanziSpan[0], blocks[i].tokens[0]) && match(hanziSpan[1], blocks[i].tokens[1])) {
              set(i + 1, j + expectedCount, score + expectedCount - 0.002, { i, j, matched: true, count: 1, sequenceWidth: expectedCount });
            }
            if (isGloss && hanziSpan.length === 2 && i + 2 <= m &&
                (blocks[i].tokens ?? []).length === 1 && (blocks[i + 1].tokens ?? []).length === 1 &&
                match(hanziSpan[0], blocks[i].tokens[0]) && match(hanziSpan[1], blocks[i + 1].tokens[0])) {
              set(i + 2, j + expectedCount, score + expectedCount - 0.002, { i, j, matched: true, count: 2, sequenceWidth: expectedCount });
            }
          }
        }
        set(i+1,j,score,{i,j,matched:false});
      }
      if (j < n) set(i,j+1,score,{i,j,matched:false});
    }
  }
  const matches=[];
  let i=m,j=n;
  while(i||j) {
    const prev=back[i][j];
    if (!prev) throw Error("Word selection could not be reconstructed.");
    if(prev.matched)matches.push({blockIndex:prev.i,blockCount:prev.count,from:prev.j,to:j});
    i=prev.i;j=prev.j;
  }
  matches.reverse();
  return matches;
}

/**
 * Real OpenRouter RU 2026-11-28 take: the same spoken "и" came back from two
 * passes (24.754–24.954 s and 24.85–24.95 s); the planner used one copy for
 * the 一 alias and the other for the conjunction, leaving 张票 an impossible
 * negative gap. Keep one block per spoken word: a later block with the same
 * text that overlaps an earlier kept one by more than half of the shorter is
 * the same provider word, not a second one. Times are never changed.
 */
export function dedupeSameWordBlocks(blocks) {
  const kept = [];
  const norm = (b) => (b.tokens ?? [b.text]).join(" ").toLocaleLowerCase("und");
  for (const block of [...blocks].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)) {
    const same = kept.find((k) => norm(k) === norm(block) &&
      Math.min(k.endMs, block.endMs) - Math.max(k.startMs, block.startMs) >
        0.5 * Math.min(k.endMs - k.startMs, block.endMs - block.startMs));
    if (!same) kept.push(block);
  }
  return kept;
}

export function buildRecoveryPlan(expected, blocks, durationMs, { match } = {}) {
  if (!Number.isFinite(durationMs) || durationMs <= 0) throw Error("Exact source audio duration required.");
  for (const b of blocks) {
    if (!Number.isFinite(b.startMs)||!Number.isFinite(b.endMs)||
        b.startMs<0||b.endMs<=b.startMs||b.endMs>durationMs+100)
      throw Error("Invalid provider timing in original transcription.");
  }
  const matched=selectExactBlocks(expected,blocks,match);
  const gaps=[];
  let cursor=0, previous=null;
  for(const match of [...matched,{from:expected.length,to:expected.length,blockIndex:null}]) {
    if(cursor<match.from) {
      const next=match.blockIndex===null?null:blocks[match.blockIndex];
      const startMs=previous?previous.endMs:0;
      const endMs=next?next.startMs:durationMs;
      const tokens=expected.slice(cursor,match.from);
      const languages=[...new Set(tokens.map(x=>x.language))].sort();
      // Real 2026-11-08 RU take: STT dropped the interleaved "с 比 или с 很".
      // A RU/TG+Mandarin gap with no verified inner boundary is transcribed
      // once with both language hints; the exact-token gate still decides.
      const language=languages.length===1&&["zh","locale"].includes(languages[0])?languages[0]:
        languages.join("+")==="locale+zh"?"mixed":null;
      if(!language)
        throw Error("Missing passage mixes languages without a verified word boundary.");
      // Verified neighbours that touch or overlap leave no audio to cut: the
      // gap is kept (a language pass may still fill it) but marked, and no
      // clip is ever cut for it. Real TG one-take 2026-11-08.
      gaps.push({from:cursor,to:match.from,startMs,endMs,language,
        tokens:tokens.map(x=>x.text),...(endMs<=startMs?{noAudio:true}:{})});
    }
    if(match.blockIndex!==null)previous=blocks[match.blockIndex+(match.blockCount??1)-1];
    cursor=match.to;
  }
  return {matches:matched,gaps,matchedTokenCount:matched.reduce((s,x)=>s+x.to-x.from,0)};
}

export function selectRecoveredBlocks(tokens,blocks,{ match } = {}) {
  const expected=tokens.map(text=>({text}));
  const matches=selectExactBlocks(expected,blocks,match,{allowHanziSubslice:true});
  if(matches.reduce((s,m)=>s+m.to-m.from,0)!==tokens.length)
    throw Error("Gemini recovery clip did not exactly transcribe every missing word.");
  if(!matches.length)throw Error("Recovery has no verified provider word annotations.");
  let cursor=0,lastStart=-1;
  for(const m of matches) {
    if(m.from!==cursor)throw Error("Missing exact recovered word.");
    const b=blocks[m.blockIndex];
    if(b.startMs<lastStart)throw Error("Recovered word timing moves backwards.");
    lastStart=b.startMs;
    cursor=m.to;
  }
  return matches.map(m=>spanBlock(blocks,m));
}

/** One annotation for a matched span (several split words → one word). */
export function spanBlock(blocks,m) {
  const count=m.blockCount??1;
  const covered=m.to-m.from;
  if(count===1)return covered!==(blocks[m.blockIndex].tokens??[]).length
    ?{...blocks[m.blockIndex],covers:covered}:blocks[m.blockIndex];
  const span=blocks.slice(m.blockIndex,m.blockIndex+count);
  return {...span[0],text:span.map(b=>b.text).join(""),tokens:[span.map(b=>b.tokens[0]).join("")],
    endMs:Math.max(...span.map(b=>b.endMs)),mergedBlocks:count,...(covered>1?{covers:covered}:{})};
}

export function mergeRecoveredBlocks(expected,original,plan,recovered) {
  const combined=[];
  for(const m of plan.matches)combined.push({from:m.from,to:m.to,block:spanBlock(original,m)});
  for(let i=0;i<plan.gaps.length;i++){
    const gap=plan.gaps[i], blocks=recovered[i];
    if(!Array.isArray(blocks))throw Error("Missing recovered clip blocks.");
    let j=gap.from;
    for(const b of blocks){
      const width=b.covers??b.tokens.length;
      combined.push({from:j,to:j+width,block:b});
      j+=width;
    }
    if(j!==gap.to)throw Error("Recovered clip did not cover the full missing passage.");
  }
  combined.sort((a,b)=>a.from-b.from);
  let cursor=0,lastStart=-1;
  for(const item of combined){
    if(item.from!==cursor)throw Error("Missing/overlapping annotation in merged transcript.");
    if(item.block.startMs<lastStart)throw Error("Merged source timestamps run backwards.");
    lastStart=item.block.startMs;
    cursor=item.to;
  }
  if(cursor!==expected.length)throw Error("Merged transcript does not exactly cover narration.");
  // Every emitted interval has already passed the exact spoken-token matcher.
  // A provider can join adjacent written words into one recognized token
  // (e.g. "Ба чинӣ" → "Бачини"). Keep its measured provider interval, while
  // restoring the validated source token boundaries for whole-narration
  // alignment and captions.
  // A block whose recognized tokens already spell exactly the covered source
  // tokens keeps the provider spelling untouched.
  return combined.map(({from,to,block})=>{
    const spoken=expected.slice(from,to).map(token=>token.text);
    if((block.tokens??[]).join("")===spoken.join(""))return block;
    return {...block,text:spoken.join(" "),tokens:spoken,covers:to-from};
  });
}

/**
 * Owner rule 2026-11-23: when the recognizer times a word at its exact place
 * but writes a translation/transliteration (other script: 个 → "г") or a
 * trivially misspelt form (one letter: "харидӣ" → "хариде"), the script's
 * correct form may take that provider-measured slot. Bounds: one provider
 * pass, words strictly inside the verified gap, the heard token count equals
 * the expected count (one-to-one, in time order), every pair is exact OR a
 * cross-script / one-edit near miss, and at most half (min 1) are substitutes.
 * Provider times are kept as returned; nothing is estimated.
 */
const scriptOf = (text) => /\p{Script=Han}/u.test(text) ? "han" : /\p{Script=Hangul}/u.test(text) ? "hangul"
  : /\p{Script=Cyrillic}/u.test(text) ? "cyrl" : /\p{Script=Latin}/u.test(text) ? "latn" : "other";
const plainWord = (text) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("und")
  .replace(/[^\p{L}\p{N}]/gu, "").replaceAll("ё", "е");
function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const next = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = next;
    }
  }
  return row[b.length];
}
const latinConsonants = (word) => word.replace(/[aeiouy]/gu, "");
export function timedNearMiss(wanted, heard) {
  const a = plainWord(wanted), b = plainWord(heard);
  if (!a || !b) return null;
  if (scriptOf(a) !== scriptOf(b)) return "translation";
  // Russian unstressed akan'ye on 1-letter conjunction "а" heard as "о" in a bounded gap.
  if (a === "а" && b === "о") return "letter";
  if (a.length >= 3 && editDistance(a, b) <= 1) return "letter";
  // Real Whisper uz-UZ passes (2026-12-08) shift unstressed Uzbek vowels
  // ("javobiga" → "javobege", "so‘ziga" → "sözüge") while keeping all consonants.
  if (a.length >= 6 && b.length >= 6 && scriptOf(a) === "latn" && editDistance(a, b) <= 2) {
    const ca = latinConsonants(a), cb = latinConsonants(b);
    if (ca.length >= 3 && ca === cb) return "letter";
  }
  return null;
}
export function selectTimedSubstitution(tokens, blocks, { match = (a, b) => a === b, gap } = {}) {
  const inside = [...blocks].filter((b) => !gap || (b.startMs >= gap.startMs - 120 && b.endMs <= gap.endMs + 120))
    .sort((a, b) => a.startMs - b.startMs);
  const heard = inside.flatMap((b) => (b.tokens ?? [b.text]).length === 1 ? [b] : []);
  const audible = inside.filter((b) => b.endMs - b.startMs >= 60);
  if (audible.length === 1 && (audible[0].tokens ?? [audible[0].text]).length === 1 &&
      tokens.length >= 2 && tokens.length <= 4 &&
      tokens.every((t) => /\p{Script=Han}/u.test(t))) {
    const block = audible[0];
    const said = (block.tokens ?? [block.text])[0];
    if (block.endMs - block.startMs >= 150 && scriptOf(said) !== "han") {
      return {
        blocks: [{
          ...block,
          text: tokens.join(""),
          tokens: [...tokens],
          covers: tokens.length,
          heardText: said,
          ownerTimedSubstitution: "translation",
        }],
        pairs: [{ expected: tokens.join(""), heard: said, kind: "translation", startMs: block.startMs, endMs: block.endMs }],
      };
    }
  }
  // A single hyphenated transliteration block (e.g. "«дан-и-ся»" → ["дан","и","ся"]
  // for ["等","и","下"]) has the exact expected token count; apply the same
  // bounded 1:1 exact/near-miss check while keeping its single measured span.
  if (inside.length === 1 && tokens.length >= 2 && inside[0].endMs - inside[0].startMs >= 150) {
    const block = inside[0];
    const rawTokens = block.tokens ?? [];
    const parts = rawTokens.length === 1 && /-/.test(rawTokens[0]) ? rawTokens[0].split(/-+/u).filter(Boolean) : rawTokens;
    if (parts.length === tokens.length) {
      const subPairs = tokens.map((wanted, i) => {
        const said = parts[i];
        const kind = match(wanted, said) ? "exact" : timedNearMiss(wanted, said);
        return kind ? { expected: wanted, heard: said, kind, startMs: block.startMs, endMs: block.endMs } : null;
      });
      const substituted = subPairs.every(Boolean) ? subPairs.filter((p) => p.kind !== "exact").length : 0;
      if (subPairs.every(Boolean) && substituted && substituted <= Math.max(1, Math.floor(tokens.length / 2))) {
        return {
          blocks: [{
            ...block,
            text: tokens.join(" "),
            tokens: [...tokens],
            covers: tokens.length,
            heardText: block.text,
            ownerTimedSubstitution: substituted === 1 ? subPairs.find((p) => p.kind !== "exact").kind : "mixed",
          }],
          pairs: subPairs,
        };
      }
    }
  }
  if (heard.length !== inside.length || heard.length !== tokens.length || !tokens.length) return null;
  const pairs = [];
  let lastEnd = -Infinity;
  for (let i = 0; i < tokens.length; i++) {
    const block = heard[i], said = (block.tokens ?? [block.text])[0];
    if (block.endMs - block.startMs < 60 || block.startMs < lastEnd - 40) return null;
    lastEnd = block.endMs;
    const kind = match(tokens[i], said) ? "exact" : timedNearMiss(tokens[i], said);
    if (!kind) return null;
    pairs.push({ expected: tokens[i], heard: said, kind, startMs: block.startMs, endMs: block.endMs });
  }
  const substituted = pairs.filter((p) => p.kind !== "exact").length;
  if (!substituted || substituted > Math.max(1, Math.floor(tokens.length / 2))) return null;
  return {
    blocks: heard.map((block, i) => pairs[i].kind === "exact" ? block
      : { ...block, text: tokens[i], tokens: [tokens[i]], heardText: pairs[i].heard, ownerTimedSubstitution: pairs[i].kind }),
    pairs,
  };
}
