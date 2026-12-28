# Sinov dalillari va chegaralar

[Ijro navbati](tasks.md). Akkaunt, xizmat holati, xususiy mahsulot tahlili va provayder javoblari mahalliy tekshiruvda qoladi.

## E1 · Tekshirilgan manbalar

Kantent asosi `8de9e408`. Ikkala mahsulotning asosiy tarmoqlari, ochiq o‘zgarishlari va kodlari alohida tekshirildi. Mahalliy saqlangan material va dastur kodi bir xil nusxada bo‘lishi shart emas. Dalil asl fayl xeshi bilan tekshiriladi.

## E2 · Reja va yetkazish

Kalendar haftasi Asia/Shanghai bo‘yicha hisoblanadi. Joriy muddat va avvalgi noma’lum holatlar ajratiladi. `ai-control.mjs readback` faqat mahalliy, yangilangan ma’lumotlarni o‘qiydi. Provayder yozuvini o‘zgartirmaydi. Professional RU uchun mustaqil jadval tekshirildi.

## E3 · Sifat va qayta foydalanish

35 paketda 451 hodisa va 2 394 so‘z tekshirildi. 15 ta eski vaqt faylida faqat personajlar ro‘yxati farq qiladi. Yangi nashrga avtomatik ruxsat berilmaydi. Asl ovoz va MP4 qayta hisoblangan xeshlari saqlangan qiymatlarga mos. Ovoz sifati va ma’no ko‘rigi alohida.

## E4 · Ijtimoiy tarmoqlar

Post va kuzatuv davri kesimida bir xil hisoblanadigan qiymatlar olinadi. Noma’lum natijalar va to‘liq kuzatilmagan davrlar g‘olibni aniqlamaydi.

## E5 · Ikki biznes yo‘li

SHOP hisobida agentlik haqi va asosiy pul ajratiladi. HSK AI uchun saytga o‘tish, birinchi dars va xarid turli dalillar bilan tasdiqlanadi. Ikkalasi faqat shaxssiz jamlanma chiqarishi mumkin.

## E6 · Ikki namuna

1. Namunaning 1920 × 1080 kadrlari va subtitrlari ko‘rildi. RISE misolidan AI uchun so‘zga bog‘langan obyekt, sahna va versiya farqini aniqlash olinadi. Audio to‘liq mustaqil ko‘chirilmadi. Reklamadagi natijalar prognozga kiritilmaydi.
2. [Explainer Video](https://github.com/doorlessai/explainer-video/tree/e01d8419b920ccc7f8f8406b6bb21a48ff40942d) 4.0.0. README 133 shablonni ta’riflaydi. [Harakat matematikasi](https://github.com/doorlessai/explainer-video/blob/e01d8419b920ccc7f8f8406b6bb21a48ff40942d/core/runtime/motion.js), [sahna](https://github.com/doorlessai/explainer-video/blob/e01d8419b920ccc7f8f8406b6bb21a48ff40942d/core/runtime/stage.js), [matn tekshiruvi](https://github.com/doorlessai/explainer-video/blob/e01d8419b920ccc7f8f8406b6bb21a48ff40942d/core/render/readcheck.mjs) foydali. Tekshiruv odatda 8 nuqtani tanlaydi va ro‘yxatga olingan sohalarga tayanadi. Kantentning o‘z xavfsiz maydonlari va so‘z kadrlari saqlanadi. [Ovoz kodi](https://github.com/doorlessai/explainer-video/blob/e01d8419b920ccc7f8f8406b6bb21a48ff40942d/core/audio/tts_align.py) boshqa ovoz yoki hisoblangan sukutga o‘tishi mumkin. Bu yo‘l ishlatilmaydi. [MIT litsenziyasi](https://github.com/doorlessai/explainer-video/blob/e01d8419b920ccc7f8f8406b6bb21a48ff40942d/LICENSE) va har bir tashqi material huquqi alohida tekshiriladi. Skill o‘rnatilmadi, tayyor videoga qo‘llanmadi. Mahalliy kod bilan chizishning o‘zi pullik video modelini talab qilmaydi. Agent tokenlari, ovoz va hisoblash xarajati alohida o‘lchanadi.

## E7 · Sinov natijalari

| Muhit | Natija | Qayta tekshirish |
|---|---|---|
| Kantent · Node 22.24.0, toza muhit | `npm run lint`, `npm run check:consistency`, `npm run content:experiments -- --check` o‘tdi. `content:buffer` 7/7 | `node --test --test-concurrency=4 scripts/*.test.mjs` jami 987, 984 o‘tdi, 3 xato, o‘tkazib yuborilgan 0. Tekshirilgan asosiy commitda GitHub CI ham qizil |
| SHOP · alohida nusxa | 5 faylda 19/19 | `backend/test/` ichida analytics-events, marketing-materials, marketing-publish, marketing/evidence-led-iteration va mcp-catalog-draft |
| HSK AI · loyiha Python muhiti | 96/96. Vaqtinchalik PostgreSQL 15 bilan avval o‘tkazilmagan 6 ta ham bajarildi | `tests/test_{public_site,public_site_analytics,admin_pwa_shop_recommendation_policy,admin_pwa_shop_p7_bridge,funnel_wiring}.py`. Yetishmagan segno 1.6.6 vaqtinchalik papkadan olindi |
| Mahalliy tahlil | Asl fayllardan 451 hodisa va 2 394 so‘z vaqti ajratildi | Mazmunni avtomatik tekshirishning to‘liq natijasi hali isbotlanmagan |

Uchta xatoning farqi quyida. Ularning hech biri ruxsat yoki tarixiy materialni o‘zgartirib yopilmaydi.

- `scripts/content-schedule.test.mjs:74` 22-noyabrdagi serial tayyor bo‘lishini kutadi. `structure-action-2` sarlavhasidagi “слева” so‘zi ovoz matnida takrorlangan va yangi tekshiruv buni rad etadi.
- `scripts/expert-drafts.test.mjs:3` dastlabki o‘nta materialni tekshirishni aytadi, ammo yangi Expert yozuvlarini ham aylanib chiqadi. Yangi RU yozuvining TG nusxasi yo‘q, TJ Expert pauzada.
- `scripts/codex-soundkit-test.test.mjs:195` yangi `expert-100day-001` RU manbasi rad etilishini kutadi. Hozir undan topshiriq hosil bo‘ladi. Dastlabki kadr sukuti haqidagi oldingi tekshiruvlar o‘tgan.
