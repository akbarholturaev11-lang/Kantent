# syntax=docker/dockerfile:1.7
# Only the official linux/amd64 Node image is accepted. No mutable tag fallback.
FROM node:22.24.0-trixie-slim@sha256:4fa781329bf1a95b21f588c5594c9e4985b2c52f8bcf9ae894281814224359de AS whisper-build
RUN apt-get update -qq && apt-get install -y --no-install-recommends ca-certificates curl git cmake build-essential && rm -rf /var/lib/apt/lists/*
RUN git clone --quiet --depth 1 --branch v1.9.2 https://github.com/ggml-org/whisper.cpp.git /tmp/whisper \
 && test "$(git -C /tmp/whisper rev-parse HEAD)" = 306c88f4d1286aec1bf96e544632897886af5501 \
 && cmake -S /tmp/whisper -B /tmp/whisper/build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DGGML_NATIVE=OFF \
 && cmake --build /tmp/whisper/build --config Release --target whisper-cli -j2 \
 && install -D /tmp/whisper/build/bin/whisper-cli /build/whisper-cli
RUN curl --fail --location --silent --show-error --max-time 300 -o /build/ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/0b364b566045a405be7225ee1e415a073e04da77/ggml-large-v3-turbo-q5_0.bin \
 && printf '%s  %s\n' 394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2 /build/ggml-large-v3-turbo-q5_0.bin | sha256sum --check --strict \
 && test "$(stat -c %s /build/ggml-large-v3-turbo-q5_0.bin)" = 574041195

FROM node:22.24.0-trixie-slim@sha256:4fa781329bf1a95b21f588c5594c9e4985b2c52f8bcf9ae894281814224359de AS runner-base
RUN apt-get update -qq && apt-get install -y --no-install-recommends \
    ca-certificates ffmpeg espeak-ng fontconfig fonts-noto-cjk fonts-dejavu-core fonts-liberation \
    libasound2t64 libatk1.0-0t64 libatk-bridge2.0-0t64 libatspi2.0-0t64 libcairo2 libcups2t64 libdbus-1-3 \
    libdrm2 libgbm1 libglib2.0-0t64 libgomp1 libnspr4 libnss3 libpango-1.0-0 libpangocairo-1.0-0 \
    libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxrandr2 libxshmfence1 libxkbcommon0 xdg-utils \
 && rm -rf /var/lib/apt/lists/* \
 && test "$(node --version)" = v22.24.0 \
 && ffmpeg -version | grep -q '^ffmpeg version 7\.1\.6-' \
 && ffprobe -version | grep -q '^ffprobe version 7\.1\.6-' \
 && fc-match 'Noto Sans CJK SC:lang=zh' | grep -q 'Noto Sans CJK SC'
ENV APP_ROOT=/app/hsk-tu-vous \
    NODE_ENV=production \
    HOME=/home/node \
    HSK_AI_WHISPER_BIN=/opt/kantent/whisper/whisper-cli \
    HSK_AI_WHISPER_MODEL=/opt/kantent/whisper/ggml-large-v3-turbo-q5_0.bin \
    HSK_REMOTION_BROWSER_EXECUTABLE=/app/hsk-tu-vous/node_modules/.remotion/chrome-headless-shell/linux64/chrome-headless-shell-linux64/chrome-headless-shell \
    HYPERFRAMES_BROWSER_PATH=/app/hsk-tu-vous/node_modules/.remotion/chrome-headless-shell/linux64/chrome-headless-shell-linux64/chrome-headless-shell \
    HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_NO_UPDATE_CHECK=1 HYPERFRAMES_SKIP_SKILLS=1 \
    PUPPETEER_SKIP_DOWNLOAD=true PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm_config_update_notifier=false
WORKDIR /app/hsk-tu-vous
COPY package.json package-lock.json remotion.config.ts tsconfig.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund \
 && test "$(node -p 'require("remotion/package.json").version')" = 4.0.529 \
 && ./node_modules/.bin/remotion browser ensure \
 && test -x "$HSK_REMOTION_BROWSER_EXECUTABLE" \
 && "$HSK_REMOTION_BROWSER_EXECUTABLE" --version | grep -q '149\.0\.7790\.0' \
 && printf '%s  %s\n' 47e823e3a14b431ffa8dc88f97db6a854cd92e04800c01fc765c16a18d393d72 "$HSK_REMOTION_BROWSER_EXECUTABLE" | sha256sum --check --strict \
 && npm cache clean --force
COPY --from=whisper-build /build/ /opt/kantent/whisper/
RUN "$HSK_AI_WHISPER_BIN" --help >/dev/null 2>&1
# Separate exact-lock runtimes: do not resolve "latest", run provider/cloud commands,
# or share a dependency graph between historical standalone compositions.
COPY cloud/private-runner-image/hyperframes-0.8.107/package*.json /opt/kantent/hyperframes/0.8.107/
COPY cloud/private-runner-image/hyperframes-0.8.148/package*.json /opt/kantent/hyperframes/0.8.148/
RUN cd /opt/kantent/hyperframes/0.8.107 && npm ci --ignore-scripts --no-audit --no-fund \
 && cd /opt/kantent/hyperframes/0.8.148 && npm ci --ignore-scripts --no-audit --no-fund \
 && node -e 'for (const v of ["0.8.107","0.8.148"]) if(require("/opt/kantent/hyperframes/"+v+"/node_modules/hyperframes/package.json").version!==v||require("/opt/kantent/hyperframes/"+v+"/node_modules/gsap/package.json").version!=="3.14.2") process.exit(1)' \
 && npm cache clean --force
COPY scripts/ ./scripts/
COPY src/ ./src/
COPY content/languages.json content/skill-catalog.json content/visual-system.json content/semantic-visual-system.json content/semantic-shot-intents.json content/creative-formats.json content/live-event-scenes.json content/meaning-visuals.json content/visual-variety.json content/sound-design.json content/sound-library.json ./content/
COPY content/characters/hsk-ai-characters.json ./content/characters/
COPY .agents/skills/ ./.agents/skills/
COPY cloud/private-runner-image/smoke.mjs cloud/private-runner-image/synthetic-remotion.tsx cloud/private-runner-image/synthetic-hyperframes.html cloud/private-runner-image/smoke-media.sh cloud/private-runner-image/synthetic-publication-destinations.json cloud/private-runner-image/current-release.mjs ./cloud/private-runner-image/
# The public image includes code plus two non-secret static config files only.
# The mutable content, generated media, review state and publication data are restored
# by the private owner-controlled job protocol in a separate per-job workspace.
RUN mkdir -p /var/lib/kantent/jobs /home/node/.cache public \
 && chown node:node /var/lib/kantent/jobs /home/node/.cache \
 && chmod 0700 /var/lib/kantent/jobs /home/node/.cache

FROM runner-base AS smoke
# The canonical registry reads destinations at import. An empty smoke-only map never has accounts.
RUN cp cloud/private-runner-image/synthetic-publication-destinations.json content/publication-destinations.json
USER node
RUN --network=none node cloud/private-runner-image/smoke.mjs --require-runtime
RUN --network=none sh cloud/private-runner-image/smoke-media.sh
RUN --network=none node cloud/private-runner-image/current-release.mjs --probe-dependencies
ENTRYPOINT ["node","/app/hsk-tu-vous/cloud/private-runner-image/smoke.mjs","--require-runtime"]

FROM smoke AS private-runtime
USER root
ARG KANTENT_BUILD_COMMIT
RUN test "${#KANTENT_BUILD_COMMIT}" = 40 && case "$KANTENT_BUILD_COMMIT" in *[!0-9a-f]*) exit 1;; esac \
 && mkdir -p /opt/kantent/current && printf '%s\n' "$KANTENT_BUILD_COMMIT" >/opt/kantent/current/git-commit && chmod 0444 /opt/kantent/current/git-commit
RUN rm content/publication-destinations.json cloud/private-runner-image/synthetic-publication-destinations.json
COPY cloud/private-executor/ ./cloud/private-executor/
COPY cloud/integrations/ ./cloud/integrations/
RUN test -f cloud/private-executor/serve.mjs && node --check cloud/private-executor/serve.mjs
RUN --network=none node cloud/private-runner-image/current-release.mjs --build-current
USER node
EXPOSE 8080
ENTRYPOINT ["node","/app/hsk-tu-vous/cloud/private-executor/serve.mjs"]

# Explicit historical acceptance target only. Approved source/assets are staged
# beforehand and verified against an exact manifest; no private six-file sample.
FROM private-runtime AS historical
USER root
COPY cloud/private-runner-image/reference-input/approved-files.json /opt/kantent/reference-input/approved-files.json
COPY cloud/private-runner-image/reference-input/hsk-tu-vous/ /opt/kantent/reference/hsk-tu-vous/
COPY cloud/private-runner-image/build-reference-manifest.mjs cloud/private-runner-image/reference-stage-policy.mjs /opt/kantent/
RUN node /opt/kantent/build-reference-manifest.mjs verify-assets \
 && cd /opt/kantent/reference/hsk-tu-vous && npm ci --include=dev --ignore-scripts --no-audit --no-fund \
 && npm cache clean --force \
 && node /opt/kantent/build-reference-manifest.mjs release \
 && chmod -R go-w /opt/kantent/reference
WORKDIR /app/hsk-tu-vous
USER node



