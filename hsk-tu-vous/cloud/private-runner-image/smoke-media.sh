#!/bin/sh
# Synthetic-only image proof. No user asset, model/provider API, music, publication or network.
set -eu
tmp="$(mktemp -d /tmp/kantent-image-smoke.XXXXXX)"
trap 'rm -rf "$tmp"' EXIT INT TERM
./node_modules/.bin/remotion render cloud/private-runner-image/synthetic-remotion.tsx CloudLinuxSynthetic "$tmp/video.mp4" --codec=h264 --muted --concurrency=2 --bundle-cache=false --browser-executable="$HSK_REMOTION_BROWSER_EXECUTABLE"
ffprobe -v error -count_frames -show_entries stream=codec_name,codec_type,width,height,r_frame_rate,nb_read_frames -of json "$tmp/video.mp4" > "$tmp/video.json"
node -e 'const a=require("node:assert/strict"),v=require(process.argv[1]).streams;a.equal(v.length,1);a.equal(v[0].codec_type,"video");a.equal(v[0].codec_name,"h264");a.equal(v[0].width,1080);a.equal(v[0].height,1920);a.equal(v[0].r_frame_rate,"30/1");a.equal(v[0].nb_read_frames,"30")' "$tmp/video.json"
ffmpeg -v error -xerror -i "$tmp/video.mp4" -f null -
ffmpeg -v error -i "$tmp/video.mp4" -f framemd5 "$tmp/frames.md5"
test "$(grep -v '^#' "$tmp/frames.md5" | awk -F, '{print $NF}' | sort -u | wc -l)" -gt 1
# Exact approved local Whisper model decode on meaningless synthetic spoken text.
espeak-ng -v ru -s 140 -w "$tmp/original.wav" 'Проверка. Сегодня хороший день.'
ffmpeg -v error -i "$tmp/original.wav" -ar 16000 -ac 1 -c:a pcm_s16le "$tmp/synthetic.wav"
"$HSK_AI_WHISPER_BIN" -ng -nfa -dtw large.v3.turbo -sns -m "$HSK_AI_WHISPER_MODEL" -f "$tmp/synthetic.wav" -l ru -ml 1 -sow -ojf -of "$tmp/synthetic" -t 2
node -e 'const a=require("node:assert/strict"),t=require(process.argv[1]).transcription;a.ok(t.some(s=>typeof s.text==="string"&&s.text.trim().length));a.ok(t.some(s=>Array.isArray(s.tokens)&&s.tokens.length))' "$tmp/synthetic.json"
for version in 0.8.107 0.8.148; do
  output="$(/opt/kantent/hyperframes/"$version"/node_modules/.bin/hyperframes --version)"
  printf '%s\n' "$output" | grep -F "$version" >/dev/null
done
echo 'Synthetic Remotion encode/decode and Whisper CPU token decode passed; both standalone HyperFrames CLI pins available. No real parity or publish tested.'

