// Offline gallery. Copy only decoded private masters and derived posters.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import assert from "node:assert/strict";
const source = process.argv[2];
const dir = path.join(source, "showcase");
fs.mkdirSync(dir, { recursive: true });
const picks = [
  [
    "ticket.uz",
    "HSK AI",
    "Чипта кимники?",
    "Ўзбекча",
    "Панда ва Турна ўрин рақамини текширади. Хитойча узр сўрашни шу вазиятда эшитасиз.",
    13.5,
  ],
  [
    "notebook.ru",
    "HSK AI SHOP",
    "Охирги чизиқ сиғадими?",
    "Русча",
    "Панда катакнинг ўртасини топиб, учта чизиқни бошқатдан чизади.",
    5.2,
  ],
  [
    "speech.ru",
    "PROFESSIONAL FORMAT",
    "Сўзни биламан, лекин…",
    "Русча",
    "Қаҳрамон буюртма беришда тўхтаб қолади. Машқда менюни ёпиб, сўзни ёддан айтиб кўради.",
    6.5,
  ],
  [
    "owner",
    "ЭРКИН БУЮРТМА",
    "Бир варақнинг парвози",
    "Овозсиз",
    "Юрак чизилган қоғоз самолёт шаҳар устидан учиб, бошқа қўлларга етиб боради.",
    7.4,
  ],
];
const cards = [];
for (const [id, brand, title, language, copy, at] of picks) {
  const file = path.join(source, id + ".remote.mp4");
  const receipt = JSON.parse(
    fs.readFileSync(path.join(source, id + ".remote.json")),
  );
  assert.equal(
    createHash("sha256").update(fs.readFileSync(file)).digest("hex"),
    receipt.sha256,
  );
  const out = path.join(dir, id + ".mp4");
  fs.copyFileSync(file, out);
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-nostdin",
    "-y",
    "-ss",
    String(at),
    "-i",
    out,
    "-frames:v",
    "1",
    "-vf",
    "scale=540:960",
    "-q:v",
    "2",
    path.join(dir, id + ".jpg"),
  ]);
  const seconds = Number((receipt.frames / 30).toFixed(1));
  cards.push(`<article><div class="eyebrow">${brand}</div>
 <video aria-label="${title}" controls preload="metadata" playsinline poster="${id}.jpg" src="${id}.mp4"></video>
 <header><h2>${title}</h2></header><span>${language} · ${seconds} сония</span><p>${copy}</p>
 <a href="${id}.mp4" download>MP4 ни сақлаш ↓</a></article>`);
}
fs.writeFileSync(
  path.join(dir, "index.html"),
  `<!doctype html><html lang="uz-Cyrl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Кантент · Тўртта қисқа фильм</title><style>
*{box-sizing:border-box}body{margin:auto;max-width:1500px;background:#111217;color:#faf6ee;font:16px/1.44 system-ui;padding:clamp(18px,4vw,56px)}
main{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(20px,2vw,36px)}h1{font-size:clamp(1.8rem,3.8vw,3.5rem);line-height:1.08;letter-spacing:-.043em;margin:0 0 12px}header h2{font-size:1.28rem;line-height:1.22;margin:.75em 0 .24em}
.eyebrow{font-size:.77rem;letter-spacing:.075em;font-weight:720;color:#ffd197;margin-bottom:12px}video{width:100%;aspect-ratio:9/16;display:block;background:#07080c;border-radius:14px}p{margin:.65em 0;color:#dedee2}span{color:#b2b3bb;font-size:.91rem}a{color:#9be3d9;font-size:.94rem;text-underline-offset:4px}hr{border:none;border-top:1px solid #363741;margin:24px 0}article{display:flex;flex-direction:column}article a{margin-top:auto}article p{padding-bottom:.55em}@media(max-width:1000px){main{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:560px){main{grid-template-columns:1fr;gap:38px}video{max-height:72svh;object-fit:contain}}
</style><h1>Тўртта қисқа фильм</h1><span>Кантент · Серверда тайёрланган синов нусхалари · 1080 × 1920</span><hr>
<main>${cards.join("")}</main><script>document.addEventListener('play',e=>{for(const v of document.querySelectorAll('video'))if(v!==e.target)v.pause()},true)</script></html>`,
);
