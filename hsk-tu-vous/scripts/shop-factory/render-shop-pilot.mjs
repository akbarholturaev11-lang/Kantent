/** Private SHOP cuts. Do not infer speech timing, change voice, or reuse approved output paths. */
import { shopItem, check, hash } from "../studio/source.mjs";
import { prepare } from "../studio/director.mjs";
import { render } from "../studio/renderer.mjs";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { planShopProductPack } from "./plan-format-pack.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const FPS = 30;
const shaFile = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function probeVideo(mp4Path) {
  const raw = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration,size:stream=codec_name,width,height,pix_fmt",
      "-of",
      "json",
      mp4Path,
    ],
    { encoding: "utf8" },
  );
  const parsed = JSON.parse(raw);
  const video = (parsed.streams ?? []).find((s) => s.width);
  const audio = (parsed.streams ?? []).find((s) => !s.width);
  return {
    durationSec: Number(parsed.format?.duration ?? 0),
    bytes: Number(parsed.format?.size ?? 0),
    videoCodec: video?.codec_name ?? null,
    audioCodec: audio?.codec_name ?? null,
    width: video?.width ?? null,
    height: video?.height ?? null,
    pixFmt: video?.pix_fmt ?? null,
  };
}

export async function renderShopPilotBatch({
  productPayload,
  mediaPayload,
  productImagePublicPath,
  formatIds = ["F01", "F07", "F13", "F19", "F20"],
  locales = ["ru", "tg"],
  fetchedAt,
  freeVoice = false,
  packSize = 12,
} = {}) {
  const planned = planShopProductPack({
    productPayload,
    mediaPayload,
    productImagePublicPath,
    packSize,
    locales,
    root: ROOT,
  });
  if (!planned.ok) {
    throw new Error(
      `Shop pack QA failed: ${JSON.stringify(planned.itemErrors || planned.errors)}`,
    );
  }

  const snapshot = {
    productPayload,
    mediaPayload,
    productImagePublicPath,
    fetchedAt,
  };
  const results = [];
  const bundleDir = path.join(
    ROOT,
    "review",
    "shop",
    ".remotion-bundle-" + hash(snapshot).slice(0, 12),
  );
  let bundled = false;
  for (const draft of planned.pack.items) {
    if (formatIds.length && !formatIds.includes(draft.formatId)) continue;
    try {
      const item = shopItem(snapshot, draft.formatId, draft.locale);
      check(
        item.offerBinding.productId === draft.offerBinding.productId,
        "SKU drift",
      );
      if (item.voiceMode === "voiced") {
        if (item.locale !== "ru" || item.formatId !== "F07") {
          results.push({
            itemId: item.itemId,
            status:
              item.locale === "tg"
                ? "awaiting-tj-voice-owner-approval"
                : "spoken-scene-plan-required",
          });
          continue;
        }
        const story = JSON.parse(
          fs.readFileSync(path.join(ROOT, "content/studio/notebook.ru.json")),
        );
        const data = await prepare(story, { snapshot, freeVoice });
        check(data.take.narration === item.narration, "SHOP copy changed");
        results.push({
          itemId: item.itemId,
          ...(await render("notebook.ru", data)),
        });
        continue;
      }
      if (!bundled) {
        execFileSync(
          "npx",
          [
            "--no-install",
            "remotion",
            "bundle",
            "src/index.ts",
            "--out-dir",
            bundleDir,
          ],
          { cwd: ROOT, stdio: "pipe" },
        );
        bundled = true;
      }
      const outDir = path.join(
        ROOT,
        "review",
        "shop",
        planned.pack.packId,
        item.formatId.toLowerCase() + "-" + item.locale,
        hash(item).slice(0, 16),
      );
      const stillsDir = path.join(outDir, "stills");
      fs.mkdirSync(stillsDir, { recursive: true });
      check(
        !fs.existsSync(path.join(outDir, "status.json")),
        "existing cut needs review",
      );
      const { liveEvents, durationInFrames } = item;

      const propsPath = path.join(outDir, "video-props.json");
      const coverPropsPath = path.join(outDir, "cover-props.json");
      const mp4Path = path.join(outDir, `${item.creativeKey}.mp4`);
      const coverPath = path.join(outDir, "cover.jpg");

      fs.writeFileSync(
        propsPath,
        JSON.stringify(
          {
            liveEvents,
            voiceAudioSrc: null,
            bgmSrc: null,
            durationInFrames,
            brandLabel: "SHOP",
          },
          null,
          2,
        ),
      );
      fs.writeFileSync(
        coverPropsPath,
        JSON.stringify({ ...item.cover, brandLabel: "HSK AI SHOP" }, null, 2),
      );

      // Render Cover Still
      execFileSync(
        "npx",
        [
          "remotion",
          "still",
          bundleDir,
          "HSKAI-ShopCover",
          coverPath,
          "--props",
          coverPropsPath,
          "--image-format=jpeg",
          "--jpeg-quality=92",
        ],
        { cwd: ROOT, stdio: "pipe" },
      );

      // Render Video MP4 (H.264 + AAC + yuv420p + faststart)
      execFileSync(
        "npx",
        [
          "remotion",
          "render",
          bundleDir,
          "HSKAI-ShopVideo",
          mp4Path,
          "--props",
          propsPath,
          "--codec=h264",
          "--pixel-format=yuv420p",
          "--image-format=png",
          "--color-space=bt709",
          "--audio-codec=aac",
          "--muted=false",
        ],
        { cwd: ROOT, stdio: "pipe" },
      );

      // Extract 3 QA inspection stills (opening hook, mid product detail, closing CTA)
      const evs = liveEvents.scenes[0].events;
      const sampleFrames = [
        Math.min(durationInFrames - 1, (evs[0]?.from ?? 0) + 18),
        Math.min(
          durationInFrames - 1,
          (evs[Math.floor(evs.length / 2)]?.from ?? 60) + 22,
        ),
        Math.min(durationInFrames - 1, (evs[evs.length - 1]?.from ?? 120) + 28),
      ];
      const stillPaths = [];
      for (let si = 0; si < sampleFrames.length; si += 1) {
        const sp = path.join(
          stillsDir,
          `still-0${si + 1}-f${sampleFrames[si]}.jpg`,
        );
        execFileSync(
          "ffmpeg",
          [
            "-y",
            "-ss",
            (sampleFrames[si] / FPS).toFixed(3),
            "-i",
            mp4Path,
            "-frames:v",
            "1",
            "-q:v",
            "3",
            sp,
          ],
          { stdio: "pipe" },
        );
        stillPaths.push(sp);
      }

      const probe = probeVideo(mp4Path);
      const videoSha256 = shaFile(mp4Path);
      const coverSha256 = shaFile(coverPath);

      fs.writeFileSync(
        path.join(outDir, "post.md"),
        item.postCaption + "\n",
        "utf8",
      );
      fs.writeFileSync(
        path.join(outDir, "status.json"),
        JSON.stringify(
          {
            schemaVersion: 1,
            stage: "private-review",
            retention: item.retention,
            packId: planned.pack.packId,
            itemId: item.itemId,
            formatId: item.formatId,
            funnelLayer: item.funnelLayer,
            locale: item.locale,
            creativeKey: item.creativeKey,
            voiceMode: item.voiceMode,
            bakedPriceCheck: item.qa.bakedPriceCheck,
            videoPath: path.basename(mp4Path),
            videoSha256,
            coverPath: "cover.jpg",
            coverSha256,
            probe,
            renderedAt: new Date().toISOString(),
          },
          null,
          2,
        ) + "\n",
        "utf8",
      );

      results.push({
        itemId: item.itemId,
        formatId: item.formatId,
        funnelLayer: item.funnelLayer,
        locale: item.locale,
        voiceMode: item.voiceMode,
        mp4Path,
        coverPath,
        stillPaths,
        videoSha256,
        coverSha256,
        probe,
        status: "rendered-pending-owner-approval",
      });
      console.log(
        `RENDERED ${item.formatId} (${item.locale}, ${item.voiceMode}): ${probe.durationSec.toFixed(2)}s ${(probe.bytes / 1024 / 1024).toFixed(2)}MB -> ${mp4Path}`,
      );
    } catch (e) {
      results.push({
        itemId: draft.itemId,
        status: "blocked",
        reason: e.message.slice(0, 120),
      });
    }
  }
  return {
    packId: planned.pack.packId,
    totalPlanned: planned.pack.totalVideos,
    results,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const fixturePath = process.argv[2];
  if (!fixturePath) {
    console.error(
      "Usage: node scripts/shop-factory/render-shop-pilot.mjs <snapshot.json> [F01,F07,F13,F19,F20]",
    );
    process.exit(1);
  }
  const snap = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const formats =
    process.argv[3] && !process.argv[3].startsWith("--")
      ? process.argv[3].split(",")
      : ["F01", "F07", "F13", "F19", "F20"];
  const res = await renderShopPilotBatch({
    fetchedAt: snap.fetchedAt,
    freeVoice: process.argv.includes("--free-voice"),
    productPayload: snap.productPayload,
    mediaPayload: snap.mediaPayload,
    productImagePublicPath: snap.productImagePublicPath,
    formatIds: formats,
    locales: snap.locales ?? ["ru", "tg"],
  });
  console.log(JSON.stringify(res, null, 2));
}
