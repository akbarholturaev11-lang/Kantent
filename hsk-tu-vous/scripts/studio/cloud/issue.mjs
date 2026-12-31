// Private, price-free multilingual rehearsals. The script and its action beats are
// composed together. Never infer time from a word count.
import { read, hash, check, norm, sha } from "../base.mjs";
import { localStory } from "./local-story.mjs";
import { practice } from "./practice.mjs";
import { checkStory } from "../storyboard.mjs";
import { lanes, weekOf, issueKey, locales } from "./keys.mjs";
export { lanes, weekOf };
// Keep the rejected bilingual take available for diagnostic review.
export const issueId = (lane, week, language = "ru") =>
  hash(issueKey(lane, week, language));
const product = "erichkrause-large-square-notebooks-10";
const image =
  "17939a62f6c4e6fe48b9ebd8f09fd09a12826a372b6c3dc4e4a01519ccfbf369";
export function verifyProduct(data, bytes, now = Date.now()) {
  const sku = data.skus?.find((x) => x.sku_id === "sku_1HHe51ItPKzN0sLpJbBdkg");
  const age = now - Date.parse(data.generated_at);
  check(
    data.product_id === "prd_Z0VM7T8nvJS7GmyEc8qPBg" &&
      data.slug === product &&
      sku?.pack_qty === 10 &&
      /в крупную клетку/i.test(data.title_ru) &&
      age >= -60000 &&
      age < 86400000 &&
      sha(bytes) === image,
    "SHOP reference changed",
  );
  return {
    sku: sku.sku_id,
    product,
    image,
    title: data.title_ru,
    checked: data.generated_at,
    sales: false,
  };
}
export async function reference(asset) {
  const r = await fetch(
    "https://shop.hskai.app/api/v1/catalog/products/" + product,
    { redirect: "error", signal: AbortSignal.timeout(20000) },
  );
  check(r.ok, "SHOP unavailable");
  return verifyProduct(await r.json(), asset);
}
const idea = (cause, action, effect) => ({ cause, action, effect });
export function issue(lane, week, feedback, language = "ru", route) {
  check(Object.hasOwn(locales, language), "unknown review language");
  check(lanes.includes(lane) && weekOf(week) === week, "unknown issue");
  const variant = Math.round(
    (Date.parse(week) - Date.parse("2026-12-28")) / 604800000,
  );
  const decisions = feedback.decisions.filter(
    (d) =>
      route?.accountId &&
      route.platform &&
      d.lane === lane &&
      d.language === language &&
      d.platform === route.platform &&
      d.accountId === route.accountId,
  );
  const adaptation = decisions.length === 1 ? decisions[0].adaptation : null;
  const alt =
    adaptation?.action === "propose-trial" && adaptation.variable === "opening";
  const parts = [],
    shots = [];
  const source = read(
    "content/studio/" +
      { "hsk-ai": "cafe", shop: "notebook", professional: "speech" }[lane] +
      ".ru.json",
  );
  const { location, cast, props } = source;
  let ideas;
  function beat(text, angle, idea, verbs, objects, say, extra = {}) {
    const cue = text.split(/\s+/)[0];
    const occurrence =
      1 +
      parts
        .join(" ")
        .split(/\s+/)
        .filter((x) => norm(x) === norm(cue)).length;
    parts.push(text);
    const does = Object.fromEntries(
      verbs.split(" ").map((v, i) => [cast[i], v]),
    );
    shots.push({
      cue,
      occurrence,
      angle,
      idea,
      does,
      props: objects,
      ...(say ? { voice: cast[0], say } : {}),
      ...extra,
    });
  }
  let evidence;
  if (language !== "ru") {
    ({ ideas, evidence } = localStory({
      lane,
      language,
      variant,
      beat,
      props,
      alt,
      pace:
        adaptation?.action === "propose-trial" &&
        adaptation.variable === "pacing",
    }));
  } else if (variant > 0) {
    ({ ideas, evidence } = practice(
      variant,
      lane,
      beat,
      props,
      alt,
      adaptation?.action === "propose-trial" &&
        adaptation.variable === "pacing",
    ));
  } else if (lane === "hsk-ai") {
    ideas = {
      mistake: idea(
        "Ужин окончен",
        "Панда машет лапой",
        "Официант снова несёт чай",
      ),
      phrase: idea(
        "Панда хочет заплатить",
        "Произносит просьбу",
        "Официант приносит счёт",
      ),
      test: idea(
        "Нужно вспомнить фразу",
        "Панда пробует без подсказки",
        "На столе счёт и монеты",
      ),
    };
    beat(
      alt ? "Опять чай? Где же счёт?" : "Третья чашка? Панда в панике!",
      "close:panda",
      "mistake",
      "freeze wait",
      { cup: "panda", teapot: "monkey" },
    );
    beat("Он хочет расплатиться.", "wide", "mistake", "point enter", {
      cup: "table:left",
    });
    beat("Машет официанту.", "pair", "mistake", "call listen");
    beat("А тот доливает чай!", "close:monkey", "mistake", "no serve");
    beat("Как попросить счёт?", "close:panda", "phrase", "think wait", {
      teapot: "table:right",
    });
    beat("Скажи по-китайски.", "wide", "phrase", "think listen");
    beat("买单！", "close:panda", "phrase", "say listen", {}, [
      "买单！",
      "Mǎidān!",
    ]);
    beat("Официант кивает.", "close:monkey", "phrase", "wait yes", {
      bill: "monkey",
    });
    beat("Вот и счёт!", "prop:bill", "phrase", "take give", {
      bill: "table:mid",
    });
    beat("Теперь твоя очередь.", "close:panda", "test", "point-up away", {
      bill: "none",
    });
    beat("Официант снова берёт чайник.", "wide", "test", "call enter", {
      teapot: "monkey",
    });
    beat("Что скажешь?", "close:panda", "test", "think wait");
    beat("Вспомни два слога.", "pair", "test", "ask listen");
    beat("买单！", "close:panda", "test", "say yes", {}, ["买单！", "Mǎidān!"]);
    beat("Получилось! Можно платить.", "wide", "test", "cheer give", {
      coins: "panda",
      bill: "table:mid",
    });
  } else if (lane === "shop") {
    ideas = source.ideas;
    beat("Куда делась третья черта?", "close:panda", "overflow", "write", {
      pencil: "panda",
      notebook: "table:mid",
    });
    beat("Упёрлась прямо в край!", "paper:overflow", "overflow", "stuck");
    beat("Панда берёт другую тетрадь.", "wide", "tool", "show", {
      notebook: "none",
      pencil: "none",
      product: "panda:both",
    });
    beat("Посмотри на крупную клетку.", "prop:product", "tool", "point", {
      product: "table:mid",
    });
    beat("Сначала найди середину.", "paper:center", "tool", "think", {
      product: "none",
      pencil: "panda",
      notebook: "table:mid",
    });
    beat("Верхняя черта короткая.", "paper:one", "practice", "write");
    beat("Под ней ещё одна.", "paper:two", "practice", "write");
    beat("Теперь самая длинная.", "paper:three", "practice", "write");
    beat("Видишь? Осталось место!", "paper:margin", "payoff", "understand");
    beat("Попробуй в соседней клетке.", "paper:next", "payoff", "write");
    beat("Получится без подсказки?", "wide", "payoff", "cheer", {
      notebook: "none",
      pencil: "none",
      done: "table:mid",
      product: "none",
    });
  } else {
    ideas = {
      problem: idea(
        "Панда знает меню",
        "Начинает заказ и замолкает",
        "Бариста ждёт ответа",
      ),
      practice: idea(
        "Узнать слово проще",
        "Панда закрывает меню",
        "Заказывает напиток по памяти",
      ),
      change: idea(
        "Первая попытка удалась",
        "Панда меняет заказ",
        "Бариста приносит другой напиток",
      ),
    };
    beat(
      alt ? "Мне, пожалуйста… А дальше тишина." : "В меню всё понятно.",
      "wide",
      "problem",
      "read enter",
      { menu: "panda:both" },
    );
    beat(
      "Мне, пожалуйста…",
      "close:panda",
      "problem",
      "ask wait",
      { menu: "table:left" },
      ["Мне, пожалуйста…"],
    );
    beat("И тишина.", "pair", "problem", "stuck wait", { menu: "none" });
    beat("Подсказка исчезла.", "close:panda", "problem", "shrug listen");
    beat("Узнать слово в меню проще,", "prop:menu", "practice", "read wait", {
      menu: "panda:both",
    });
    beat("чем вспомнить его самому.", "close:panda", "practice", "think wait");
    beat("Проверь себя.", "wide", "practice", "show listen");
    beat("Выбери напиток.", "prop:menu", "practice", "point wait");
    beat("Убери меню.", "pair", "practice", "shut listen", { menu: "none" });
    beat("Закажи вслух по памяти.", "close:panda", "practice", "say yes", {}, [
      "Чай, пожалуйста!",
    ]);
    beat("Чай уже на столе.", "wide", "practice", "take serve", {
      cup: "table:left",
    });
    beat("А теперь измени заказ.", "close:panda", "change", "point-up listen");
    beat(
      "Попроси воду вместо чая.",
      "pair",
      "change",
      "ask give",
      { glass: "crane" },
      ["Можно воды?"],
    );
    beat("Где запнулся?", "close:panda", "change", "think yes", {
      glass: "panda",
    });
    beat("С этого слова начни завтра.", "wide", "change", "drink bow");
  }
  const narration = parts.join(" ");
  const story = {
    location,
    cast,
    props,
    shots,
    ideas,
    set: "stage",
    direction: lane,
    id:
      "server-" + lane + "-" + week + (language === "ru" ? "" : "-" + language),
    language,
    scriptHash: hash(narration),
  };
  checkStory(story);
  return {
    week,
    story,
    narration,
    parts,
    adaptation,
    evidence,
    publication: false,
  };
}
