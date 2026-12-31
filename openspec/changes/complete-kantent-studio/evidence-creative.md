# Ijodiy qism dalillari

[Ijro navbati](tasks.md) · [Ijodiy xarita](creative-scope.md) · [Hikoya yozish qo‘llanmasi](../../../hsk-tu-vous/content/studio/README.md)

## 2026-12-29 · Umumiy multfilm dvigateli

**Nima o‘zgardi.** Oldin har bir voqea uchun alohida kod yozilardi. Endi hikoya `content/studio/<nom>.<til>.json` faylida ma’lumot sifatida yoziladi. Yurish, ushlash, mimika, buyum, kamera va ovoz effektini `scripts/studio/performance.mjs` hisoblaydi.

| Band | Holat | Dalil | Qolgani |
|---|---|---|---|
| 2.2 Mustaqil til | ochiq | `authoring.mjs` alifbo, mustaqillik, xitoycha fakt, yakun va kalendar o‘rnini tekshiradi. Dars bo‘yicha RU, TG, UZ briflari 6-yanvar kuniga bog‘landi. Expert mavzusi band bo‘lgani uchun «keyingi bo‘sh mavzu» deb qaytdi. Yopiq TG Expert ovozi alohida ko‘rinadi. | Shu tilda so‘zlashadigan odam iborani va nutq ohangini ko‘rib chiqishi kerak. |
| 2.3 Sahna tanlash | bajarildi | `storyboard.mjs` sababi, harakati va oqibati yozilmagan, noma’lum harakatli yoki o‘zgarmaydigan sahnani muallifga qaytaradi. `draft.mjs` haqiqiy uch matnda sahnalarning 67–82 foizini o‘zi topdi, qolganini nomma-nom so‘radi. | — |
| 2.4 Namuna jadvali | ochiq | Quyidagi videolar. | Har format uchun namuna, telefon va quloqchinda tinglash, eslash sinovi, TG Expert va TG SHOP ovozi, egasining ko‘rigi. |

**Ishlab chiqarishga ulash.** `visual-system.json#studioStage` yoqilsa, oddiy epizod renderi shu ko‘rinishni ishlatadi. Bu ilk sinovdagi holat edi. 29-dekabrda tasdiqlangan amaldagi sana va formatlar `visual-system.json#studioStage` da. Yoqilgandan keyin hikoyasi yozilmagan video `studio-story-required` bilan to‘xtaydi, eski ko‘rinishda chiqib ketmaydi. Threads uchun chaqiriqsiz variant shu hikoyadan qirqiladi. Band qilingan va chiqqan postlarga ta’sir qilmaydi.

**Ovoz.** Yangi ovoz so‘ralmadi. Saqlangan tasdiqlangan yozuvlar ishlatildi. Effektlar kod bilan yaratilgan, begona audio yo‘q. Tekshiruv effektlarni ayirib, ovozni avvalgi 0,99 chegara bilan solishtiradi. Effekt ovozdan kamida 12 dB past bo‘lishi shart.

## Tekshirilgan sinov videolari

Fayllar maxfiy `review/studio/tayyor-20261229/` papkasida. Hammasi 1080×1920, 30 kadr/s. Provayder xarajati 0 USD. Hech biri nashr qilinmagan va tasdiqlanmagan. SHOP sinovi 18,30 s bo‘lib, format mo‘ljalidan (22–34 s) hali ham qisqa.

| Video | Hikoya | Soniya | Ovoz mosligi | Effekt ovozdan past, dB | Cho‘qqi, dBTP | SHA-256 boshi |
|---|---|---:|---:|---:|---:|---|
| 1-Poyezd-to‘liq-film-UZ | `train.uz` | 37.80 | 0.99999 | — | -1.9 | `122468e0e743` |
| 2-Kafe-UZ | `cafe.uz` | 27.70 | 0.99999 | 19.3 | -1.9 | `c5acb95d574d` |
| 3-Kafe-TG | `cafe.tg` | 35.20 | 0.99998 | 27.6 | -1.8 | `542ede517761` |
| 4-Kafe-RU | `cafe.ru` | 26.07 | 0.99998 | 26.8 | -1.9 | `ebe7d7c3e4c4` |
| 5-Taksi-UZ | `taxi.uz` | 19.23 | 0.99999 | 16.7 | -1.9 | `1075d28b2c44` |
| 6-Taksi-TG | `taxi.tg` | 25.07 | 0.99997 | 22.2 | -2 | `f76b93d887e7` |
| 7-Professional-RU | `speech.ru` | 29.17 | 0.99997 | 29.3 | -1.8 | `c4702e50e9e0` |
| 8-SHOP-RU | `notebook.ru` | 18.30 | 0.99995 | 27.8 | -1.9 | `28df587b79b6` |

**Testlar.** Node va studiya, SHOP, ijrochi, integratsiya, server tasviri va Worker — 1294 ta o‘tdi, 0 xato, 4 tasi Linux yoki tashqi muhit talab qilgani uchun o‘tkazib yuborildi. Birlashtirilgan `40047d8c` da yiqilgan ikki ovoz testi yangi bepul mahalliy tojikcha tanishga moslandi: mahalliy yo‘l pullik zaxiraga o‘tib ketmasligi endi alohida tekshiriladi.

## 2026-12-29 · Silliq kamera va holatlar

Egasi rakurs va holat almashinuvini yumshatishni so‘radi. Kamera endi kesilmaydi, bir nuqtadan ikkinchisiga suriladi. Imo-ishora, mimika, buyum va gap pufakchasi bir-biriga ulanadi. Fayllar maxfiy `review/studio/tayyor-silliq-20261229/` papkasida. Yuqoridagi birinchi to‘plam solishtirish uchun saqlangan. Nashr va tasdiq yo‘q.

| O‘lchov | Oldin | Keyin |
|---|---:|---:|
| Tayyor MP4 dagi keskin kadr almashinuvi (FFmpeg `scdet`, 9), har video | 12–28 | 0 |
| Kamera bir kadrda suradigan eng katta masofa, px | 855 | 31 |

| Video | Hikoya | Soniya | Ovoz mosligi | Effekt ovozdan past, dB | Cho‘qqi, dBTP | SHA-256 boshi |
|---|---|---:|---:|---:|---:|---|
| 1-Poyezd-to‘liq-film-UZ | `train.uz` | 37.80 | 0.99999 | — | -1.9 | `b04e5d8f1bad` |
| 2-Kafe-UZ | `cafe.uz` | 27.70 | 0.99999 | 19.3 | -1.9 | `38a9f5962b79` |
| 3-Kafe-TG | `cafe.tg` | 35.20 | 0.99998 | 27.6 | -1.8 | `7275f6ed2ea2` |
| 4-Kafe-RU | `cafe.ru` | 26.07 | 0.99998 | 26.8 | -1.9 | `d6fec9614fb5` |
| 5-Taksi-UZ | `taxi.uz` | 19.23 | 0.99999 | 16.7 | -1.9 | `7f0f3c89f251` |
| 6-Taksi-TG | `taxi.tg` | 25.07 | 0.99997 | 22.2 | -2 | `389ca7545334` |
| 7-Professional-RU | `speech.ru` | 29.17 | 0.99997 | 29.3 | -1.8 | `29b20ecb6dae` |
| 8-SHOP-RU | `notebook.ru` | 18.30 | 0.99995 | 27.8 | -1.9 | `5e2fb3b53da1` |

`scripts/ai-studio.test.mjs` tezlik va tezlik o‘zgarishini har hikoyada kadrma-kadr cheklaydi. Node, SHOP, ijrochi va integratsiya testlari 1240 ta o‘tdi, 0 xato.

## 2026-12-31 · Kalendar takliflari

2.2a. `npm run --silent content:scenario-buffer -- --json` bilan 22 taklif olindi.
RU, TG va UZ darslarining 11 kanalida asosiy matn saqlandi. Threads uchun
videoga chaqiriq qo‘shilmadi. 11 Expert taklifida sana band yoki o‘tgan,
UZ uchun mahalliy epizod yo‘q. SHOP taklifi eskirgan. Kalendar o‘zgarmadi.

`campaign.test.mjs` tanlangan kirish, til, dalil, sahna, sana, kanal va
yakun bo‘yicha muallif yozuvini tekshiradi. 120 tegishli test o‘tdi.
[Muallif qaydi](../../../hsk-tu-vous/content/studio/README.md#review-the-selected-script-before-calendar-entry)
uchun haqiqiy til egasining ko‘rigi hali kerak. Sinov yozuvi nashr huquqini bermaydi.

## 2026-12-31 · Montaj yo‘llari

2.4a. `npm run --silent content:make -- --coverage` 298 qatorni ko‘rsatdi.
Bu videolar soni emas. O‘chirilgan kanallar va namunasi yo‘q formatlar ham
hisobga kirdi. Manba bo‘yicha ochiq sabab qolmagan 86 qatorda 33 dars,
22 serial, 22 reklama va 9 Expert bor. SHOP taklifi eskirgan. Expert TG
ovoz profili va harakat rejasi yo‘q. Alohida namunalar va qurilmalardagi
tinglash bo‘yicha [ko‘rik qaydi](../../../hsk-tu-vous/content/studio/README.md#inspect-coverage-without-making-videos) hali kerak.

Sahna 4-yanvardan talab qilinadi, yangi ssenariy qoidasi esa 11-yanvardan.
Endi shu oraliqda ham eski manba va yo‘q sahna ovozdan oldin qaytadi.
8-yanvar TG darsiga 17 asosiy va 2 yakuniy kadr rejasi qo‘shildi.
4–10 yanvardagi 15 mahalliy dars va serial matni bo‘yicha sinov o‘tdi.
Hamma to‘liq matn xeshi mos. 150 test o‘tdi. Taxminiy vaqt audio dalili
hisoblanmaydi. Ovoz, video va post yaratilmagan.
