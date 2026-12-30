// Three linked decisions. The answer clips come from the measured recap,
// never from a second TTS request or an estimated Mandarin timestamp.
import { lesson } from "./local-story.mjs";

export function cafePractice(act) {
  const book = { book: "table:left" };
  const tea = { ...book, cup: "table:mid" };
  const meal = { ...tea, glass: "table:right" };
  act(
    "Panda kitobini olib qaytdi",
    "Ofitsiant kechagi suvni taklif qiladi",
    "Mehmon iliq ichimlik tanlaydi",
    [
      ["Ertasi kuni yomg‘ir yog‘di.", "wide", "enter wait", book],
      ["Panda yana o‘sha kafega kirdi.", "pair", "yes bow"],
      ["Uni darrov tanishdi.", "close:monkey", "wait cheer"],
      ["Kecha suv so‘ragan edingiz.", "pair", "listen point"],
      ["Bugun ham suvmi?", "prop:glass", "think show", { glass: "monkey" }],
      ["Panda boshini chayqadi.", "wide", "no shrug"],
      [
        "Qo‘llari muzlab ketgan edi.",
        "close:panda",
        "think wait",
        { glass: "none" },
      ],
      ["Issiq choy ichsa, mazza qilardi.", "pair", "yes think"],
      ["Siz uning o‘rnidasiz.", "wide", "point listen"],
      ["Choy ichgingiz kelganini ayting.", "close:panda", "ask wait"],
    ],
  );
  act(
    "Issiq choy keldi",
    "Panda qo‘llarini isitadi",
    "Kitob orasidan qog‘oz chiqadi",
    [
      [
        "Bu safar choy ayni muddao.",
        "wide",
        "take serve",
        { ...book, cup: "monkey" },
      ],
      [
        "Panda piyolani ikki qo‘li bilan ushladi.",
        "pair",
        "hold give",
        { cup: "panda:both" },
      ],
      ["Qo‘llari isidi.", "close:panda", "yes listen"],
      ["Choydan bir ho‘pladi.", "pair", "drink wait"],
      [
        "Keyin piyolani qo‘yib, kitobini ochdi.",
        "wide",
        "read listen",
        { cup: "table:mid", book: "panda:both" },
      ],
      ["Orasidan bir qog‘oz chiqdi.", "prop:book", "freeze think"],
      ["Bu nima ekan?", "close:panda", "ask wait"],
      [
        "Yana hisobmi?",
        "pair",
        "shrug no",
        { bill: "panda", book: "table:left" },
      ],
      ["Axir choyni hozir olib kelishdi!", "prop:cup", "point shrug"],
      ["Qog‘ozga yaxshilab qarang.", "prop:bill", "show listen"],
    ],
  );
  act(
    "Kecha to‘langan hisob topildi",
    "Ofitsiant eski qog‘ozni ajratadi",
    "Panda suv buyuradi",
    [
      [
        "Bu kechagi hisob ekan!",
        "wide",
        "show laugh",
        { ...tea, bill: "panda" },
      ],
      ["Panda uni kitobiga solib qo‘ygan edi.", "prop:book", "point listen"],
      ["Ofitsiant ham kulib yubordi.", "pair", "laugh laugh"],
      [
        "Yana choy olib kelaymi?",
        "close:monkey",
        "listen ask",
        { bill: "none" },
      ],
      ["Yo‘q, rahmat.", "pair", "no bow"],
      ["Endi Panda chanqadi.", "close:panda", "think wait"],
      ["Unga suv kerak.", "wide", "call listen"],
      ["Faqat bitta stakan.", "pair", "point-up yes"],
      ["Bu safar miqdorini ham ayting.", "close:panda", "ask wait"],
      ["Bir stakan suvni qanday so‘raysiz?", "wide", "point listen"],
    ],
  );
  act(
    "Ofitsiant ikkita ichimlikni ko‘radi",
    "Panda kerakli stakanni ko‘rsatadi",
    "Piyola va stakan farqlanadi",
    [
      [
        "Mana, bir stakan suv.",
        "wide",
        "take serve",
        { ...tea, glass: "monkey" },
      ],
      ["Endi siz ofitsiantsiz.", "pair", "point bow", { glass: "table:right" }],
      ["Panda suv so‘radi.", "close:panda", "ask listen"],
      ["Qaysi birini uzatasiz?", "wide", "wait think"],
      ["Piyolanimi yoki stakanni?", "prop:cup", "point shrug"],
      ["Stakanni, albatta!", "prop:glass", "yes serve", { glass: "monkey" }],
      ["Panda suvni oldi.", "pair", "take give", { glass: "panda" }],
      ["Bir ho‘plam ichdi.", "close:panda", "drink wait"],
      ["Endi stolga qarang.", "wide", "point listen", { glass: "table:right" }],
      ["Ikkita idish bor.", "pair", "yes think"],
      ["Lekin bugun nechta hisob bo‘lishi kerak?", "wide", "ask shrug"],
    ],
  );
  act(
    "Stolda eski hisob turibdi",
    "Panda yangi hisobni so‘ramoqchi",
    "Tomoshabin hisob so‘raydi",
    [
      ["Bugun bitta hisob yetadi.", "wide", "point-up yes", meal],
      [
        "Kechagi pul allaqachon to‘langan.",
        "prop:bill",
        "show listen",
        { bill: "panda" },
      ],
      [
        "Panda eski qog‘ozni olib qo‘ydi.",
        "pair",
        "yes wait",
        { bill: "none" },
      ],
      ["Kitobini yopdi.", "prop:book", "point wait"],
      ["Cho‘ntagidan pul chiqardi.", "pair", "hold think", { coins: "panda" }],
      ["Keyin qo‘lini ko‘tardi.", "wide", "call listen"],
      ["Ofitsiant yana piyolaga qaradi.", "close:monkey", "wait think"],
      ["To‘xtang, yana choy kelmasin!", "pair", "freeze shrug"],
      ["Panda nima deyishi kerak?", "close:panda", "ask wait"],
      ["Hisobni xitoycha so‘rang.", "wide", "point listen"],
    ],
  );
  act(
    "Ofitsiant hisobni uzatdi",
    "Panda ikki qog‘ozni solishtiradi",
    "Kitobini eslab qaytadi",
    [
      [
        "Bu gal ofitsiant hisobni olib keldi.",
        "wide",
        "take give",
        { ...meal, bill: "monkey" },
      ],
      [
        "Panda qog‘ozga qaradi.",
        "prop:bill",
        "think listen",
        { bill: "panda" },
      ],
      ["Bitta choy, bitta suv.", "pair", "yes bow"],
      [
        "Hammasi to‘g‘ri.",
        "wide",
        "yes wait",
        { bill: "table:mid", cup: "none" },
      ],
      ["Pulini berdi.", "pair", "give take", { coins: "monkey" }],
      ["Endi ketsa bo‘ladimi?", "close:panda", "ask think"],
      ["Bir daqiqa!", "wide", "freeze call"],
      ["Stolda nima qoldi?", "prop:book", "think point"],
      ["Ha, yana o‘sha kitob!", "pair", "laugh laugh"],
      [
        "Panda bu safar kitobini ham oldi.",
        "wide",
        "hold bow",
        { book: "panda:both" },
      ],
      ["Endi shu suhbatni rollarga bo‘linib o‘ynang.", "pair", "cheer yes"],
    ],
  );
  return [
    [6, 6, "Choy ichgim kelyapti"],
    [8, 9, "Bir stakan suv"],
    [10, 2, "Hisobni bering"],
  ].map(([after, n, hint]) => {
    const { hanzi, pinyin } = lesson("uz", n);
    return { after, hint, hanzi, pinyin, source: 5 };
  });
}
