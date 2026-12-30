# 2026-12-29 · Yopiq server renderi va erkin buyurtma

## Uzun dars

[GitHub Linux sinovi](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52748830162) `d89a31d6` da 12 ta yozuvdan 131 kadr rejasini yig‘di. R2 dan qayta o‘qilgan yopiq video 1080×1920, 30 fps, 6043 kadr, 201,43 soniya. Uch mashqda javobdan oldin to‘rt soniya beriladi. Yakuniy yig‘ish 99 soniya oldi. Bu birinchi ovozdan boshlab o‘tgan umumiy vaqt emas. Qayta ishga tushirishda saqlangan ovozlar ishlatildi.

Uzluksiz mahalliy sinovda 179,847 soniyalik o‘zbekcha va xitoycha yozuvdagi 456 so‘z tekshirildi. Tanaffus oldidan takroriy so‘zni tashlab ketgan tanish natijasi noto‘g‘ri kesishga sabab bo‘lgan. Hozir mos kelmaydigan chegara tashlab ketiladi. Uchta alohida bo‘limda ovozning bir qismini o‘chirib tekshirganda uchalasi ham to‘xtatildi. [Qayta sinash tartibi](../../../hsk-tu-vous/content/studio/README.md#private-long-lesson). Ushbu sinov haftalik jadvalni o‘zgartirmaydi.

## Haftalik ishlab chiqarish

Har bir biznesda RU, TG va UZ alohida tayyorlanadi. `tg` tojikcha, `uz` lotin yozuvidagi o‘zbekcha. GitHub topshirig‘ini bitta tilga cheklash uchun `-f language=tg` yoki `-f language=uz` ishlating. `studio.renders` ga ayni tilni bering. Til ko‘rsatilmasa MCP avvalgi RU javobini saqlaydi. GitHub esa barcha tillarni tekshiradi.

[Olti yangi yozuv](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52659639136) birinchi urinishda saqlandi. Whisper ayrim so‘zlarni noto‘g‘ri tanidi. Tinglab tekshirilgan ovoz va matn juftliklarining xeshlari saqlandi. [Ikkinchi ish](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52660784433) avvalgi ovozlarni o‘qib, vaqtni haqiqiy audiodan qayta o‘lchadi. Oltita yangi video yaratildi. Qolgan uchta RU natijasining xeshi tasdiqlandi. Yangi yozuvda matn mos kelmasa, ovozni almashtirmasdan tekshiring. Puck tanlovi TG professional yopiq sinovi uchun berilgan. UZ SHOP sinovi yangi savdo akkauntini yoqmaydi.

### Whisper sinovi

`gh workflow run studio-factory.yml --ref main -f week=2026-12-28 -f language=tg -f verify_speech=true` saqlangan ovoz va ssenariyni qayta o‘qiydi. O‘zbekcha uchun `language=uz`. Ovoz buyurtmasi, eski vaqtlar, tinglab tasdiqlangan juftliklar va yozish ishlatilmaydi. Birinchi tanish va kontekst yordamidagi tanish ayni audio bilan ishlaydi. Ikkinchi matn so‘zma-so‘z mos bo‘lishi kerak. Har bir so‘zning akustik tayanchi va ovoz quvvati tekshiriladi.

Mahalliy nazoratda 226 so‘zli olti yozuv tanildi. Ularning nusxalaridan bittadan «Uchta», «Menga», «给你», «ҷо», «Чой», «истод» kesilganda oltitasi ham to‘xtadi. [UZ ijrochisi](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52700261222) uchta yozuvni tekshirdi. [TG ijrochisi](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52700253872) ikki yozuvni tasdiqladi, HSK AI da birinchi tanish bilan yetarli moslik topilmadi. Shu sababli TG uchun birinchi o‘tishda mavjud kirill imlo qoidalari ham hisobga olinadi. Bu qoida yakuniy matn yoki vaqtni almashtirmaydi.

### Dastlabki ruscha sinov

2026-12-30 kuni GitHub-hosted Linux ijrochilari qo‘lda berilgan haftalik buyruqdan boshlab har bir ssenariy, ovoz, belgilangan so‘zlar va MP4 ni o‘zi yaratdi. Mahalliy MP4 yoki audio yuklanmadi. Natija R2 da yopiq. Worker 20 dagi `studio.renders` amali uchta haftalik natijani va avvalgi 10 paketni qaytardi. MP4 baytlari qayddagi SHA-256 bilan mos, har biri to‘liq dekodlandi. Video 1080 × 1920, 30 fps, AAC. Jadvalning o‘zi va Mac jismonan o‘chirilgan sinov 3.5 da ochiq.

| Yo‘nalish | Kadr | Sahna | Davomiylik | Render | SHA-256 boshi |
|---|---:|---:|---:|---:|---|
| [HSK AI](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52645943728) | 587 | 15 | 19.57 s | 256 s | dca30a1f |
| [SHOP](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52646243529) | 460 | 11 | 15.33 s | 105 s | c1726946 |
| [PROFESSIONAL FORMAT](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52646251926) | 538 | 15 | 17.93 s | 163 s | 47c86832 |

[Birinchi urinishda](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52645075146) HSK AI ovozida xitoycha jumla to‘liq chiqmadi. Yozuv saqlandi. Yangi matnda 买单 ikki marta eshitildi. SHOP va professional kadrlar tuzatilganda mavjud ovoz saqlandi. TTS qo‘shimcha narxi 0 USD. Umumiy infratuzilma hisobi bu o‘lchovga kirmaydi. Daftar sotuv taklifi yopiq, narx va sotuv chaqirig‘i yo‘q.

`studio-factory.yml` dushanba, chorshanba va juma 06:17 UTC da bitta haftani tekshiradi. Uch yo‘nalish mustaqil. `gh workflow run studio-factory.yml --ref main -f week=2026-12-28` tayyor fayllar xeshini tekshiradi. Bitta yo‘nalish uchun `-f lane=shop` qo‘shing. Ovoz so‘rovi natijasi noma’lum bo‘lsa qaytarmang. Avval saqlangan so‘rov va provayder natijasini solishtiring. R2 yozuvlari `studio/factory/v1/` ichida. GitHub va Cloudflare ishlashi kerak. Yangi ovoz uchun tasdiqlangan bepul yo‘l va kvota talab qilinadi. Kanalga joylash alohida tasdiqlanadi.

## 2026-12-29 · oldindan tayyorlangan paketlar

## Amaldagi natija

- Server ish tarmog‘i `feat/kantent-server-20261229`. #168 va #169, studiya, SHOP va infra tarixi birlashtirildi. Ochiq `feat/kantent-free-render-20261229` tarmog‘iga faqat ijrochi, umumiy kompozitsiya, nutq almashinuvi va workflow chiqdi. Kirish paketi, maxsus buyurtma mazmuni, natija va tasdiq kalitlari u yerga joylanmadi. Main uchun faqat tekshirilgan yakuniy daraxt olinadi.
- GitHub Actions [52455719578](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52455719578) (`54be8b8f`) Linux’da 9 MP4, 184 sahna va 6556 kadrni qayta chizdi. R2 ga sahna rejasi, zarur mahsulot rasmi va oldindan tekshirilgan ovoz aralashmasi yuborildi. Tayyor videoning tasvir qismi yuborilmadi. Birinchi ish bitta sahnani saqlab chiqdi. Keyingi jarayon xuddi shu mashinada saqlangan sahnani qayta ishlatdi. Boshqa mashinaga majburiy ko‘chirish va Mac’ni jismonan o‘chirish sinalmagan.
- Birinchi urinishda alohida media papkasiga brend logotipi kirmagan. Logotipni asl manbadan qo‘shishdan so‘ng 9/9 o‘tdi. Barcha 9 ta AAC oqimi Mac nusxasi bilan bir xil. To‘liq dekod va kadr soni tekshirildi. 360 × 640, soniyasiga 3 ta kadrda SSIM 0.9804–0.9881. Bu o‘lchov matn, ovoz tabiiyligi yoki muharrir roziligini tasdiqlamaydi.
- [52469222376](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52469222376) (`7aa0c35b`) alohida 9-slotda 390 kadrli ovozsiz buyurtma filmini chizdi. Buyurtma erkin mavzu va uslubni qabul qiladi. Ushbu namunaning harakati maxsus yozildi. Faqat matn kiritish har qanday yangi uslubni avtomatik chizishga yetmaydi.
- 1080 × 1920, 30 fps. Ijrochi ishlagan vaqt, navbat va muhit o‘rnatilishisiz, asosiy videolarda 121–237 soniya, erkin filmda 61 soniya. Standart ochiq GitHub runner ishladi. Yangi TTS, pulli model yoki Railway start chaqirilmadi. R2 va Worker uchun yakuniy hisob alohida tasdiqlanmagan.
- Yopiq tekshiruv fayllari `hsk-tu-vous/review/server` ichida. `comparison.json`, `*.remote.json`, `zernio-1*.json` va `showcase/index.html`. Zernio media orqali o‘nta server fayli qayta o‘qildi va SHA-256 bo‘yicha mos keldi. Media yuklash nashr huquqini bermaydi. Yangi buyurtma yoki nashrdan oldin mahsulot havolasi, taklif va hisob holatini qayta tekshiring.

## Doimiy navbat

GitHub Actions `studio-queue.yml` har soatning 08, 23, 38 va 53-daqiqalariga rejalangan (UTC). Qo‘lda ham ishga tushadi. GitHub navbatni kechiktirishi mumkin. `main` dagi boshqa yangilanishlar tasdiqlangan ijrochini o‘zgartirmaydi. `STUDIO_QUEUE_SHA` qayta ishlatiladigan `studio-private-executor.yml` faylining to‘liq commitiga teng. GitHub OIDC da chaqiruvchi main, repo ID, hodisa, bajaruvchi ish jarayonining nomi va SHA birga tekshiriladi. Ijrochi `7aa0c35b` dagi kodni ishlatadi. Yangilashda avval yangi ijrochi commitini tekshiring, so‘ng Worker pinini va chaqiruvchini birga almashtiring. `STUDIO_RENDER_PREFIX` o‘zgarmaydi.

Ijrochi 0–8 biznes va 9 erkin buyurtma slotlarini tekshiradi. Tayyor videoning qaydi hamda master metama’lumoti mos bo‘lsa, render ochilmaydi. Chala paketning saqlangan sahnalari qayta ishlatiladi. Kirish tayyorlash va R2 ga topshirish alohida bosqich. Bu paket navbati yangi ovoz yozmaydi, pulli xizmatni yoqmaydi va ijtimoiy tarmoqqa jo‘natmaydi. Yangi paket uchun navbatni kutish yoki quyidagi buyruqni ishlatish mumkin. R2 ga yuborilmagan mahalliy faylni server ko‘rmaydi.

Har kuni 02:17 UTC da Worker ommaviy manbalarni tekshiradi. To‘liq natija bo‘lmasa 03, 09 va 16 UTC soatlaridagi navbat ayni kanallarni Linux orqali qayta tekshiradi. Yangi ko‘rsatkich kelmasa avvalgi kuzatuv sanasi saqlanadi. Boshqaruv uchun GitHub Actions va OAuth orqali `studio.renders` hamda `studio.insights` dan foydalaning.

## Railway ishlamasa

GitHub doim R2 ga qaraydi. Railway sog‘ligini tekshirish, uning loyihasi yoki undan xabar kelishi shart emas. Haftalik RU, TG va UZ ijrochisi ssenariydan boshlaydi. Eski navbat R2 ga yetib kelgan render paketidan boshlanadi. Railway ichidagina qolgan material, ovoz yaratish yoki post yuborish bu navbatga kirmaydi. GitHub Actions, Cloudflare Worker va R2 ishlashi kerak.

Tayyor paketlar bitta navbatda ishlaydi. OAuth orqali `studio.renders` har bir joyni tekshiradi. `blocked` chiqsa o‘sha joyning kirishi, qaydi va master xeshini solishtiring. Qolgan ish davom etadi. R2 vaqtincha javob bermasa keyingi tekshiruv qayta o‘qiydi. Avvalgi tayyor natijani o‘chirmang.

`gh workflow run studio-recovery-proof.yml --ref main` ikki alohida Linux mashinasida faqat sinov uchun bir soniyali sun’iy paket ishlatadi. Birinchisi bitta sahnani saqlab to‘xtaydi. Ikkinchisi xeshni tekshiradi, qolgan sahnani tugatadi va qayta urinishda yozuv bo‘lmasligini tekshiradi. Sinov ombori GitHub artefakti orqali uzatiladi. Haqiqiy R2 alohida navbatda tekshiriladi.

## Ijrochini takror ishlatish

Mavjud OAuth manzili ishlatiladi. Worker 15 da qo‘lda ishlaydigan avvalgi yo‘l uchun `STUDIO_ACTION_SHA` faqat tekshirilgan `7aa0c35b` to‘liq SHA ga teng. `STUDIO_RENDER_PREFIX` eski to‘qqiz natija saqlangan o‘zgarmas katalogni bildiradi. Workflow fayli, repo raqami, tarmoq, hodisa, GitHub-hosted runner va SHA tekshiriladi. Boshqa commitga o‘tishda kodni tekshiring va pinni yangilang. R2 ga kirish kaliti yopiq saqlanadi. Tizim post yaratmaydi.

`hsk-tu-vous` ichida quyidagilar ishlatiladi. Yangi ish uchun katalogda ko‘rsatilgan revision va manba fayllar mos kelishi shart. Band slotdagi faylni almashtirish uchun faqat bitta slotni tanlang va `REPLACE_INPUT_SHA256` orqali oldingi kirish xeshini bering.

```sh
node scripts/studio/cloud/transfer.mjs send review/server "$SOURCE_HSK_ROOT"
gh workflow run studio-queue.yml --ref main
node scripts/studio/cloud/transfer.mjs fetch review/server "$SOURCE_HSK_ROOT"
node scripts/studio/cloud/owner.mjs compile review/server review/server/flight.mjs
node scripts/studio/cloud/owner.mjs send review/server
gh workflow run studio-queue.yml --ref main
node scripts/studio/cloud/owner.mjs fetch review/server
node scripts/studio/cloud/showcase.mjs review/server
```

Har bir `fetch` oldidan tegishli server ijrosi tugaganini tekshiring. Faqat ishonchli mahalliy ssenariy modulini kompilyatsiya qiling. Modul `brief`, `cuts` va `frame(i, fps)` ni qaytaradi. Ixtiyoriy `narration` tayyor AAC manbasiga ishora qiladi. Tasdiqlangan ovozni qayta yozmang.

## Agentlar va tahlil

- `studio.order` mavzu, uslub, til va platformani oladi. `studio.tasks` sahifalangan ro‘yxat yoki bitta vazifani qaytaradi. `studio.work` rol, joriy revision va vaqtli ijro kaliti bilan ishlaydi. Rol ketma-ketligi tadqiqot, ssenariy, rejissura, render, QA, media, natija. Erkin buyurtma bevosita ssenariydan boshlanadi. `checkpoint` 20 daqiqalik muddatni uzaytiradi. `release`, `block`, `retry` va muddati o‘tgan ishni olish mavjud. Vazifa tarixi nashr tasdig‘i sifatida ishlatilmaydi.
- `studio.renders` yopiq fayllarning texnik natijalarini o‘qiydi. `studio.insights` va `studio.trial` marketing ma’lumotlari va sakkizta mustaqil til varianti uchun takliflarni ko‘rsatadi. SHOP hozir RU va TG. Dars va professional format RU, TG va UZ. `studio.collect` va Worker cron har kuni 02:17 UTC da ochiq kanal ma’lumotlarini tekshiradi. Yakshanba kuni yangi manba uchun til kesimida tadqiqotdan ssenaristga topshiriq ochiladi. Birinchi jonli edge so‘rovi bo‘sh keldi. To‘rtta YouTube kanalining 60 ta yozuvi xuddi shu Atom manbalaridan mahalliy yig‘ilib, yopiq R2 ga uzatildi. Birinchi kesim o‘sish isboti bo‘la olmaydi. Zaxira natijasi yetti kundan keyin eskiradi.
- `npm run content:scenario -- collect --write` haftalik yig‘ishda mavjud hisoblar orqali tarixni oladi. Ulanmagan hisoblar alohida qayd etiladi. Server kaliti bo‘lsa, agregatlar va zaxira Atom yozuvlarini ham uzatadi. `learn` va `brief 2027-01-11 ru youtube` platforma, hisob va til kesimida ishlaydi. Boshqa tilda yoki boshqa kanalda olingan signal ishlatilmaydi. Brend yoki CTA avtomatik o‘zgarmaydi.
- 104 ta kuzatuvdan 21 ta ssenariy ajratildi. RU YouTube’da 8 va 7 ssenariy orasida harakat ko‘p variantlar qo‘shni postlar reytingida 35 punkt yuqori chiqdi. Bu ko‘rishlar 35 foiz ko‘paydi degani emas. Taklifda faqat kirish o‘zgaradi. Keyingi haqiqiy postlar, taqqoslanuvchi davr va natijalar bo‘lmaguncha sinov ochiq qoladi. SHOP xaridi, ro‘yxatdan o‘tish, uzilgan hisobni qayta bog‘lash va ommaviy chiqarish bu sinovga kirmaydi.

## Main orqali qayta sinov

- [Navbatni tekshirish](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52504693721) 10 ta tugallangan ishni topib, qayta render ochmadi.
- [To‘liq render](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52504910794) 309aa91a da shu erkin sinov filmining boshqacha tartibda paketlangan nusxasini oldi. To‘qqizta tayyor ishga tegilmadi. Barcha 390 kadr, AAC va MP4 SHA-256 bir xil. 4 qism, oldingi qismlardan foydalanmasdan 72 soniya. Sinovdan keyin eski paket SHA tekshiruvi bilan tiklandi. Kompyuter jismonan o‘chirilmagan.
- [Linux image](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52504752992) sintetik qurish va yopiq ishga tushirishdan o‘tdi. Railway da pulli xizmat ishga tushirilmadi.
- SHOP F01, F07 va F19 uchun avvalgi Puck MP3 va shu faylning Whisper-DTW o‘lchovlari mos kelsagina foydalaniladi. 29-dekabrda ErichKrause rev 3 mahsuloti PUBLISHED, taklif UNPUBLISHED edi. Eski F01 matni o‘zgargan, F07 faylida 27 so‘zdan 26 ta tayanch bor. Yangisi uchun yozuv va tekshiruv kerak. Ushbu namuna sotuvga va nashrga tayyor deb hisoblanmaydi.
- Zernio tekshiruvi 8 ulanish va 16 hisobni qamradi. 14 ta hisob sog‘lom. RU va TJ Facebook uchun provayder qayta ulanishni so‘radi. Postlar o‘zgartirilmadi.
