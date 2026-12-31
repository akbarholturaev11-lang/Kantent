/**
 * CDP font, glyph, overflow, and safe-band checker for Task 3.3 reference renders.
 * Separates deterministic technical glyph/geometry verification from independent visual review.
 * Localhost-only headless Chrome inspection; zero external network or publishing authority.
 */
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { ILLUSTRATED_LAYOUT } from "../../scripts/illustrated-layout.mjs";

export const SAFE_BAND = Object.freeze({
  left: 48,
  right: ILLUSTRATED_LAYOUT.width - 48,
  top: ILLUSTRATED_LAYOUT.safeTopPx,
  bottom: ILLUSTRATED_LAYOUT.safeBottomPx,
});

const RE_HANZI = /[\u3400-\u9FFF]/u;
const RE_PINYIN = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ]/u;
const RE_CYRILLIC = /[А-Яа-яЁёҒғӢӣҚқӮӯҲҳҶҷ]/u;
const RE_LATIN = /[A-Za-z]/u;

export function detectScripts(text = "") {
  const s = String(text);
  return {
    hanzi: RE_HANZI.test(s),
    pinyin: RE_PINYIN.test(s),
    cyrillic: RE_CYRILLIC.test(s),
    latin: RE_LATIN.test(s),
  };
}

/**
 * Pure deterministic evaluator over CDP DOM/CSS glyph + geometry readbacks.
 * Always keeps visualVerdict: "HOLD" because technical font/box verification
 * does not substitute for human visual approval.
 */
export function analyzeGlyphInspection({
  nodes = [],
  viewport = {
    width: ILLUSTRATED_LAYOUT.width,
    height: ILLUSTRATED_LAYOUT.height,
  },
  safeBand = SAFE_BAND,
} = {}) {
  const failures = [];
  const platformFonts = new Map();
  const scriptCoverage = { hanzi: 0, pinyin: 0, cyrillic: 0, latin: 0 };
  const inspected = [];

  if (!Array.isArray(nodes) || nodes.length === 0) {
    failures.push({
      id: "document",
      reason: "no-inspected-text-nodes",
    });
  }

  for (let i = 0; i < (nodes?.length ?? 0); i++) {
    const node = nodes[i] ?? {};
    const id = String(node.id ?? `node-${i}`);
    const text = String(node.text ?? "");
    const scripts = detectScripts(text);
    for (const key of Object.keys(scriptCoverage)) {
      if (scripts[key]) scriptCoverage[key] += 1;
    }

    const fonts = Array.isArray(node.fonts) ? node.fonts : [];
    const totalGlyphs = fonts.reduce(
      (sum, f) =>
        sum + (Number.isFinite(f?.glyphCount) && f.glyphCount > 0 ? f.glyphCount : 0),
      0,
    );
    for (const f of fonts) {
      if (!f?.familyName || !(f.glyphCount > 0)) continue;
      platformFonts.set(
        f.familyName,
        (platformFonts.get(f.familyName) ?? 0) + f.glyphCount,
      );
    }

    const nodeFailures = [];
    if (!text.trim()) {
      nodeFailures.push("empty-text-node");
    }
    if (text.includes("\uFFFD")) {
      nodeFailures.push("replacement-char-tofu");
    }
    if (totalGlyphs <= 0) {
      nodeFailures.push("missing-platform-font-glyphs");
    }

    const rect = node.rect ?? null;
    if (
      !rect ||
      !Number.isFinite(rect.x) ||
      !Number.isFinite(rect.y) ||
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height) ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      nodeFailures.push("invisible-text-box");
    } else {
      if (
        rect.x < -1 ||
        rect.y < -1 ||
        rect.x + rect.width > viewport.width + 1 ||
        rect.y + rect.height > viewport.height + 1
      ) {
        nodeFailures.push("outside-viewport");
      }
      if (node.enforceSafeBand !== false) {
        if (
          rect.x < safeBand.left - 1 ||
          rect.x + rect.width > safeBand.right + 1 ||
          rect.y < safeBand.top - 1 ||
          rect.y + rect.height > safeBand.bottom + 1
        ) {
          nodeFailures.push("outside-safe-band");
        }
      }
    }

    if (
      Number.isFinite(node.scrollWidth) &&
      Number.isFinite(node.clientWidth) &&
      node.scrollWidth > node.clientWidth + 2
    ) {
      nodeFailures.push("horizontal-overflow-clipped");
    }
    if (
      Number.isFinite(node.scrollHeight) &&
      Number.isFinite(node.clientHeight) &&
      node.scrollHeight > node.clientHeight + 2
    ) {
      nodeFailures.push("vertical-overflow-clipped");
    }

    for (const reason of nodeFailures) {
      failures.push({ id, reason });
    }
    inspected.push({
      id,
      text,
      scripts,
      fonts: fonts.map((f) => ({
        familyName: f.familyName,
        glyphCount: f.glyphCount,
        isCustomFont: Boolean(f.isCustomFont),
      })),
      totalGlyphs,
      rect,
      failures: nodeFailures,
    });
  }

  return {
    technicalGlyphVerdict: failures.length === 0 ? "PASS" : "HOLD",
    visualVerdict: "HOLD",
    visualReason:
      "CDP font/glyph/geometry check is technical only; independent human visual review remains separate",
    viewport,
    safeBand,
    nodeCount: inspected.length,
    scriptCoverage,
    platformFonts: Object.fromEntries(
      [...platformFonts.entries()].sort((a, b) => b[1] - a[1]),
    ),
    failures,
    nodes: inspected,
  };
}

export function findChromeBinary(env = process.env) {
  const candidates = [
    env.CHROME_PATH,
    env.CHROMIUM_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ].filter(Boolean);
  for (const bin of candidates) {
    try {
      fs.accessSync(bin, fs.constants.X_OK);
      return bin;
    } catch {
      // try next candidate
    }
  }
  return null;
}

const escapeHtml = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export function buildReferenceTypographyHtml(samples = []) {
  const rows = samples
    .map(
      (s, i) => `
    <div
      data-glyph-check="${escapeHtml(s.id ?? `sample-${i}`)}"
      data-enforce-safe-band="${s.enforceSafeBand === false ? "false" : "true"}"
      style="position:absolute;left:${Number(s.left ?? 80)}px;top:${Number(s.top ?? 320 + i * 180)}px;width:${Number(s.width ?? 920)}px;max-height:${Number(s.maxHeight ?? 200)}px;padding:6px 0;overflow:hidden;font-family:${escapeHtml(s.fontFamily ?? "'Noto Sans CJK SC', 'PingFang SC', 'Noto Sans', sans-serif")};font-size:${Number(s.fontSize ?? 52)}px;line-height:1.35;color:#111827;text-align:center;"
    >${escapeHtml(s.text)}</div>`,
    )
    .join("\n");
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0;padding:0;}body{width:1080px;height:1920px;position:relative;background:#fff;overflow:hidden;}</style></head>
<body>${rows}</body>
</html>`;
}

async function createCdpSession(wsUrl, timeoutMs) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("cdp_websocket_timeout")),
      timeoutMs,
    );
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      resolve();
    });
    ws.addEventListener("error", (err) => {
      clearTimeout(timer);
      reject(err?.error ?? Error("cdp_websocket_error"));
    });
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(String(event.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, timer } = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(timer);
      if (msg.error)
        reject(Error(`cdp_error:${msg.error.message ?? msg.error.code}`));
      else resolve(msg.result);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error(`cdp_method_timeout:${method}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const close = () => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(Error("cdp_closed"));
    }
    pending.clear();
    try {
      ws.close();
    } catch {
      // ignore close errors
    }
  };
  return { send, close };
}

/**
 * Launches headless Chrome on loopback 127.0.0.1 with an ephemeral debugging port,
 * loads the provided HTML in a 1080x1920 viewport, queries CSS.getPlatformFontsForNode
 * and DOM bounding boxes/overflow for every [data-glyph-check] element, and analyzes them.
 */
export async function runCdpGlyphCheck({
  html,
  chromePath = findChromeBinary(),
  width = ILLUSTRATED_LAYOUT.width,
  height = ILLUSTRATED_LAYOUT.height,
  safeBand = SAFE_BAND,
  timeoutMs = 15000,
} = {}) {
  if (!chromePath) throw Error("chrome_binary_unavailable");
  if (typeof html !== "string" || !html.trim())
    throw Error("glyph_check_html_required");

  const profileDir = await fsPromises.mkdtemp(
    path.join(os.tmpdir(), "kantent-cdp-glyph-"),
  );
  const proc = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-extensions",
      "--disable-background-networking",
      "--no-first-run",
      "--remote-debugging-address=127.0.0.1",
      "--remote-debugging-port=0",
      `--window-size=${width},${height}`,
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  let session = null;
  try {
    const port = await new Promise((resolve, reject) => {
      let stderr = "";
      const timer = setTimeout(
        () => reject(Error(`chrome_start_timeout:${stderr.slice(-300)}`)),
        timeoutMs,
      );
      proc.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
        const m = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//u.exec(
          stderr,
        );
        if (m) {
          clearTimeout(timer);
          resolve(Number(m[1]));
        }
      });
      proc.once("exit", (code) => {
        clearTimeout(timer);
        reject(Error(`chrome_exited_early:${code}:${stderr.slice(-300)}`));
      });
    });

    const listRes = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await listRes.json();
    const page = targets.find(
      (t) => t.type === "page" && typeof t.webSocketDebuggerUrl === "string",
    );
    if (!page) throw Error("cdp_page_target_missing");

    session = await createCdpSession(page.webSocketDebuggerUrl, timeoutMs);
    await session.send("Page.enable");
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    await session.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const frameTree = await session.send("Page.getFrameTree");
    await session.send("Page.setDocumentContent", {
      frameId: frameTree.frameTree.frame.id,
      html,
    });
    await session.send("Runtime.evaluate", {
      expression: "document.fonts ? document.fonts.ready.then(() => true) : true",
      awaitPromise: true,
      returnByValue: true,
    });

    const doc = await session.send("DOM.getDocument", { depth: -1 });
    const { nodeIds } = await session.send("DOM.querySelectorAll", {
      nodeId: doc.root.nodeId,
      selector: "[data-glyph-check]",
    });

    const geoEval = await session.send("Runtime.evaluate", {
      expression: `Array.from(document.querySelectorAll('[data-glyph-check]')).map((el, i) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.getAttribute('data-glyph-check') || ('node-' + i),
          text: el.textContent || '',
          enforceSafeBand: el.getAttribute('data-enforce-safe-band') !== 'false',
          rect: { x: r.x, y: r.y, width: r.width, height: r.height },
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
        };
      })`,
      returnByValue: true,
    });
    const geometries = geoEval?.result?.value ?? [];

    const nodes = [];
    for (let i = 0; i < nodeIds.length; i++) {
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", {
        nodeId: nodeIds[i],
      });
      nodes.push({
        ...(geometries[i] ?? { id: `node-${i}` }),
        fonts: fonts ?? [],
      });
    }

    return analyzeGlyphInspection({
      nodes,
      viewport: { width, height },
      safeBand,
    });
  } finally {
    session?.close();
    if (proc.exitCode === null && proc.signalCode === null) {
      proc.kill("SIGKILL");
      await new Promise((r) => proc.once("exit", r));
    }
    await fsPromises.rm(profileDir, { recursive: true, force: true });
  }
}
