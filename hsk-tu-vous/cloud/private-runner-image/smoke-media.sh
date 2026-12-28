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
  project="$tmp/hyperframes-$version"
  mkdir -p "$project"
  cp cloud/private-runner-image/synthetic-hyperframes.html "$project/index.html"
  cp /opt/kantent/hyperframes/"$version"/node_modules/gsap/dist/gsap.min.js "$project/gsap.min.js"
  result="$tmp/hyperframes-$version.mp4"
  /opt/kantent/hyperframes/"$version"/node_modules/.bin/hyperframes render "$project" --fps 30 --quality draft --workers 1 --no-browser-gpu --strict --output "$result"
  ffprobe -v error -count_frames -show_entries stream=codec_name,codec_type,width,height,r_frame_rate,nb_read_frames -of json "$result" > "$tmp/hf-$version.json"
  node -e 'const a=require("node:assert/strict"),s=require(process.argv[1]).streams.filter(v=>v.codec_type==="video");a.equal(s.length,1);a.equal(s[0].codec_name,"h264");a.equal(s[0].width,320);a.equal(s[0].height,180);a.equal(s[0].r_frame_rate,"30/1");a.equal(s[0].nb_read_frames,"30")' "$tmp/hf-$version.json"
  ffmpeg -v error -xerror -i "$result" -f null -
  ffmpeg -v error -i "$result" -an -f framemd5 "$tmp/hf-$version.md5"
  test "$(grep -v '^#' "$tmp/hf-$version.md5" | awk -F, '{print $NF}' | sort -u | wc -l)" -gt 1
  audio="$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$result")"
  if [ -n "$audio" ]; then
    ffmpeg -v error -i "$result" -map 0:a:0 -ac 1 -ar 16000 -f s16le "$tmp/hf-$version.pcm"
    node -e 'const b=require("fs").readFileSync(process.argv[1]);for(let i=0;i<b.length;i+=2)if(Math.abs(b.readInt16LE(i))>8)throw Error("synthetic output not silent")' "$tmp/hf-$version.pcm"
  fi
  echo "HyperFrames $version: 30 independently decoded changing frames, 320x180, 30fps, silent."
done
echo 'Synthetic Remotion encode/decode and Whisper CPU token decode passed; both standalone HyperFrames local renders passed. No real parity or publish tested.'


