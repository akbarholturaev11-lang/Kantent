/**
 * Plans a complete 12-format (Core) or 24-format (Full) evergreen price-free
 * HSK AI SHOP video pack from a verified live `hskai-shop_mcp` product snapshot.
 *
 * Output per format × locale (`tg`, `ru`):
 * - canonical `creativeKey` (compatible with SHOP `marketing_materials`)
 * - price-free localized script, cover, and compiled `LiveEventTrack` scenes
 * - live-price dynamic caption & keyword-comment CTA
 * - anti-spam daily distribution schedule (<= 10/day, IG Trial Reels `SS_PERFORMANCE`)
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  validatePackDiversity,
  validateProductEligibility,
  validateShopFormatItem,
} from "./shop-qa-gates.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const FPS = 30;
const sha = (v) => createHash("sha256").update(String(v)).digest("hex");

export function offerBinding({ product, offer, media }) {
  const destination =
    offer.destination_ref ||
    (offer.channel === "china" && product.slug
      ? `https://shop.hskai.app/p/${product.slug}`
      : offer.destination_ref);
  return {
    productId: product.id,
    productRevision: product.revision,
    sku: offer.sku.id,
    offer: offer.id,
    revision: offer.revision,
    price: offer.price_tjs_minor,
    destination,
    media: media.map((m) => [m.id, m.webp_sha256]).sort(),
    facts: sha(
      JSON.stringify([
        product.slug,
        product.title_ru,
        product.title_tj,
        product.description_ru,
        product.description_tj,
        offer.sku.pack_qty,
      ]),
    ),
  };
}

export function loadShopFactoryConfig(root = ROOT) {
  const formats = JSON.parse(
    fs.readFileSync(path.join(root, "content/shop/formats-24.json"), "utf8"),
  );
  const pacing = JSON.parse(
    fs.readFileSync(
      path.join(root, "content/shop/channel-pacing.json"),
      "utf8",
    ),
  );
  const tokens = JSON.parse(
    fs.readFileSync(
      path.join(root, "content/shop/visual-tokens-shop.json"),
      "utf8",
    ),
  );
  const scripts = JSON.parse(
    fs.readFileSync(
      path.join(root, "content/shop/notebook-scripts.json"),
      "utf8",
    ),
  );
  return { formats, pacing, tokens, scripts };
}

function formatTjs(minor) {
  const whole = Math.floor(minor / 100);
  const frac = minor % 100;
  return frac === 0 ? `${whole}` : `${whole}.${String(frac).padStart(2, "0")}`;
}

function extractProductFacts(product, offer) {
  const packQty = offer?.sku?.pack_qty ?? 1;
  const ruTitle = String(product.title_ru ?? product.slug);
  const tjTitle = String(product.title_tj ?? ruTitle);
  const ruDesc = String(product.description_ru ?? "");
  const tjDesc = String(product.description_tj ?? ruDesc);
  const sheetsMatch = ruDesc.match(/(\d+)\s*лист/i);
  const sheetsPerItem = sheetsMatch ? Number(sheetsMatch[1]) : null;
  const gsmMatch = ruDesc.match(/(\d+)\s*г\/м/i);
  const gsm = gsmMatch ? `${gsmMatch[1]} г/м²` : null;
  const hasWritingTag = [
    ...(product.categories ?? []),
    ...(product.tags ?? []),
  ].some((t) => /writing|characters|иероглиф|тетрад|дафтар/i.test(String(t)));
  return {
    packQty,
    sheetsPerItem,
    totalSheets: packQty * sheetsPerItem,
    gsm,
    hasWritingTag,
    ruTitle,
    tjTitle,
    ruDesc,
    tjDesc,
    priceTjs: formatTjs(offer.price_tjs_minor),
    keywordRu: hasWritingTag ? "ТЕТРАДЬ" : "КАТАЛОГ",
    keywordTj: hasWritingTag ? "ДАФТАР" : "КАТАЛОГ",
  };
}

function tokenizeHeadline(text, startFrame, highlightWord = null) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  return words.map((w, i) => ({
    text: w,
    icon: null,
    frame: startFrame + i * 3,
    highlight: highlightWord
      ? w
          .toLocaleLowerCase("und")
          .includes(highlightWord.toLocaleLowerCase("und"))
      : i === words.length - 1,
  }));
}

function buildEvergreenEvents({
  format,
  locale,
  facts,
  productImage,
  scripts,
}) {
  const isTj = locale === "tg";
  const kw = isTj ? facts.keywordTj : facts.keywordRu;
  const moodsByLayer = {
    "attention-problem": ["red", "dark", "green", "night"],
    "story-focus": ["warm", "night", "blue", "green"],
    "proof-education": ["dark", "blue", "night", "green"],
    "conversion-offer": ["night", "dark", "warm", "green"],
  };
  const moods = moodsByLayer[format.layer] ?? [
    "dark",
    "night",
    "blue",
    "green",
  ];

  const copyMap = buildLocalizedFormatCopy(format.id, isTj, facts, kw);
  const draft = scripts[locale]?.[format.id];
  if (!draft?.trim()) throw Error("independent SHOP script required");
  const values = {
    qty: facts.packQty,
    sheets: facts.sheetsPerItem,
    total: facts.totalSheets,
  };
  copyMap.narration = draft.replace(/\{(qty|sheets|total)\}/g, (_, name) =>
    String(values[name]),
  );
  if (format.ctaMode === "keyword-comment" && format.voiceMode === "voiced")
    copyMap.narration += isTj
      ? " Агар тафсилот хоҳед, дар шарҳ «" + kw + "» нависед."
      : " Интересны подробности? Напиши «" + kw + "» в комментариях.";
  const stepFrames = format.voiceMode === "kinetic-music" ? 96 : 102; // <= 3.4s per event (< 3600ms gate!)
  let cursor = 0;

  const events = copyMap.beats.map((beat, idx) => {
    const from = cursor;
    const dur = Math.min(105, Math.max(72, beat.frames ?? stepFrames));
    const to = from + dur;
    cursor = to;
    const stage = enrichStageWithImage(beat.stage, productImage);
    return {
      id: `${format.id.toLowerCase()}-ev-${idx + 1}`,
      cue: beat.cue,
      sceneId:
        idx === 0
          ? "hook"
          : idx === copyMap.beats.length - 1
            ? "close"
            : `body-${idx}`,
      from,
      to,
      mood: beat.mood ?? moods[idx % moods.length],
      transition: idx === 0 ? "first" : idx % 2 === 1 ? "whip" : "blur",
      highlightTone:
        beat.tone ??
        (idx === 0
          ? "brand"
          : idx === copyMap.beats.length - 1
            ? "good"
            : "gold"),
      highlightStyle: "pill",
      headline: tokenizeHeadline(beat.headline, from + 2, beat.highlight),
      caption: beat.caption
        ? beat.caption
            .split(/\s+/)
            .filter(Boolean)
            .map((t, wi) => ({
              text: t,
              frame: from + 8 + wi * 5,
            }))
        : [],
      stage,
      steps: beat.steps ?? [],
      cast: beat.cast ?? null,
    };
  });

  const totalFrames = cursor;
  return {
    copy: copyMap,
    totalFrames,
    liveEvents: {
      version: 1,
      fps: FPS,
      episodeId: `shop-${format.id.toLowerCase()}-${locale}`,
      language: locale,
      lessonTextHash: sha(copyMap.narration),
      voiceTextHash: sha(copyMap.narration),
      audioSha256: null,
      scenes: [{ id: "main", events }],
    },
  };
}

function enrichStageWithImage(stage, productImage) {
  const needsImg = new Set([
    "shop-hero",
    "shop-macro",
    "shop-compare",
    "shop-story",
    "shop-keyword-cta",
  ]);
  if (needsImg.has(stage.type) && !stage.image && productImage) {
    return { ...stage, image: productImage };
  }
  return stage;
}

function buildLocalizedFormatCopy(formatId, isTj, f, kw) {
  const packLabel = isTj
    ? `${f.packQty} дафтар · А5`
    : `${f.packQty} тетрадей · А5`;
  const gridSpec = isTj ? "Катаки калон барои 汉字" : "Крупная клетка для 汉字";
  const paperSpec = f.gsm
    ? isTj
      ? `Коғази сафед ${f.gsm}`
      : `Белая бумага ${f.gsm}`
    : isTj
      ? "Коғази сафеди босифат"
      : "Плотная белая бумага";
  const ctaPrompt = isTj ? "Дар шарҳ нависед:" : "Напиши в комментариях:";
  const ctaSub = isTj ? "Тафсилоти маҷмуа" : "Подробнее о наборе";

  const templates = {
    F01: {
      hookLine: isTj
        ? "Иероглифҳо каҷ мебароянд?"
        : "Иероглифы выходят кривыми?",
      tagPill: gridSpec,
      beats: [
        {
          headline: isTj
            ? "Иероглифҳо каҷ мебароянд?"
            : "Иероглифы выходят кривыми?",
          stage: {
            type: "shop-story",
            castId: "panda",
            castMood: "confused",
            bubble: isTj ? "Хат нобаробар шуд..." : "Строки плывут...",
            showProduct: false,
          },
        },
        {
          headline: isTj ? "Сир дар андозаи катак" : "Дело в размере клетки",
          stage: {
            type: "shop-compare",
            badTitle: isTj ? "Катаки хурди оддӣ" : "Обычная мелкая клетка",
            badSub: isTj
              ? "Хатҳо ба ҳам мечаспанд"
              : "Черты наезжают друг на друга",
            goodTitle: gridSpec,
            goodSub: isTj
              ? "Ҳар аломат дар хонаи худ"
              : "Каждый знак в своём квадрате",
          },
        },
        {
          headline: isTj
            ? `${f.packQty} дафтар барои машқ`
            : `Набор из ${f.packQty} тетрадей А5`,
          stage: {
            type: "shop-hero",
            pill: `${packLabel} · ${paperSpec}`,
            tone: "gold",
            badge: "✓",
          },
        },
        {
          headline: isTj
            ? `Дар шарҳ ${kw} нависед`
            : `Напиши ${kw} в комментариях`,
          stage: {
            type: "shop-keyword-cta",
            keyword: kw,
            prompt: ctaPrompt,
            sub: ctaSub,
          },
        },
      ],
    },
    F02: {
      hookLine: isTj ? "Хатои №1 дар машқи 汉字" : "Ошибка №1 при письме 汉字",
      tagPill: isTj ? "Хато → Роҳи дуруст" : "Ошибка → Решение",
      beats: [
        {
          headline: isTj
            ? "Хатои №1 дар машқи 汉字"
            : "Ошибка №1 при письме 汉字",
          stage: {
            type: "shop-compare",
            badTitle: isTj ? "Варақи оддии хурд" : "Мелкая клетка 5 мм",
            badSub: isTj
              ? "Шакли 汉字 вайрон мешавад"
              : "Теряются пропорции 汉字",
            goodTitle: gridSpec,
            goodSub: isTj ? "Фосиларо санҷед" : "Сравни ширину частей",
          },
        },
        {
          headline: isTj
            ? "Бубинед: катаки васеъ"
            : "Посмотри на размер клетки",
          stage: {
            type: "shop-macro",
            focusX: 68,
            focusY: 72,
            zoom: 1.85,
            callout: gridSpec,
            sub: paperSpec,
          },
        },
        {
          headline: isTj ? "Маҷмуаи пурраи А5" : "Готовый набор формата А5",
          stage: {
            type: "shop-hero",
            pill: packLabel,
            tone: "good",
            badge: "✓",
          },
        },
        {
          headline: isTj ? `Калимаи ${kw} нависед` : `Пиши ${kw} в комментарии`,
          stage: {
            type: "shop-keyword-cta",
            keyword: kw,
            prompt: ctaPrompt,
            sub: ctaSub,
          },
        },
      ],
    },
    F03: {
      hookLine: isTj
        ? "Чаро иероглиф зуд фаромӯш мешавад?"
        : "Почему 汉字 быстро забываются?",
      tagPill: isTj ? "Аз ёд нависед" : "Проверка по памяти",
      beats: [
        {
          headline: isTj
            ? "Чаро 汉字 зуд фаромӯш мешавад?"
            : "Почему 汉字 быстро забываются?",
          stage: {
            type: "question",
            q: isTj ? "Танҳо хондан кифоя аст?" : "Хватит ли только читать?",
            a: isTj
              ? "Не — даст ҳам бояд нависад"
              : "Нет — нужна мышечная память",
          },
        },
        {
          headline: isTj ? "3 омили хотираи даст" : "3 правила мышечной памяти",
          stage: {
            type: "shop-spec-card",
            items: [
              {
                text: isTj
                  ? "1 катак = 1 аломати комил"
                  : "1 квадрат = 1 полный иероглиф",
                ok: true,
              },
              {
                text: isTj
                  ? "Коғази сафеди равшан"
                  : `${paperSpec} — чёткий контраст`,
                ok: true,
              },
              {
                text: isTj
                  ? "Машқи кӯтоҳи ҳаррӯза"
                  : "Короткая практика каждый день",
                ok: true,
              },
            ],
          },
        },
        {
          headline: isTj
            ? "Асбоби дуруст барои оғоз"
            : "Правильный инструмент для старта",
          stage: {
            type: "shop-hero",
            pill: `${packLabel} · HSK AI SHOP`,
            tone: "info",
            badge: "✓",
          },
        },
      ],
    },
    F04: {
      hookLine: isTj
        ? "Кадом катак барои 汉字 дуруст аст?"
        : "Какая клетка лучше для 汉字?",
      tagPill: isTj ? "Тести 3-сониягӣ" : "Тест за 3 секунды",
      beats: [
        {
          headline: isTj ? "Барои 汉字 кадомаш беҳтар?" : "Что лучше для 汉字?",
          stage: {
            type: "choice",
            options: [
              { text: isTj ? "А · Хурд" : "А · Мелкая", sub: "5 мм" },
              { text: isTj ? "Б · Калон" : "Б · Крупная", sub: "汉字" },
            ],
            correct: 1,
          },
        },
        {
          headline: isTj
            ? "Ҷавоби дуруст: катаки калон"
            : "Верно: крупная клетка",
          stage: {
            type: "shop-macro",
            focusX: 68,
            focusY: 72,
            zoom: 1.85,
            callout: gridSpec,
            sub: isTj
              ? "Ҳошияи сурх · кунҷи мудаввар"
              : "Красные поля · скруглённые углы",
          },
        },
        {
          headline: isTj
            ? `${f.packQty} дафтар дар як маҷмуа`
            : `${f.packQty} тетрадей в наборе`,
          stage: {
            type: "shop-hero",
            pill: packLabel,
            tone: "good",
            badge: "✓",
          },
        },
        {
          headline: isTj ? `Барои нарх ${kw} нависед` : `Напиши ${kw} за ценой`,
          stage: {
            type: "shop-keyword-cta",
            keyword: kw,
            prompt: ctaPrompt,
            sub: ctaSub,
          },
        },
      ],
    },
    F07: isTj
      ? {
          hookLine: "Кадомаш намуна буд?",
          tagPill: "Дафтари Панда",
          beats: [
            {
              cue: "Панда",
              headline: "Намуна куҷост?",
              stage: {
                type: "shop-story",
                castId: "panda",
                castMood: "loading",
                bubble: "Аз ёд?",
                showProduct: false,
              },
            },
            {
              cue: "Дар дафтари",
              headline: "Як катак холӣ",
              stage: { type: "shop-hero", pill: gridSpec },
            },
            {
              cue: "Аввал",
              headline: "Нигоҳ кун",
              stage: {
                type: "shop-macro",
                focusX: 68,
                focusY: 72,
                zoom: 1.5,
                callout: gridSpec,
              },
            },
            {
              cue: "Баъд",
              headline: "Аз ёд навис",
              stage: {
                type: "shop-story",
                castId: "panda",
                castMood: "talk",
                bubble: "Намунаро пӯшон",
                showProduct: true,
              },
            },
            {
              cue: "Ду аломатро",
              headline: "Чӣ намерасад?",
              stage: {
                type: "shop-story",
                castId: "panda",
                castMood: "wrong",
                bubble: "Як хат!",
                showProduct: true,
              },
            },
          ],
        }
      : {
          hookLine: "Куда делась последняя черта?",
          tagPill: "История Панды",
          beats: [
            {
              cue: "Последняя",
              headline: "Не поместилась",
              stage: {
                type: "shop-story",
                castId: "panda",
                castMood: "wrong",
                bubble: "За краем!",
                showProduct: false,
              },
            },
            {
              cue: "Панда",
              headline: "Слишком близко к краю",
              stage: {
                type: "shop-story",
                castId: "panda",
                castMood: "loading",
                bubble: "Где начать?",
                showProduct: false,
              },
            },
            {
              cue: "Он открывает",
              headline: "Крупная клетка",
              stage: { type: "shop-hero", pill: gridSpec },
            },
            {
              cue: "На этот",
              headline: "Сначала центр",
              stage: {
                type: "shop-macro",
                focusX: 68,
                focusY: 72,
                zoom: 1.5,
                callout: gridSpec,
              },
            },
            {
              cue: "Проводит",
              headline: "Сверху вниз",
              stage: {
                type: "shop-story",
                castId: "panda",
                castMood: "talk",
                bubble: "Раз",
                showProduct: true,
              },
            },
            {
              cue: "Теперь",
              headline: "Длинная черта",
              stage: {
                type: "shop-story",
                castId: "panda",
                castMood: "idle",
                bubble: "Три",
                showProduct: true,
              },
            },
            {
              cue: "Осталось",
              headline: "По краям есть место",
              stage: {
                type: "shop-story",
                castId: "panda",
                castMood: "correct",
                bubble: "Получилось!",
                showProduct: true,
              },
            },
            {
              cue: "Три черты",
              headline: "Один знак",
              stage: {
                type: "shop-story",
                castId: "panda",
                castMood: "proud",
                bubble: "Ещё раз",
                showProduct: true,
              },
            },
          ],
        },
    F08: {
      hookLine: isTj
        ? "Имтиҳони HSK пагоҳ аст — қисми 1"
        : "До экзамена неделя — часть 1",
      tagPill: isTj ? "Силсила · Қисми 1" : "Серия · Часть 1",
      beats: [
        {
          headline: isTj
            ? "То имтиҳон як ҳафта монд"
            : "До экзамена одна неделя",
          stage: {
            type: "shop-story",
            castId: "panda",
            castMood: "panic",
            bubble: isTj ? "50 иероглиф омехта шуд!" : "Путаю 50 иероглифов!",
            showProduct: false,
          },
        },
        {
          headline: isTj
            ? "Устод асбоби дурустро дод"
            : "Учитель дал нужный инструмент",
          stage: {
            type: "shop-story",
            castId: "crane",
            castMood: "talk",
            bubble: isTj ? "Бо катаки калон сар кун" : "Начни с крупной клетки",
            showProduct: true,
          },
        },
        {
          headline: isTj
            ? "Оё Панда пагоҳ мегузарад?"
            : "Справится ли Панда завтра?",
          stage: {
            type: "question",
            q: isTj ? "Қисми 2-ро интизор шавед" : "Что случится на проверке?",
            a: isTj ? "Дар қисми навбатӣ мебинем" : "Покажем в следующей части",
          },
        },
      ],
    },
    F09: {
      hookLine: isTj ? "Одати 15-дақиқагии шом" : "Вечерний ритуал 15 минут",
      tagPill: isTj ? "Бе овоз · Ритм" : "Кинетика · Ритм",
      beats: [
        {
          headline: isTj ? "15 дақиқа ҳар шом" : "15 минут каждый вечер",
          stage: {
            type: "progress",
            value: 100,
            label: isTj ? "Одати устувори HSK" : "Привычка письма HSK",
            items: [
              {
                label: isTj ? "5 дақ · 5 аломат" : "5 мин · 5 знаков",
                value: 33,
              },
              {
                label: isTj ? "5 дақ · 1 саҳифа" : "5 мин · 1 страница",
                value: 66,
              },
              { label: isTj ? "5 дақ · такрор" : "5 мин · повтор", value: 100 },
            ],
          },
        },
        {
          headline: gridSpec,
          stage: { type: "shop-hero", pill: packLabel, tone: "gold" },
        },
        {
          headline: paperSpec,
          stage: {
            type: "shop-macro",
            focusX: 68,
            focusY: 72,
            zoom: 1.85,
            callout: isTj ? "Кунҷҳои мудаввар · А5" : "Скруглённые углы · А5",
            sub: gridSpec,
          },
        },
        {
          headline: isTj ? "Пайванд дар тавсиф" : "Ссылка и цена в описании",
          stage: {
            type: "shop-keyword-cta",
            keyword: kw,
            prompt: ctaPrompt,
            sub: ctaSub,
          },
        },
      ],
    },
    F13: {
      hookLine: isTj ? "Дар дохили маҷмуа чӣ ҳаст?" : "Что внутри набора А5?",
      tagPill: isTj ? "Макро-назар" : "Макро-обзор",
      beats: [
        {
          headline: isTj ? "Дар дохили маҷмуа чӣ ҳаст?" : "Что внутри набора?",
          stage: {
            type: "shop-hero",
            pill: `${f.packQty} × ${f.sheetsPerItem} ${isTj ? "варақ" : "листов"}`,
            tone: "gold",
          },
        },
        {
          headline: gridSpec,
          stage: {
            type: "shop-macro",
            focusX: 68,
            focusY: 72,
            zoom: 1.9,
            callout: gridSpec,
            sub: paperSpec,
          },
        },
        {
          headline: isTj ? "Хусусиятҳои дақиқ" : "Точные характеристики",
          stage: {
            type: "shop-spec-card",
            items: [
              { text: packLabel, ok: true },
              { text: paperSpec, ok: true },
              {
                text: isTj
                  ? "Ҳошияи сурх ва кунҷи мудаввар"
                  : "Красные поля и мягкие углы",
                ok: true,
              },
            ],
          },
        },
        {
          headline: isTj
            ? "Нарх ва пайванд дар тавсиф"
            : "Цена и ссылка в описании",
          stage: {
            type: "shop-keyword-cta",
            keyword: kw,
            prompt: ctaPrompt,
            sub: ctaSub,
          },
        },
      ],
    },
    F14: {
      hookLine: isTj
        ? "Чӣ тавр дуруст машқ кунем?"
        : "Как правильно писать в клетке?",
      tagPill: isTj ? "Дастури 3-қадама" : "Гид за 3 шага",
      beats: [
        {
          headline: isTj
            ? "Қадами 1: 1 катак = 1 汉字"
            : "Шаг 1: 1 клетка = 1 汉字",
          stage: {
            type: "shop-macro",
            focusX: 68,
            focusY: 72,
            zoom: 1.85,
            callout: "1 □ = 1 汉字",
            sub: isTj ? "Андозаи баробар" : "Ровный масштаб",
          },
        },
        {
          headline: isTj ? "Қадамҳои 2 ва 3" : "Шаги 2 и 3 для памяти",
          stage: {
            type: "shop-spec-card",
            items: [
              {
                text: isTj
                  ? "Аз чап ба рост, аз боло ба поён"
                  : "Порядок черт: сверху вниз",
                ok: true,
              },
              {
                text: isTj
                  ? "Сатри охир — аз ёд бе намуна"
                  : "Последняя строка — по памяти",
                ok: true,
              },
              {
                text: isTj ? "Бо намуна муқоиса кунед" : "Сравни с образцом",
                ok: true,
              },
            ],
          },
        },
        {
          headline: isTj
            ? "Барои машқи ҳаррӯза омода"
            : "Готово к ежедневной практике",
          stage: {
            type: "shop-hero",
            pill: packLabel,
            tone: "good",
            badge: "✓",
          },
        },
        {
          headline: isTj
            ? `Сабт кунед ва ${kw} нависед`
            : `Сохрани и напиши ${kw}`,
          stage: {
            type: "shop-keyword-cta",
            keyword: kw,
            prompt: ctaPrompt,
            sub: ctaSub,
          },
        },
      ],
    },
    F15: {
      hookLine: isTj ? "Ин ба кӣ мувофиқ НЕСТ?" : "Кому этот набор НЕ нужен?",
      tagPill: isTj ? "Филтри ростқавл" : "Честный фильтр",
      beats: [
        {
          headline: isTj ? "Ба кӣ лозим НЕСТ?" : "Кому НЕ подойдёт?",
          stage: {
            type: "shop-spec-card",
            items: [
              {
                text: isTj
                  ? "Фақат гӯшкунӣ бе навиштан"
                  : "Только аудио без письма",
                ok: false,
              },
              {
                text: isTj
                  ? "Омӯзиши 汉字 ва HSK 1–3"
                  : "Изучение 汉字 и HSK 1–3",
                ok: true,
              },
              {
                text: isTj ? "Талабагон ва навомӯзон" : "Новички и школьники",
                ok: true,
              },
            ],
          },
        },
        {
          headline: isTj
            ? "Фарқи равшан дар амал"
            : "Почему именно этот формат",
          stage: {
            type: "shop-compare",
            badTitle: isTj ? "Дафтари номувофиқ" : "Случайная тетрадь",
            badSub: isTj
              ? "Дилгиркунанда ва нобаробар"
              : "Мешает видеть структуру",
            goodTitle: gridSpec,
            goodSub: `${packLabel} · ${paperSpec}`,
          },
        },
        {
          headline: isTj
            ? `Агар ба ту мувофиқ аст — ${kw}`
            : `Если это про тебя — пиши ${kw}`,
          stage: {
            type: "shop-keyword-cta",
            keyword: kw,
            prompt: ctaPrompt,
            sub: ctaSub,
          },
        },
      ],
    },
    F19: {
      hookLine: isTj ? "Саҳифаро нигоҳ доред" : "Оставь обе попытки",
      tagPill: packLabel,
      beats: [
        {
          headline: isTj
            ? "Иероглифҳои зебо ва баробар"
            : "Ровные и аккуратные 汉字",
          stage: {
            type: "shop-story",
            castId: "dragon",
            castMood: "happy",
            bubble: isTj ? "Хатти зебои 汉字!" : "Чёткий почерк 汉字!",
            showProduct: true,
          },
        },
        {
          headline: isTj
            ? `${f.packQty} дафтари А5 · Катаки калон`
            : `${f.packQty} тетрадей А5 · Крупная клетка`,
          stage: {
            type: "shop-hero",
            pill: `${packLabel} · ${paperSpec}`,
            tone: "gold",
            badge: "✓",
          },
        },
        {
          headline: isTj
            ? "Ҳама чиз барои оғози осон"
            : "Всё для комфортного старта",
          stage: {
            type: "shop-spec-card",
            items: [
              { text: gridSpec, ok: true },
              {
                text: `${f.packQty} × ${f.sheetsPerItem} = ${f.totalSheets} ${isTj ? "варақ" : "листов"}`,
                ok: true,
              },
              { text: paperSpec, ok: true },
            ],
          },
        },
        {
          headline: isTj
            ? `Дар шарҳ ${kw} нависед`
            : `Напиши ${kw} в комментариях`,
          stage: {
            type: "shop-keyword-cta",
            keyword: kw,
            prompt: ctaPrompt,
            sub: ctaSub,
          },
        },
      ],
    },
    F20: {
      hookLine: isTj
        ? `${f.packQty} дафтар · Катаки калон`
        : `${f.packQty} тетрадей · Крупная клетка`,
      tagPill: isTj ? "Спотлайт · 12с" : "Спотлайт · 12с",
      beats: [
        {
          headline: isTj
            ? `${f.packQty} дафтари А5`
            : `Набор ${f.packQty} тетрадей А5`,
          frames: 84,
          stage: {
            type: "shop-hero",
            pill: gridSpec,
            tone: "brand",
            badge: "✓",
          },
        },
        {
          headline: isTj
            ? `${f.totalSheets} варақ барои 汉字`
            : `${f.totalSheets} листов для 汉字`,
          frames: 84,
          stage: {
            type: "shop-macro",
            focusX: 68,
            focusY: 72,
            zoom: 1.85,
            callout: paperSpec,
            sub: isTj ? "Кунҷҳои мудаввар" : "Скруглённые уголки",
          },
        },
        {
          headline: isTj
            ? `Нарх ва пайванд: ${kw}`
            : `Цена и ссылка: пиши ${kw}`,
          frames: 90,
          stage: {
            type: "shop-keyword-cta",
            keyword: kw,
            prompt: ctaPrompt,
            sub: ctaSub,
          },
        },
      ],
    },
  };

  if (isTj && formatId === "F01") {
    const cues = ["Дар дафтари", "Ӯ як", "Акнун", "Агар тафсилот"];
    const headlines = [
      "Ду сатр ба ҳам расид",
      "Як катак холӣ",
      "Ҷой барои ислоҳ",
      "Дар шарҳ " + kw + " нависед",
    ];
    templates[formatId].beats.forEach((beat, i) => {
      beat.cue = cues[i];
      beat.headline = headlines[i];
    });
    templates[formatId].beats[1].stage = {
      type: "shop-compare",
      badTitle: "Бе фосила",
      badSub: "Ду сатр ба ҳам расид",
      goodTitle: "Як катак холӣ",
      goodSub: "Ҷой барои ислоҳ",
    };
  }
  if (isTj && formatId === "F19") {
    templates[formatId].beats = [
      {
        cue: "Панда хост",
        headline: "Саҳифаро накан!",
        stage: {
          type: "shop-story",
          castId: "panda",
          castMood: "confused",
          bubble: "Хато кардам…",
          showProduct: false,
        },
      },
      {
        cue: "Устод гуфт",
        headline: "Саҳифаро нигоҳ дор",
        stage: { type: "shop-hero", pill: packLabel },
      },
      {
        cue: "Панда дар",
        headline: "Ҳамон сатрро аз нав навис",
        stage: {
          type: "shop-macro",
          focusX: 65,
          focusY: 65,
          zoom: 1.5,
          callout: gridSpec,
        },
      },
      {
        cue: "Шумо чӣ",
        headline: "Чӣ фарқро мебинед?",
        stage: {
          type: "shop-compare",
          badTitle: "Кӯшиши аввал",
          badSub: "Сатри пештара",
          goodTitle: "Кӯшиши дуюм",
          goodSub: "Сатри нав",
        },
      },
      templates[formatId].beats.at(-1),
    ];
    templates[formatId].beats.at(-1).cue = "Агар тафсилот";
  }
  if (templates[formatId]) return templates[formatId];

  // Deterministic unique copy for Extended-24 formats (F05, F06, F10..F12, F16..F18, F21..F24)
  const extHooks = {
    F05: isTj ? "Пеш ва баъд аз катаки калон" : "До и после крупной клетки",
    F06: isTj ? "Оддӣ vs барои 汉字" : "Обычная vs для 汉字",
    F10: isTj ? "Рӯзи аввали донишҷӯи HSK" : "POV: твой старт в HSK",
    F11: isTj
      ? `${f.packQty} дафтар барои чӣ лозим?`
      : `Зачем сразу ${f.packQty} тетрадей?`,
    F12: isTj ? "Калимаи имрӯз: 本子 (дафтар)" : "Слово дня: 本子 (тетрадь)",
    F16: isTj
      ? `${f.packQty} × ${f.sheetsPerItem} = ${f.totalSheets} варақ!`
      : `${f.packQty} × ${f.sheetsPerItem} = ${f.totalSheets} листов!`,
    F17: isTj
      ? "3 саволи маъмул дар бораи дафтар"
      : "3 главных вопроса о наборе",
    F18: isTj
      ? "HSK AI + Дафтари катаки калон"
      : "HSK AI + Тетрадь в крупную клетку",
    F21: isTj
      ? "Тӯҳфаи фоиданок барои омӯзиш"
      : "Полезный старт-подарок для HSK",
    F22: isTj
      ? "Ҳоло ҳам бо варақи оддӣ менависӣ?"
      : "Всё ещё пишешь в мелкой клетке?",
    F23: isTj ? "Машқи 汉字 дар катаки калон" : "Закрепи 汉字 на бумаге",
    F24: isTj ? "Витринаи HSK AI SHOP · А5" : "Витрина HSK AI SHOP · А5",
  };

  const hookLine = extHooks[formatId] ?? `${formatId} · ${gridSpec}`;
  return {
    hookLine,
    tagPill: packLabel,
    beats: [
      {
        headline: hookLine,
        stage:
          formatId === "F16"
            ? {
                type: "shop-pack-math",
                left: f.packQty,
                right: f.sheetsPerItem,
                total: f.totalSheets,
                unitLabel: isTj ? "варақ барои машқ" : "листов для практики",
                formulaLabel: `${f.packQty} × ${f.sheetsPerItem}`,
                footnote: isTj
                  ? "Варақҳои тамоми маҷмуа"
                  : "Листы во всём наборе",
              }
            : formatId === "F12"
              ? {
                  type: "hanzi",
                  text: "本子",
                  pinyin: "běnzi",
                  meaning: isTj ? "дафтар" : "тетрадь",
                  state: "correct",
                }
              : {
                  type: "shop-hero",
                  pill: packLabel,
                  tone: "gold",
                  badge: "✓",
                },
      },
      {
        headline: gridSpec,
        stage: {
          type: "shop-macro",
          focusX: 68,
          focusY: 72,
          zoom: 1.85,
          callout: gridSpec,
          sub: paperSpec,
        },
      },
      {
        headline: ["F05", "F12", "F23", "F24"].includes(formatId)
          ? isTj
            ? "Аз HSK AI ба машқи даст"
            : "Закрепляй уроки рукой"
          : isTj
            ? `Дар шарҳ ${kw} нависед`
            : `Напиши ${kw} в комментариях`,
        stage: ["F05", "F12", "F23", "F24"].includes(formatId)
          ? {
              type: "shop-hero",
              pill: `${packLabel} · HSK AI SHOP`,
              tone: "good",
              badge: "✓",
            }
          : {
              type: "shop-keyword-cta",
              keyword: kw,
              prompt: ctaPrompt,
              sub: ctaSub,
            },
      },
    ],
  };
}

function buildLiveCaption({ format, locale, facts, offer, publicLinkUrl }) {
  const isTj = locale === "tg";
  const link = publicLinkUrl ?? offer.destination_ref;
  if (format.ctaMode === "no-cta") {
    return isTj
      ? `${facts.tjTitle}\nМашқи 汉字 бо катаки калон. #HSKAISHOP #Хитойӣ`
      : `${facts.ruTitle}\nПрактика 汉字 в крупной клетке. #HSKAISHOP #КитайскийЯзык`;
  }
  if (
    format.ctaMode === "telegram-card" ||
    format.ctaMode === "description-link"
  ) {
    return isTj
      ? `${facts.tjTitle}\n\n• ${facts.packQty} дона · ${facts.totalSheets} варақ\n• Нархи ҷорӣ: ${facts.priceTjs} сомонӣ\n• Фармоиш: ${link}`
      : `${facts.ruTitle}\n\n• ${facts.packQty} шт. · ${facts.totalSheets} листов\n• Актуальная цена: ${facts.priceTjs} сомони\n• Заказать: ${link}`;
  }
  return isTj
    ? `${facts.tjTitle}\n\nНархи маҷмуа ${facts.priceTjs} сомонӣ. Барои фармоиш ба саҳифаи мол гузаред.\n${link}`
    : `${facts.ruTitle}\n\nЦена набора ${facts.priceTjs} сомони. Посмотреть товар и оформить заказ можно по ссылке.\n${link}`;
}

/** Schedule items into safe anti-spam daily slots (<= 10/day, IG Trial Reels SS_PERFORMANCE + TG). */
export function buildAntiSpamSchedule(
  items,
  pacing,
  {
    startDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    timezoneOffset = "+05:00",
  } = {},
) {
  const slots = [];
  const igCfg = pacing.channels?.instagram;
  const tgCfg = pacing.channels?.telegram;
  const dailyCap = pacing.productionTarget?.dailySafeDistributionCap ?? 10;
  const igDailyMax = igCfg?.trialReels?.dailyCap ?? 5;
  const tgDailyMax = tgCfg?.dailyCap ?? 3;
  const baseMs = Date.parse(`${startDate}T09:00:00${timezoneOffset}`);

  let dayIdx = 0;
  let dayTotal = 0;
  let dayIg = 0;
  let dayTg = 0;

  const advanceDay = () => {
    dayIdx += 1;
    dayTotal = 0;
    dayIg = 0;
    dayTg = 0;
  };

  for (const item of items) {
    if (item.formatId === "F23") {
      if (!pacing.channels.hskAiAppLimitWindow?.enabled) continue;
      slots.push({
        slotId: `slot-${item.creativeKey}-s1204g`,
        itemId: item.itemId,
        platform: "hsk-ai-s1204g",
        publishMode: "limit-window",
        trialGraduationStrategy: null,
        scheduledFor: new Date(baseMs).toISOString(),
        retention: "pinned",
      });
      continue;
    }

    if (dayTotal >= dailyCap || dayIg >= igDailyMax) {
      advanceDay();
    }

    const preferTg =
      tgCfg?.enabled &&
      (tgCfg?.allowedFormats ?? []).includes(item.formatId) &&
      dayTg < tgDailyMax;
    if (preferTg) {
      const when = new Date(
        baseMs +
          dayIdx * 86400000 +
          dayTg * (tgCfg.minSpacingMinutes ?? 180) * 60000,
      );
      slots.push({
        slotId: `slot-${item.creativeKey}-tg`,
        itemId: item.itemId,
        platform: "telegram",
        destinationId: tgCfg.verifiedAccountId,
        publishMode: "channel-post",
        trialGraduationStrategy: null,
        scheduledFor: when.toISOString(),
        retention: "ephemeral",
      });
      dayTg += 1;
      dayTotal += 1;
    }

    if (igCfg?.enabled && dayIg < igDailyMax && dayTotal < dailyCap) {
      const when = new Date(
        baseMs +
          dayIdx * 86400000 +
          dayIg * (igCfg?.trialReels?.minSpacingMinutes ?? 120) * 60000,
      );
      slots.push({
        slotId: `slot-${item.creativeKey}-ig`,
        itemId: item.itemId,
        platform: "instagram",
        destinationId: igCfg?.verifiedAccountId,
        publishMode: igCfg?.trialReels?.enabled ? "trial-reel" : "reel",
        trialGraduationStrategy: igCfg?.trialReels?.enabled
          ? (igCfg.trialReels.graduationStrategy ?? "SS_PERFORMANCE")
          : null,
        scheduledFor: when.toISOString(),
        retention: "ephemeral",
      });
      dayIg += 1;
      dayTotal += 1;
    }
  }

  return slots;
}

/**
 * Main Pack Planner: Product Snapshot -> 12 or 24 Evergreen Format Items + QA + Anti-Spam Schedule.
 */
export function planShopProductPack({
  productPayload,
  mediaPayload,
  productImagePublicPath = null,
  packSize = 12,
  locales = null,
  startDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  root = ROOT,
}) {
  const { formats: formatCfg, pacing, scripts } = loadShopFactoryConfig(root);
  const eligibility = validateProductEligibility(productPayload, mediaPayload);
  if (!eligibility.ok) {
    return {
      ok: false,
      stage: "product-ineligible",
      errors: eligibility.errors,
      pack: null,
    };
  }

  const targetLocales = locales ?? pacing.languages ?? ["tg", "ru"];
  const selectedFormats =
    packSize === 24
      ? formatCfg.formats
      : formatCfg.formats.filter((f) => f.tier === "core-12");

  const facts = extractProductFacts(eligibility.product, eligibility.offer);
  if (
    !Array.isArray(targetLocales) ||
    !targetLocales.length ||
    targetLocales.some((l) => !pacing.languages.includes(l)) ||
    new Set(targetLocales).size !== targetLocales.length ||
    ![12, 24].includes(packSize)
  )
    throw Error("Unsupported SHOP pack or locale");
  // These recipes describe square-grid A5 notebooks. Never project their specs onto another SKU.
  if (
    !facts.hasWritingTag ||
    !facts.sheetsPerItem ||
    !Number.isSafeInteger(eligibility.offer.sku.pack_qty) ||
    !/крупн[а-я]+ клетк/iu.test(facts.ruDesc) ||
    !/[АA]5/u.test(facts.ruDesc) ||
    !productPayload.product?.description_tj ||
    !productPayload.product?.title_tj
  )
    return {
      ok: false,
      stage: "product-brief-required",
      errors: ["verified-grid-notebook-facts-required"],
      pack: null,
    };
  const slugShort = eligibility.product.slug
    .slice(0, 18)
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+$/, "");
  const productKey = sha(eligibility.product.id).slice(0, 12);
  const packId = `shop-${slugShort}-${productKey}-r${eligibility.product.revision}-p${selectedFormats.length}`;

  const items = [];
  const itemErrors = [];

  for (const locale of targetLocales) {
    for (const format of selectedFormats) {
      const creativeKey =
        `sp_${productKey}_${format.id.toLowerCase()}_${locale}_r${eligibility.product.revision}`
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, "_");
      const built = buildEvergreenEvents({
        scripts,
        format,
        locale,
        facts,
        productImage: productImagePublicPath,
      });
      const boundOffer = offerBinding(eligibility);
      const item = {
        draftOnly: true,
        targetDurationSec: format.targetDurationSec,
        timing:
          format.voiceMode === "voiced" ? "unmeasured-draft" : "kinetic-draft",
        itemId: `${packId}-${format.id.toLowerCase()}-${locale}`,
        packId,
        offerBinding: boundOffer,
        formatId: format.id,
        formatSlug: format.slug,
        funnelLayer: format.layer,
        tier: format.tier,
        locale,
        creativeKey,
        voiceMode: format.voiceMode,
        ctaMode: format.ctaMode,
        retention: format.retention ?? "ephemeral",
        s1204gEligible: Boolean(format.s1204gEligible),
        narration: built.copy.narration,
        openingHook: built.copy.hookLine,
        cover: {
          hookLine: built.copy.hookLine,
          tagPill: built.copy.tagPill,
          imageSrc: productImagePublicPath,
          castId:
            format.layer === "story-focus"
              ? "panda"
              : format.layer === "conversion-offer"
                ? "dragon"
                : "crane",
          castMood: format.layer === "attention-problem" ? "confused" : "happy",
          mood: built.liveEvents.scenes[0].events[0].mood,
        },
        durationInFrames: built.totalFrames,
        durationSec: Number((built.totalFrames / FPS).toFixed(2)),
        liveEvents: built.liveEvents,
        postCaption: buildLiveCaption({
          format,
          locale,
          facts,
          offer: eligibility.offer,
          publicLinkUrl: boundOffer.destination,
        }),
        primaryMetric: format.primaryMetric,
      };

      const qa = validateShopFormatItem(item, {
        offerPriceTjsMinor: eligibility.offer.price_tjs_minor,
      });
      item.qa = qa;
      if (!qa.ok) {
        itemErrors.push({ itemId: item.itemId, errors: qa.errors });
      }
      items.push(item);
    }
  }

  const diversity = validatePackDiversity(items);
  const slots = buildAntiSpamSchedule(items, pacing, { startDate });

  return {
    ok: itemErrors.length === 0 && diversity.ok,
    stage:
      itemErrors.length === 0 && diversity.ok
        ? "drafts-require-scene-review"
        : "qa-blocked",
    pack: {
      schemaVersion: 1,
      packId,
      productId: eligibility.product.id,
      productSlug: eligibility.product.slug,
      productRevision: eligibility.product.revision,
      offerId: eligibility.offer.id,
      offerRevision: eligibility.offer.revision,
      livePriceTjsMinor: eligibility.offer.price_tjs_minor,
      locales: targetLocales,
      formatCountPerLocale: selectedFormats.length,
      totalVideos: items.length,
      items,
      scheduleSlots: slots,
    },
    diversity,
    itemErrors,
  };
}
