#!/usr/bin/env bash
set -euo pipefail
src="$RUNNER_TEMP/whisper"
git init -q "$src"
git -C "$src" fetch -q --depth=1 https://github.com/ggml-org/whisper.cpp.git 306c88f4d1286aec1bf96e544632897886af5501
git -C "$src" checkout -q --detach FETCH_HEAD
curl -fsSL --retry 2 --max-time 240 -o "$RUNNER_TEMP/model.bin" https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-large-v3-turbo-q5_0.bin
echo "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2  $RUNNER_TEMP/model.bin" | sha256sum -c -
cmake -S scripts/studio/cloud -B "$src/build" -DWHISPER_SOURCE="$src" -DWHISPER_BUILD_EXAMPLES=ON -DCMAKE_RUNTIME_OUTPUT_DIRECTORY="$src/build/bin" -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF -DBUILD_SHARED_LIBS=OFF
cmake --build "$src/build" --target whisper-cli align-take --parallel 3
echo "STUDIO_ALIGN_TAKE=$src/build/bin/align-take" >> "$GITHUB_ENV"
echo "HSK_AI_WHISPER_MODEL=$RUNNER_TEMP/model.bin" >> "$GITHUB_ENV"
echo "HSK_AI_WHISPER_BIN=$src/build/bin/whisper-cli" >> "$GITHUB_ENV"
