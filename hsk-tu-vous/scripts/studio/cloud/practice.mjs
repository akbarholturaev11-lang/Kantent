// Situation, action and payoff are authored together. Fetch the Mandarin,
// pronunciation and translation from the verified lesson at writing time.
import { read, check, hash, norm } from "../base.mjs";
const apology = "duibuqi-meiguanxi-cafe-20261207";
const tickets = "ticket-counter-zhang-20261128";
const price = "tai-guile-pianyi-market-20261225";
const order = "xiang-vs-yao-order-20261211";
const farewell = "zaijian-mingtianjian-office-20261204";
const entries = [
  [
    apology,
    "谢谢",
    "book",
    "Друг принёс забытую книгу.",
    "Как поблагодарить друга?",
    "Друг улыбается в ответ.",
  ],
  [
    tickets,
    "一张票",
    "ticket",
    "Кассир достал два билета.",
    "Как попросить только один?",
    "Лишний билет остался в кассе.",
  ],
  [
    "sheide-bag-metro-20261205",
    "我的包",
    "bag",
    "Чью сумку нашли на станции?",
    "Как сказать, что она твоя?",
    "Сумка вернулась к хозяину.",
  ],
  [
    order,
    "我要一杯水",
    "glass",
    "После пробежки хочется пить.",
    "Как заказать стакан воды?",
    "Вот и прохладная вода.",
  ],
  [
    price,
    "太贵了",
    "coins",
    "На покупку не хватает монет.",
    "Как сказать, что дорого?",
    "Продавец задумался.",
  ],
  [
    apology,
    "不客气",
    "book",
    "Панду поблагодарили за книгу.",
    "Что ответить на спасибо?",
    "Друг кивает в ответ.",
  ],
  [
    "shuijiao-sleep-order-20261226",
    "水饺",
    "bowl",
    "Официант уже ждёт заказ.",
    "Как заказать пельмени?",
    "Вот и горячая тарелка.",
  ],
  [
    farewell,
    "明天见",
    "bag",
    "Урок окончен.",
    "Как попрощаться до завтра?",
    "Друзья машут на прощание.",
  ],
  [
    "gei-birthday-book-20261219",
    "一本书",
    "book",
    "Продавец тянется за второй книгой.",
    "Как сказать, что нужна одна?",
    "В руках одна книга.",
  ],
  [
    order,
    "我想喝茶",
    "cup",
    "Друг предлагает кофе.",
    "Как попросить чаю?",
    "На столе появляется чай.",
  ],
  [
    apology,
    "对不起",
    "cup",
    "Панда задел чужую чашку.",
    "Как извиниться перед другом?",
    "Друг кивает и улыбается.",
  ],
  [
    tickets,
    "两张票",
    "ticket",
    "Друзья идут в кино вдвоём.",
    "Что сказать у кассы?",
    "Теперь билет есть у каждого.",
  ],
  [
    price,
    "便宜一点",
    "coins",
    "Панда пересчитывает мелочь.",
    "Как попросить скидку?",
    "Продавец услышал просьбу.",
  ],
  [
    "haishi-vs-huozhe-tea-20261113",
    "咖啡",
    "cup",
    "Панда засыпает за столом.",
    "Как заказать кофе?",
    "Бариста приносит чашку.",
  ],
  [
    apology,
    "没关系",
    "pencil",
    "Друг задел карандаш и извинился.",
    "Как успокоить друга?",
    "Можно продолжать рисовать.",
  ],
  [
    farewell,
    "再见",
    "bag",
    "Друг уже стоит у выхода.",
    "Как попрощаться по-китайски?",
    "Друзья машут друг другу.",
  ],
];
export const topics = entries.length;
export function practice(weekIndex, lane, beat, props, alt, pace) {
  const index = weekIndex - 1;
  const [source, hanzi, kind, setup, question, end] =
    entries[
      (index + { "hsk-ai": 0, shop: 6, professional: 11 }[lane]) % topics
    ];
  const cycle = Math.floor(index / topics);
  const episode = read("content/episodes/" + source + ".json");
  const example = episode.examples.find((x) => norm(x.split(" ")[0]) === hanzi);
  const [left, meaning] = example?.split(" — ") ?? [];
  const pinyin = left?.slice(left.indexOf(" ") + 1).replace(/[.?!]+$/u, "");
  check(
    meaning && pinyin && episode.learningFactSources?.length,
    "unverified lesson example",
  );
  const gloss = meaning.replace(/[.?!]+$/u, "").toLowerCase();
  const evidence = {
    source,
    example,
    revision: hash([episode.learningFactSources, example]),
  };
  const ideas = {
    situation: {
      cause: setup,
      action: question,
      effect: "Панда останавливается и ищет ответ.",
    },
    practice: {
      cause: "Нужна подсказка.",
      action: "Панда проверяет ответ по образцу.",
      effect: "Подсказку можно убрать.",
    },
    recall: {
      cause: "Образца больше не видно.",
      action: "Панда пробует ещё раз.",
      effect: end,
    },
  };
  props.prompt = { kind: "card", text: hanzi };
  props.item = { kind };
  const style = cycle % 3;
  const prompt =
    style === 0
      ? "Попробуй без подсказки."
      : style === 1
        ? "Теперь поменяемся ролями."
        : "А теперь опереди Панду.";
  if (lane === "shop") {
    props.done = { kind: "notebook", lines: [hanzi] };
    beat(
      alt
        ? "Сможешь написать это по памяти?"
        : [
            "Успеешь запомнить знаки?",
            "Проверь последний знак.",
            "Сначала попробуй без ручки.",
          ][style],
      "close:panda",
      "situation",
      "think",
      { prompt: "panda" },
    );
    beat("На карточке — " + gloss + ".", "prop:prompt", "situation", "read");
    beat("Закрой образец.", "wide", "situation", "shut", { prompt: "none" });
    if (!pace) beat("Что было справа?", "close:panda", "situation", "stuck");
    beat("Возьми тетрадь в крупную клетку.", "wide", "practice", "show", {
      product: "table:mid",
    });
    beat("Один знак на клетку.", "prop:product", "practice", "point");
    beat("Открой карточку.", "wide", "practice", "read", {
      product: "none",
      prompt: "panda",
      notebook: "table:mid",
    });
    beat("Сверь порядок знаков.", "prop:prompt", "practice", "think");
    beat("Снова убери подсказку.", "wide", "recall", "write", {
      prompt: "none",
      pencil: "panda",
    });
    beat("Запиши по памяти.", "close:panda", "recall", "write");
    beat("Сравни с образцом.", "wide", "recall", "show", {
      notebook: "none",
      done: "table:mid",
      pencil: "none",
      prompt: "panda",
    });
    beat("Совпало с первого раза?", "pair", "recall", "cheer", {
      prompt: "table:left",
    });
  } else if (lane === "professional") {
    beat(
      alt ? "Знаешь слово, а ответить трудно?" : setup,
      "wide",
      "situation",
      "think enter",
      { item: "table:mid" },
    );
    beat("Задача на память.", "close:panda", "situation", "read wait", {
      prompt: "panda",
    });
    beat("Вспомни выражение.", "prop:prompt", "situation", "point listen");
    beat("По-русски — " + gloss + ".", "wide", "practice", "say listen");
    beat("Убери карточку.", "pair", "practice", "shut wait", {
      prompt: "none",
    });
    beat(
      "Перед глазами только предмет.",
      "prop:item",
      "practice",
      "think wait",
    );
    beat(question, "close:panda", "practice", "stuck listen");
    if (!pace) beat("Дай себе секунду.", "pair", "practice", "wait think");
    beat("Проверь свой ответ.", "wide", "recall", "show yes", {
      prompt: "panda",
    });
    beat("Где пришлось подсмотреть?", "prop:prompt", "recall", "read wait");
    beat("Повтори именно это место.", "wide", "recall", "say yes", {
      prompt: "none",
    });
    beat(prompt, "pair", "recall", "cheer bow");
  } else {
    if (kind === "ticket" && hanzi === "两张票")
      props.second = { kind: "ticket" };
    beat(alt ? question : setup, "wide", "situation", "wait enter", {
      item: "monkey",
    });
    beat(alt ? setup : question, "close:panda", "situation", "stuck listen");
    beat("Подсказка на карточке.", "pair", "practice", "read wait", {
      prompt: "panda",
    });
    beat("По-русски — " + gloss + ".", "prop:prompt", "practice", "point wait");
    beat("А по-китайски?", "wide", "practice", "think listen");
    beat(
      hanzi + "！",
      "close:panda",
      "practice",
      "say yes",
      { prompt: "none" },
      [hanzi + "！", pinyin],
    );
    beat(prompt, "pair", "recall", "think wait");
    if (!pace) beat("Что скажешь?", "close:panda", "recall", "ask listen");
    beat(hanzi + "！", "pair", "recall", "say yes", {}, [hanzi + "！", pinyin]);
    const leaving = source === farewell;
    beat(end, "wide", "recall", leaving ? "call leave" : "take give", {
      item: leaving ? "monkey" : "panda",
      ...(props.second ? { second: "monkey" } : {}),
    });
  }
  return { ideas, evidence };
}
