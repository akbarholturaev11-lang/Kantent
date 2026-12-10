#!/usr/bin/env python3
"""Deterministic, secret-free integration smoke for the isolated scene review renderer."""
import argparse
import hashlib
import json
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RENDERER = ROOT / "scripts/render-one-take-scene-review.py"
MARKER = "synthetic-scene-review-v1"
WAV_SHA = "06e68874885a5c89ef44fa73c20e5c1f8e3476db115a953fa1c323c060435eab"
FIXTURES = {
    "ru": ("ru-RU", "Тестовая сцена один.", "Тестовая сцена два.", "один", "два", "3d1694c74fce5eb29075c626c5d082080ab95bcb2cabdbefe3e961c467b526e6"),
    "tg": ("tg-TJ", "Саҳнаи санҷишӣ як.", "Саҳнаи санҷишӣ ду.", "як", "ду", "21c7ef58d74d7513b8db26734b1c8d3e8d3de8026382fcc43e473ee1f13d3869"),
    "uz": ("uz-UZ", "Sinov sahnasi bir.", "Sinov sahnasi ikki.", "bir", "ikki", "ee27aa9872af74b6ab2859bf3223547399f82049d3d36f9218f07d31c46e9a7f"),
}

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def require(condition, message):
    if not condition:
        raise AssertionError(message)

def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")

def run():
    p = argparse.ArgumentParser()
    p.add_argument("--language", choices=FIXTURES, required=True)
    p.add_argument("--out-dir", type=Path, required=True)
    args = p.parse_args()
    locale, first, second, one, two, text_sha = FIXTURES[args.language]
    args.out_dir.mkdir(parents=True, exist_ok=True)
    output = args.out_dir / f"synthetic-{args.language}-review-only.mp4"
    report = args.out_dir / f"synthetic-{args.language}-evidence.json"
    with tempfile.TemporaryDirectory(prefix="scene-review-ci-") as directory:
        root = Path(directory)
        wav, episode, metadata = (root / n for n in ("voice.wav", "episode.json", "metadata.json"))
        # Integer-only 200Hz square tone, with a measured silence across the midpoint.
        # This is not TTS, speech, a customer recording, or a production artifact.
        with wave.open(str(wav), "wb") as stream:
            stream.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
            stream.writeframes(b"".join(struct.pack("<h", 0 if 69600 <= i < 74400 else
                (1200 if i % 120 < 60 else -1200)) for i in range(144000)))
        ep = {"fixtureType": MARKER, "languageCode": locale, "scenes": [
            {"headline": one, "narration": first, "durationSec": 3,
             "cards": [{"hanzi": "一", "pinyin": "yī", "meaning": one}]},
            {"headline": two, "narration": second, "durationSec": 3,
             "cards": [{"hanzi": "二", "pinyin": "èr", "meaning": two}]},
        ]}
        marker = {"fixtureType": MARKER, "audioRegenerationCalls": 0}
        write_json(episode, ep)
        write_json(metadata, marker)
        require(digest(wav.read_bytes()) == WAV_SHA, "deterministic WAV changed")
        require(digest((first + " " + second).encode()) == text_sha, "fixture narration changed")
        def command(audio_sha=WAV_SHA, narration_sha=text_sha, language=args.language, synthetic=True):
            cmd = [sys.executable, str(RENDERER), "--wav", str(wav), "--episode", str(episode),
                "--audio-sha256", audio_sha, "--narration-sha256", narration_sha, "--language", language,
                "--visual-system", str(ROOT / "content/visual-system.json"), "--out", str(output),
                "--evidence", str(report)]
            return cmd + (["--synthetic-test-fixture"] if synthetic else [])
        def reject(cmd, reason):
            result = subprocess.run(cmd, text=True, capture_output=True)
            require(result.returncode != 0 and reason in result.stderr, f"Expected refusal: {reason}")
            require(not output.exists() and not report.exists(), "Rejected input produced review evidence")
        require(not output.exists() and not report.exists(), "Refusing to overwrite earlier smoke evidence")
        reject(command(audio_sha="0" * 64), "WAV SHA-256 mismatch")
        reject(command(narration_sha="0" * 64), "source narration SHA-256 mismatch")
        reject(command(language="tg" if args.language == "ru" else "ru"), "Episode locale doesn't match")
        reject(command(synthetic=False), "Only archived owner-auditioned")
        write_json(metadata, {"ttsGenerationMode": "continuous-pilot", "ttsRequestCount": 1})
        reject(command(), "Explicit synthetic test requires marked")
        write_json(metadata, marker)
        subprocess.run(command(), check=True)
        evidence = json.loads(report.read_text(encoding="utf-8"))
        require(evidence["status"] == "SYNTHETIC_TEST_ONLY_NEVER_FOR_PUBLICATION", "Synthetic marker missing")
        require(evidence["syntheticTestFixture"] is True and evidence["verifiedWordTimestamps"] is False
            and evidence["audioRegenerationCalls"] == 0, "Incorrect evidence or word timing claim")
        require(evidence["sourceAudioSha256"] == WAV_SHA and evidence["sourceNarrationSha256"] == text_sha
            and evidence["outputMp4Sha256"] == digest(output.read_bytes()), "Evidence hash mismatch")
        counts = evidence["sceneFrameCounts"]
        require(len(counts) == 2 and min(counts) > 0 and sum(counts) == 180, "Incorrect scene frame counts")
        require(len(evidence["timingEvidence"]) == 1 and
            evidence["timingEvidence"][0]["method"] == "nearby-measured-low-RMS", "Missing measured cut")
        actual = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-count_frames",
            "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames,codec_name,width,height",
            "-of", "json", str(output)]))
        stream = actual["streams"][0]
        require(int(stream["nb_read_frames"]) == 180 and stream["codec_name"] == "h264" and
            (stream["width"], stream["height"]) == (1080, 1920), "Decoded MP4 validation failed")
        print(f"PASS {args.language}: deterministic synthetic MP4, 5 refusal checks, exact hashes, 180 decoded frames; no voice QA or API.")

if __name__ == "__main__":
    run()
