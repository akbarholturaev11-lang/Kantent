import { read, hash, norm, check } from "../base.mjs";
// Only facts and stage assets are shared. Each language owns its situations,
// cues, dialogue, closing challenge and the number of shots.
const shelf = [
  [
    "gei-birthday-book-20261219",
    "给你",
    "book",
    "Do‘stingga kitob uzatyapsan.",
    "Китобро ба дӯстат дароз мекунӣ.",
  ],
  [
    "deng-wait-book-20261220",
    "等一下",
    "book",
    "Kitobing stolda qolib ketdi.",
    "Дӯстат китобашро фаромӯш кард.",
  ],
  [
    "maidan-bill-cafe-20270106",
    "买单",
    "bill",
    "Ovqat tugadi. Hisobni so‘ra.",
    "Пешхизмат аз наздат гузашт. Ҳисобро пурс.",
  ],
  [
    "tai-guile-pianyi-market-20261225",
    "太贵了",
    "coins",
    "Narxini eshitib hayron qolding.",
    "Ба нарх нигоҳ кун. Пулат намерасад.",
  ],
  [
    "shuijiao-sleep-order-20261226",
    "水饺",
    "bowl",
    "Oshxonada chuchvara buyurtma qil.",
    "Пешхизмат омад. Тушбера мехоҳӣ.",
  ],
  [
    "diannao-electric-brain-20270108",
    "电脑",
    "laptop",
    "Stol ustidagi kompyuterni ko‘rsat.",
    "Компютерро рӯйи миз гузоштӣ.",
  ],
  [
    "xiang-vs-yao-order-20261211",
    "我想喝茶",
    "cup",
    "Mehmonda choy ichging keldi.",
    "Меҳмонӣ омадӣ. Як пиёла чой мехоҳӣ.",
  ],
  [
    "diannao-electric-brain-20270108",
    "电话",
    "phone",
    "Telefoningni topdingmi?",
    "Телефони дӯстат занг зад.",
  ],
  [
    "gei-birthday-book-20261219",
    "一本书",
    "book",
    "Senga faqat bitta kitob kerak.",
    "Аз раф як китоб гирифтӣ.",
  ],
  [
    "xiang-vs-yao-order-20261211",
    "我要一杯水",
    "glass",
    "Chanqading. Bir stakan suv so‘ra.",
    "Пас аз роҳ як истакон об мехоҳӣ.",
  ],
  [
    "tai-guile-pianyi-market-20261225",
    "便宜一点",
    "coins",
    "Bozorda sal arzonroq so‘rab ko‘r.",
    "Дар бозор каме арзонтар пурс.",
  ],
  [
    "mai-dongxi-east-west-20261223",
    "买东西",
    "bag",
    "Bozorga xarid qilish uchun kelding.",
    "Барои харид ба бозор даромадӣ.",
  ],
  [
    "na-choice-platform-20261212",
    "哪个",
    "book",
    "Qaysi kitobni uzatishni bilmading.",
    "Дӯстат китоб хост. Кадомашро?",
  ],
  [
    "tingbudong-man-yidian-20270101",
    "请慢一点",
    "phone",
    "Telefonda juda tez gapirishdi.",
    "Ҳамсуҳбатат саросема гап мезанад.",
  ],
  [
    "bu-vs-mei-refusal-20261221",
    "我不吃",
    "bowl",
    "Bu ovqatni yemaysan. Qanday aytasan?",
    "Туро ба хӯрок даъват карданд. Намехӯрӣ.",
  ],
  [
    "diannao-electric-brain-20270108",
    "电影",
    "ticket",
    "Kinoga chipta olding.",
    "Ду чиптаи кино дар даст дорӣ.",
  ],
];
export const localTopics = shelf.length;
export function lesson(language, index) {
  const [id, hanzi, kind, uz, tg] = shelf[index % shelf.length];
  const source = read("content/episodes/" + id + ".json");
  const translated = read(
    "content/locales/" + language + "/episodes/" + id + ".json",
  );
  check(
    translated.localization.sourceHash === hash(source) &&
      source.learningFactSources?.length,
    "stale lesson binding",
  );
  const example = translated.examples.find(
    (line) => norm(line.split(" ")[0]) === hanzi,
  );
  const [name, meaning] = example?.split(" — ") ?? [];
  const pinyin = name?.slice(name.indexOf(" ") + 1).replace(/[!?.]+$/u, "");
  check(meaning && pinyin, "missing local teaching example");
  return {
    hanzi,
    kind,
    pinyin,
    setup: language === "uz" ? uz : tg,
    evidence: {
      id,
      example,
      sourceHash: translated.localization.sourceHash,
      revision: hash([language, example]),
    },
  };
}
const idea = (cause, action, effect) => ({ cause, action, effect });
export function localStory({
  lane,
  language,
  variant,
  beat: b,
  props,
  alt,
  pace,
}) {
  const uz = language === "uz",
    first = variant === 0;
  check(variant >= 0, "choose current production week");
  for (const k of Object.keys(props)) if (lane !== "shop") delete props[k];
  const idx = first
    ? uz
      ? 0
      : 1
    : variant + { shop: 3, professional: 7, "hsk-ai": uz ? 0 : 1 }[lane];
  const { hanzi, kind, pinyin, setup, evidence } = lesson(language, idx);
  const round = Math.floor((variant - 1) / shelf.length) % 3;
  const ask = first
    ? ""
    : (uz
        ? [
            "Yodingda qoldimi?",
            "Endi navbat senda.",
            "Panda aytmasidan oldin ayt.",
          ]
        : [
            "Бе кумак мегӯӣ?",
            "Акнун ҷойҳоро иваз кун.",
            "Аз Панда пештар ҷавоб деҳ.",
          ])[round];
  const ideas = {};
  const finish = () => ({
    ideas,
    evidence: first && lane !== "hsk-ai" ? undefined : evidence,
  });
  if (first && lane === "shop") {
    ideas.problem = uz
      ? idea("Oxirgi chiziq sig‘madi", "Yozuv chetdan boshlandi", "Joy qolmadi")
      : idea("Хат аз катак баромад", "Аз канор сар кард", "Ҷой намонд");
    ideas.tool = uz
      ? idea("Katta katak", "Daftarni ochadi", "O‘rtasini topadi")
      : idea("Катаки калон", "Дафтарро мекушояд", "Миёнаро меёбад");
    ideas.result = uz
      ? idea("Markaz aniq", "Uchta chiziq chizadi", "Ikki chetda joy qoldi")
      : idea("Миёна аниқ", "Се хат мекашад", "Ҳар се хат ҷо шуд");
    if (uz) {
      b(
        alt ? "Uchinchi chiziq qayerga sig‘adi?" : "Bitta katak. Uchta chiziq.",
        "close:panda",
        "problem",
        "write",
        { pencil: "panda", notebook: "table:mid" },
      );
      b("Voy, oxirgisi sig‘madi!", "paper:overflow", "problem", "stuck");
      b("Panda katta katakli daftarni oldi.", "wide", "tool", "show", {
        pencil: "none",
        notebook: "none",
        product: "panda:both",
      });
      b("Katagiga bir qarang.", "prop:product", "tool", "point", {
        product: "table:mid",
      });
      b("Avval o‘rtasini topamiz.", "paper:center", "tool", "think", {
        product: "none",
        notebook: "table:mid",
        pencil: "panda",
      });
      b("Tepadan qisqa chiziq.", "paper:one", "result", "write");
      b("Tagiga yana bitta.", "paper:two", "result", "write");
      b("Eng uzunini pastga chizamiz.", "paper:three", "result", "write");
      if (!pace)
        b("Ikki chetda ham joy qoldi.", "paper:margin", "result", "understand");
      b("Endi yonidagi katak sizniki.", "paper:next", "result", "write");
      b("Qani, o‘zingiz chizib ko‘ring.", "wide", "result", "cheer", {
        notebook: "none",
        done: "table:mid",
        pencil: "none",
      });
    } else {
      b(
        alt ? "Аз куҷо сар кунем?" : "Хат аз катак баромад!",
        "paper:overflow",
        "problem",
        "write",
        { notebook: "table:mid", pencil: "panda" },
      );
      b("Панда аз канор сар кард.", "close:panda", "problem", "think");
      b("Биё, як роҳи дигарро санҷем.", "wide", "tool", "show", {
        notebook: "none",
        pencil: "none",
        product: "panda:both",
      });
      b("Ин дафтар катакҳои калон дорад.", "prop:product", "tool", "point", {
        product: "table:mid",
      });
      b("Миёнаи катакро ёб.", "paper:center", "tool", "think", {
        product: "none",
        notebook: "table:mid",
        pencil: "panda",
      });
      b("Як хат аз боло.", "paper:one", "result", "write");
      b("Дуюмашро кӯтоҳтар каш.", "paper:two", "result", "write");
      b("Хати поён аз ҳама дароз.", "paper:three", "result", "write");
      if (!pace)
        b("Ана, ҳар се хат ҷо шуд!", "paper:margin", "result", "cheer");
      b("Дар катаки дигар худат бисанҷ.", "paper:next", "result", "write");
    }
    return finish();
  }
  if (first && lane === "professional") {
    props.cup = { kind: "cup" };
    props.glass = { kind: "glass" };
    if (uz) {
      ideas.test = idea(
        "Choy stolga keldi",
        "Buyurtmani tekshirish",
        "Xato topildi",
      );
      ideas.reply = idea(
        "Suv kerak edi",
        "Jumlani tuzatish",
        "Ofitsiant suv olib keldi",
      );
      b(
        alt
          ? "Buyurtmangizni adashtirishdimi?"
          : "Suv so‘ragandingiz. Choy keldi.",
        "wide",
        "test",
        "freeze serve",
        { cup: "crane" },
      );
      b("Indamay ichasizmi?", "close:panda", "test", "think wait", {
        cup: "table:left",
      });
      b(
        "Shu vaziyatda gapirishni mashq qiling.",
        "pair",
        "test",
        "point listen",
      );
      b("Avval xatoni ayting.", "close:panda", "reply", "no wait");
      b("Men choy so‘ramadim.", "pair", "reply", "say listen", {}, [
        "Men choy so‘ramadim.",
      ]);
      b("Keyin nima kerakligini ayting.", "wide", "reply", "point yes", {
        cup: "crane",
      });
      b("Menga suv bering.", "close:panda", "reply", "say listen", {}, [
        "Menga suv bering.",
      ]);
      if (!pace)
        b("Mana, suv ham keldi.", "wide", "reply", "take give", {
          cup: "none",
          glass: "crane",
        });
      b("Endi rollarni almashtiring.", "pair", "reply", "show think", {
        cup: "none",
        glass: "panda",
      });
      b("Sizga suv keldi. Choy kerak.", "close:panda", "reply", "ask wait");
      b("Nima deysiz?", "wide", "reply", "think listen");
    } else {
      ideas.test = idea(
        "Пешхизмат мунтазир аст",
        "Панда менюро мехонад",
        "Бо меню осон аст",
      );
      ideas.reply = idea(
        "Меню пӯшида шуд",
        "Аз хотир фармоиш медиҳад",
        "Чойро мегирад",
      );
      props.menu = { kind: "menu", lines: ["чой", "об", "шӯрбо", "биринҷ"] };
      b(
        alt ? "Аз хотир фармоиш дода метавонӣ?" : "Менюро хондӣ. Ҳамааш шинос.",
        "wide",
        "test",
        "read enter",
        { menu: "panda:both" },
      );
      b("Пешхизмат наздик шуд.", "pair", "test", "freeze wait");
      b("Чаро хомӯш мондӣ?", "close:panda", "test", "stuck listen");
      b("Як нӯшокиро интихоб кун.", "prop:menu", "test", "point wait");
      b("Менюро пӯш.", "wide", "reply", "shut listen", { menu: "none" });
      if (!pace) b("Ба пешхизмат нигоҳ кун.", "pair", "reply", "think wait");
      b("Як пиёла чой, лутфан.", "close:panda", "reply", "say yes", {}, [
        "Як пиёла чой, лутфан.",
      ]);
      b("Чой омад.", "wide", "reply", "take serve", { cup: "table:left" });
      b("Ҳоло ба ҷои чой об пурс.", "pair", "reply", "ask listen", {
        glass: "crane",
      });
      b("Ин дафъа бе меню.", "wide", "reply", "drink bow", { glass: "panda" });
    }
    return finish();
  }
  props.item = {
    kind,
    ...(kind === "bill" ? { text: uz ? "HISOB" : "ҲИСОБ" } : {}),
  };
  props.prompt = { kind: "card", text: hanzi };
  if (lane === "hsk-ai") {
    const hook = uz ? "Xitoycha nima deysan?" : "Ба чинӣ чӣ мегӯӣ?";
    const close = uz ? "Yana bir marta, kartasiz." : "Акнун худат такрор кун.";
    ideas.meet = idea(setup, hook, close);
    ideas.recall = idea(
      hook,
      close,
      uz ? "Javob esga tushdi" : "Ҷавобро ба ёд овард",
    );
    if (uz) {
      b(alt ? hook : setup, "wide", "meet", "show enter", { item: "panda" });
      b(
        first ? "Kitobni uzatding. Gap esa kelmayapti." : alt ? setup : hook,
        "close:panda",
        "meet",
        "stuck wait",
      );
      b(
        first ? "Mana, ol. Buni xitoycha qanday aytasan?" : "Javobni tekshir.",
        "pair",
        "meet",
        "ask listen",
      );
      b(hanzi + "！", "close:panda", "recall", "say yes", {}, [
        hanzi + "！",
        pinyin,
      ]);
      b(
        first ? "Do‘sting kitobni oldi." : "Mana, eslading!",
        "wide",
        "recall",
        "give take",
        { item: "monkey" },
      );
      b(
        first ? "Endi kitobni senga qaytaradi." : ask,
        "pair",
        "recall",
        "take give",
        { item: "panda" },
      );
      if (!pace)
        b(
          first ? "Sen ham kitobni uzat." : "Ovoz chiqarib ayt.",
          "close:panda",
          "recall",
          "show wait",
        );
      b(hanzi + "！", "pair", "recall", "say listen", {}, [
        hanzi + "！",
        pinyin,
      ]);
      b(
        first ? "Ana endi gap ham o‘z vaqtida chiqdi!" : close,
        "wide",
        "recall",
        "give yes",
        { item: "monkey" },
      );
    } else {
      b(alt ? hook : setup, "wide", "meet", "point wait", {
        item: "table:mid",
      });
      b(
        first ? "Ӯ аллакай рафта истодааст!" : alt ? setup : hook,
        "pair",
        "meet",
        "call leave",
      );
      b(
        first ? "Чӣ гӯӣ, ки як лаҳза истад?" : "Ҷавобро бисанҷ.",
        "close:panda",
        "meet",
        "think enter",
      );
      b(hanzi + "！", "pair", "recall", "say freeze", {}, [
        hanzi + "！",
        pinyin,
      ]);
      b(
        first ? "Дӯстат истод." : "Офарин, ба ёдат омад!",
        "wide",
        "recall",
        "yes listen",
      );
      if (!pace)
        b(first ? "Китобро ба ӯ деҳ." : ask, "pair", "recall", "give take", {
          item: "monkey",
        });
      b(
        first ? "Агар боз равад, чӣ мегӯӣ?" : close,
        "close:panda",
        "recall",
        "call wait",
      );
      b(hanzi + "！", "pair", "recall", "say freeze", {}, [
        hanzi + "！",
        pinyin,
      ]);
      b(
        first
          ? "Ҳамин тавр ӯро нигоҳ доштӣ."
          : "Акнун ин ибораро худат истифода бар.",
        "wide",
        "recall",
        "cheer bow",
      );
    }
  } else if (lane === "professional") {
    ideas.prompt = idea(setup, ask, uz ? "Iborani tanidi" : "Ибораро шинохт");
    ideas.memory = idea(
      ask,
      setup,
      uz ? "Mustaqil javob berdi" : "Бе кумак ҷавоб дод",
    );
    b(alt ? ask : setup, "wide", "prompt", "show wait", { item: "table:mid" });
    b(
      uz ? "Bitta iborani tanlang." : "Ба ин ибора нигоҳ кун.",
      "prop:prompt",
      "prompt",
      "read listen",
      { prompt: "panda" },
    );
    b(
      uz ? "Kartani yoping." : "Кортро пинҳон кун.",
      "pair",
      "memory",
      "shut wait",
      { prompt: "none" },
    );
    b(alt ? setup : ask, "close:panda", "memory", "think wait");
    if (!pace)
      b(
        uz
          ? "Javobni ovoz chiqarib ayting."
          : "Аввал ҷавобро бо овози баланд бигӯ.",
        "wide",
        "memory",
        "say listen",
      );
    b(
      uz ? "Endi solishtiring." : "Баъд бо намуна муқоиса кун.",
      "prop:prompt",
      "memory",
      "read yes",
      { prompt: "panda" },
    );
    b(
      uz ? "Qayerda to‘xtadingiz?" : "Кадом ҷояш душвор буд?",
      "close:panda",
      "memory",
      "think listen",
    );
    b(
      uz ? "O‘sha joydan yana boshlang." : "Боз аз ҳамон ҷо сар кун.",
      "wide",
      "memory",
      "say bow",
      { prompt: "none" },
    );
  } else {
    props.done.lines = [hanzi];
    ideas.prompt = idea(
      setup,
      ask,
      uz ? "Namuna yopildi" : "Намуна пӯшида шуд",
    );
    ideas.memory = idea(
      ask,
      setup,
      uz ? "Tartib tekshirildi" : "Тартибро санҷид",
    );
    b(alt ? ask : setup, "wide", "prompt", "read", { prompt: "panda" });
    b(
      uz ? "Oxirgi belgini eslab qoling." : "Аломати охиринро дар хотир гир.",
      "prop:prompt",
      "prompt",
      "point",
    );
    b(
      uz ? "Kartani chetga qo‘ying." : "Кортро канор гузор.",
      "close:panda",
      "prompt",
      "shut",
      { prompt: "none" },
    );
    b(
      uz ? "Katta katakli daftarni oling." : "Дафтари катаккалонро гир.",
      "wide",
      "memory",
      "show",
      { product: "panda:both" },
    );
    if (!pace)
      b(
        uz ? "Har bir belgi uchun bitta katak." : "Ҳар аломат ба як катак.",
        "prop:product",
        "memory",
        "point",
        { product: "table:mid" },
      );
    b(alt ? setup : ask, "close:panda", "memory", "think", {
      product: "none",
      notebook: "table:mid",
      pencil: "panda",
    });
    b(
      uz ? "Yoddan yozib ko‘ring." : "Аз хотир навис.",
      "wide",
      "memory",
      "write",
    );
    b(
      uz ? "Qaysi belgini unutdingiz?" : "Кадом аломатро фаромӯш кардӣ?",
      "prop:done",
      "memory",
      "show",
      { notebook: "none", pencil: "none", done: "table:mid" },
    );
    b(
      uz ? "Namunaga qarab tekshiring." : "Бо намуна муқоиса кун.",
      "wide",
      "memory",
      "cheer",
      { prompt: "panda" },
    );
  }
  return finish();
}
