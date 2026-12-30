// A single narrative in six short acts. Each chapter starts with an explicit
// stage reset and can be recorded, measured and rendered independently.
import { cafePractice } from "./cafe-practice.mjs";
import { check, hash, norm } from "../base.mjs";
import { checkStory } from "../storyboard.mjs";
import { lesson } from "./local-story.mjs";
import { weekOf } from "./keys.mjs";

export const longId = (week, extended = true) =>
  hash([extended ? "private-cafe-uz-v2" : "private-cafe-uz-v1", week]);
export function longLesson(week, extended = true) {
  check(weekOf(week) === week, "Monday required");
  const chapters = [];
  const evidence = [];
  const id = "cafe-uz-" + week;
  const props = {
    cup: { kind: "cup" },
    glass: { kind: "glass" },
    bill: { kind: "bill", text: "HISOB" },
    coins: { kind: "coins" },
    menu: { kind: "menu" },
    book: { kind: "book" },
  };
  const table = { book: "table:left", menu: "table:mid" };
  const service = {
    book: "table:left",
    cup: "table:right",
    glass: "table:mid",
  };
  function act(cause, action, effect, lines) {
    const parts = [],
      shots = [];
    for (const [line, angle, verbs, objects] of lines) {
      const example = typeof line === "number" ? lesson("uz", line) : null;
      if (example) evidence.push(example.evidence);
      const text = example ? example.hanzi + "！" : line;
      const cue = text.split(" ")[0];
      const occurrence =
        1 +
        parts
          .join(" ")
          .split(" ")
          .filter((t) => norm(t) === norm(cue)).length;
      const [panda, monkey] = verbs.split(" ");
      shots.push({
        cue,
        occurrence,
        idea: "scene",
        angle,
        does: { panda, monkey },
        props: objects,
        ...(example
          ? { voice: "panda", say: [example.hanzi, example.pinyin] }
          : {}),
      });
      parts.push(text);
    }
    const narration = parts.join(" ");
    const story = {
      id: id + "-" + chapters.length,
      language: "uz",
      direction: "hsk-ai",
      set: "stage",
      location: "cafe",
      cast: ["panda", "monkey"],
      props,
      ideas: { scene: { cause, action, effect } },
      shots,
      scriptHash: hash(narration),
    };
    checkStory(story);
    chapters.push({ week, narration, story, parts, publication: false });
  }
  act(
    "Panda shoshyapti",
    "Ofitsiant qayta choy olib keladi",
    "Panda so‘z kerakligini tushunadi",
    [
      [
        "Panda hisobni so‘radi.",
        "wide",
        "call listen",
        { book: "table:left", cup: "table:mid" },
      ],
      ["Yana choy keldi!", "pair", "freeze serve", { cup: "monkey" }],
      [
        "Axir u choyini ichib bo‘lgan edi.",
        "close:panda",
        "shrug give",
        { cup: "table:mid" },
      ],
      ["Qo‘lini yana bir marta ko‘tardi.", "wide", "call wait"],
      ["Ofitsiant piyolaga qaradi.", "close:monkey", "wait think"],
      [
        "Panda esa cho‘ntagidagi pulga.",
        "prop:coins",
        "hold listen",
        { coins: "panda" },
      ],
      ["Ikkalasi bir narsani o‘ylayaptimi?", "pair", "no shrug"],
      ["Keling, boshidan ko‘ramiz.", "close:panda", "think wait"],
      [
        "Hammasi mana shu kitobdan boshlandi.",
        "prop:book",
        "read rest",
        { book: "panda:both", coins: "none" },
      ],
    ],
  );
  act("Kitobda choy rasmi bor", "Panda istagini aytadi", "Choy stolga keladi", [
    ["Panda kafega birinchi bo‘lib kirdi.", "wide", "enter wait", table],
    ["Kitobini stolga qo‘ydi.", "prop:book", "point listen"],
    ["Menyuni ochdi.", "pair", "read wait", { menu: "panda:both" }],
    ["Bir piyola issiq choy ichgisi keldi.", "close:panda", "think listen"],
    ["Buni xitoycha qanday aytadi?", "pair", "ask wait"],
    [6, "close:panda", "say listen"],
    ["Choy ichgim kelyapti.", "pair", "yes bow"],
    [
      "Ofitsiant darrov tushundi.",
      "close:monkey",
      "wait yes",
      { menu: "none" },
    ],
    ["Mana, issiq choy ham keldi.", "wide", "take serve", { cup: "monkey" }],
    ["Panda piyolani oldi.", "pair", "hold give", { cup: "panda" }],
    ["Lekin bir narsani unutdi.", "close:panda", "freeze think"],
  ]);
  act("Choy juda issiq", "Panda suv so‘raydi", "Suv ham keldi", [
    [
      "Choy juda issiq ekan!",
      "wide",
      "drink wait",
      { cup: "panda", book: "table:left" },
    ],
    [
      "Panda piyolani sekin joyiga qo‘ydi.",
      "pair",
      "no listen",
      { cup: "table:right" },
    ],
    ["Endi unga suv kerak.", "close:panda", "think wait"],
    ["Bir stakan suv so‘rab ko‘ring.", "wide", "ask listen"],
    ["Avval siz ayting.", "close:panda", "wait rest"],
    [9, "pair", "say listen"],
    ["Menga bir stakan suv.", "close:panda", "yes bow"],
    ["Bu safar nima keladi?", "wide", "ask serve", { glass: "monkey" }],
    ["To‘g‘ri, suv!", "prop:glass", "reach give", { glass: "table:mid" }],
    ["Stolda endi ikkita ichimlik bor.", "wide", "point yes"],
    ["Qaysi biri sovuq?", "pair", "think shrug"],
  ]);
  act(
    "Panda imo bilan hisob so‘radi",
    "Ofitsiant choyni taklif qildi",
    "Panda aniq so‘z tanlaydi",
    [
      [
        "Suvni ichib bo‘ldi.",
        "wide",
        "drink wait",
        { ...service, glass: "panda" },
      ],
      ["Choy ham sovidi.", "prop:cup", "point listen", { glass: "table:mid" }],
      ["Panda soatga qaradi.", "close:panda", "think wait"],
      ["Voy, darsga kech qoladi!", "pair", "freeze shrug"],
      ["Shoshib qo‘lini ko‘tardi.", "wide", "call listen"],
      ["Ofitsiant yana piyolani uzatdi.", "pair", "no give", { cup: "monkey" }],
      ["Mana boshidagi tushunmovchilik!", "close:monkey", "shrug think"],
      [
        "Panda choy so‘ramoqchi emas.",
        "wide",
        "no wait",
        { cup: "table:right" },
      ],
      [
        "U pulini to‘lamoqchi.",
        "prop:coins",
        "show listen",
        { coins: "panda" },
      ],
      ["Buning uchun bitta so‘z yetadi.", "close:panda", "point-up wait"],
      ["Siz uni bilasizmi?", "pair", "ask listen"],
    ],
  );
  act(
    "To‘lash vaqti keldi",
    "Panda hisobni so‘raydi",
    "Ofitsiant hisob olib keladi",
    [
      ["Panda ofitsiantga qarab aytdi.", "wide", "call listen", service],
      [2, "close:panda", "say listen"],
      ["Hisobni bering.", "pair", "yes bow"],
      [
        "Bu safar ofitsiant nima olib keldi?",
        "wide",
        "wait show",
        { bill: "monkey" },
      ],
      ["Yana choymi?", "prop:cup", "no laugh"],
      [
        "Yo‘q, mana hisob!",
        "prop:bill",
        "point give",
        { bill: "table:mid", glass: "none" },
      ],
      [
        "Panda pulini sanadi.",
        "close:panda",
        "think listen",
        { coins: "panda" },
      ],
      ["Keyin ofitsiantga uzatdi.", "pair", "give take", { coins: "monkey" }],
      ["Xo‘sh, siz ham eslab qoldingizmi?", "wide", "ask yes"],
      ["Hozir joy almashamiz.", "close:panda", "cheer wait"],
      ["Endi mijoz siz bo‘lasiz.", "pair", "point bow"],
    ],
  );
  act(
    "Mijoz mustaqil gapiradi",
    "Uch vaziyatga javob beradi",
    "Panda kitobni olib ketadi",
    [
      [
        "Tasavvur qiling, kafega kirdingiz.",
        "wide",
        "read wait",
        { ...table, menu: "panda:both" },
      ],
      ["Choy ichgingiz kelyapti.", "close:panda", "think listen"],
      ["Nima deysiz?", "pair", "ask wait"],
      [6, "close:panda", "say listen"],
      [
        "Endi bir stakan suv so‘rang.",
        "wide",
        "point serve",
        { cup: "table:right", menu: "none" },
      ],
      [9, "pair", "say listen"],
      ["Ichimliklar tugadi.", "prop:glass", "yes wait", { glass: "table:mid" }],
      ["Hisobni qanday so‘raysiz?", "wide", "call listen"],
      [2, "close:panda", "say bow"],
      [
        "Zo‘r, hisob ham keldi!",
        "prop:bill",
        "yes give",
        { bill: "table:mid", glass: "none" },
      ],
      ["To‘xtang, kitobingiz qolib ketmasin!", "pair", "freeze point"],
      ["Panda kitobini oldi.", "wide", "take laugh", { book: "panda:both" }],
      ["Endi shu suhbatni do‘stingiz bilan takrorlang.", "pair", "cheer bow"],
    ],
  );
  const practice = extended ? cafePractice(act) : [];
  const narration = chapters
    .flatMap((c, i) => {
      const answer = practice.find((a) => a.after === i);
      return answer ? [c.narration, answer.hanzi + "！"] : [c.narration];
    })
    .join(" ");
  return {
    week,
    chapters,
    ...(extended && { practice }),
    narration,
    publication: false,
    evidence,
    story: {
      id: extended ? id + "-practice" : id,
      direction: "hsk-ai",
      language: "uz",
      scriptHash: hash(narration),
      chapters: chapters.map((c) => hash(c.story)),
    },
  };
}
