# Server va montaj tekshiruvi, 2026-12-29

[Keyingi jonli sinov va yangilangan yo‘riqnoma](cloud-delivery.md) 14 vosita va serverdagi 10 filmni qamrab oladi. Quyida dastlabki tekshiruv saqlangan.

## Dastlabki tekshiruv

`feat/kantent-server-20261229` tarmog‘i `a7fa3c20` studiya, `40047d8c` infra, `7ff2a341` Railway va `d28b87a5` (#168) tarixlarini saqlaydi. `a7e13661` ijro tuzatishlari bilan yig‘ildi. `feat/shop-video-factory-20261228` dagi saqlanmagan ishga hamda `feat/cartoon-scenario-learning` dagi muallif ishiga yozilmadi. SHOP dagi mahalliy media tozalash CLI mavjud. O‘chirish buyrug‘i masofaviy vositalarga qo‘shilmadi.

Kantent Cloud’ning mavjud OAuth manzili va 15 ta bog‘lanishi saqlandi. SHOP Cloudflare hisobidagi 9-versiya 100% faol. Yopiq R2 indeksida vaqt, harakat, rakurs va tekshirilgan fayl xeshlari bor. Foydalanuvchi fayl yo‘lini bera olmaydi. Video va ovozning o‘zi bu indeksga yuklanmaydi. D1 sxemasi va roziliklar o‘zgarmadi.

- `health.get` ro‘yxatni R2 dan olib xeshini tekshiradi. `executionEnabled` rasmiy masofaviy ijrochi uchun hali `false`.
- `recommend_skills` dars uchun Remotion tanladi. `studio.review` barcha 9 paketning 184 ta kadr rejasini mahalliy indeks bilan birma-bir solishtirdi. Bir yo‘nalishdagi mavjud tillar barcha yo‘nalishlarda bor degani emas.
- `studio.check` o‘zbekcha kafe, ruscha daftar va ruscha Expert ssenariysini tekshirdi. `studio.draft` 47 ta o‘lchangan so‘zdan 11 kadr rejaladi. 7 tasiga aniq harakat topildi. Qolganlari va sabab-oqibatni muallif yakunlaydi. Mahsulot ekranining haqiqiyligini mahalliy manba tasdiqlaydi.
- `jobs.prepare` uchun haqiqiy poyezd materialining xeshlari ikki marta berildi. `jobs.get` bitta D1 murojaatini ikki mijoz orqali qaytardi. `queued / simulated` ijro dalili bo‘la olmaydi.
- Kirishsiz so‘rov HTTP 401 oldi. Grantni bekor qilish, eskirgan avlod va qayta tiklash sinovlari mahalliy Workerd muhitida o‘tdi. Jonli egasining ruxsati bekor qilinmadi. Joriy suhbatdagi eski katalog ikkita vositani ko‘rsatdi. Yangidan ulangan OAuth mijozida 7 ta vosita sinaldi.

## Takrorlash

`hsk-tu-vous` ichida haqiqiy tekshirilgan paketlar mavjud ish papkasidan indeks oling. Tasdiqlangan materialni qayta ovozlantirmang.

```sh
mkdir -p review/server
node scripts/studio/review-index.mjs cafe.ru cafe.tg cafe.uz notebook.ru speech.ru taxi.tg taxi.uz ticket.uz window.uz > review/server/catalog.json
node cloud/auth-worker/scripts/check-studio.mjs review/server/catalog.json review/keyi-ma-seat-20270102/uz/cue-timeline.json
```

Bu tekshiruv ikkinchi marta ham o‘tdi. Birinchi buyruq xususiy paketlar joylashgan katalogda ishlaydi. Kod va media turli ish papkasida bo‘lsa birinchi buyruqqa dastur faylining to‘liq yo‘lini bering. Ikkinchi buyruqni integratsiya tarmog‘ida ishga tushiring. U mavjud `kantent-cloud` OAuth mijozini tekshiradi, hech qanday model suhbatini ishga tushirmaydi va navbatga yozmaydi.

- Yangi indeksni faqat `studio/review/<sha256>.json` sifatida yopiq `ARTIFACTS` ga yozing, o‘qib tekshiring, so‘ng `KANTENT_STUDIO_INDEX_SHA256` ni yangi Worker versiyasiga bog‘lang. Avvalgi indeksni saqlang. Har bir tahrir uchun boshqa xesh kerak. `wrangler.*.example.jsonc` fayllarini amaldagi sozlamalar ustiga yozmang.
- Joriy indeks `1352fe511e92bbca9f58997db0e5995cf8e153e88bd4d8fa9f832436ba0bbdba`. Yuborilgan kod va `a7e13661` dan takror yig‘ilgan Worker SHA-256 `4c9a8d11a532d60152eccf73e9bd1c05c235e7deed42b95971dae152a73cc74e`.
- Google yoki Fish orqali yangi ovoz, nashr va Railway starti yo‘q. Yangi pulli xizmat chaqirilmadi. Platforma hisobidagi umumiy sarf ushbu sinovga yozilmagan.

## Linux va qolgan ish

1. Ilgari Railway starti yakunlanmagan edi. Alohida Linux tekshiruvi ikkinchi xatoni topdi. Kod 11 ta effekt kutgan, tasdiqlangan arxivda `click.wav` va `ring.wav` bor. Endi butun ro‘yxat, o‘lchamlar va SHA-256 tekshiriladi. Qo‘shilgan, tushib qolgan yoki almashtirilgan fayl o‘tmaydi.
2. Docker Linux/amd64, tarmoq yopiq, 2 CPU. `b0380c32` tasviriga tuzatilgan drayver faqat o‘qish uchun ulandi. Olti tasdiqlangan kirish fayli bilan `historical-on` o‘tdi. 878/878 kadr, 1080×1920, 30 fps, 29.266667 s, eng katta PTS farqi 0, SSIM 0.961703, audio korrelatsiyasi 0.999998609. 553.333 s render, 22.329 s QA. Olti nuqtada asl va yangi kadr qo‘lda solishtirildi. Mustaqil glif/geometriya tekshiruvi ochiq, vizual qaror `HOLD`. 240 s bir urinish chegarasi emulyatsiya vaqtidan qisqa. Mahalliy vaqtni Railway tezligi deb qabul qilmang.
3. `a7e13661` uchun alohida 1556 faylli paket qayta tekshirildi. 137 ta tarixiy fayl, receipt `ae5a58500be4532c3e7b4b0779b271bc5a19faba0c502785e18a7d637a3d217e`. Linux/amd64 yig‘ish vaqtida ijrochi o‘z fayllarini tekshirdi, currentReleaseDigest `eecd683f09669f61acd2e64384502b8b6f97f6b1e4a8119fdd4cab717f5c7d01`. Maxfiy paket, olti kirish fayli va sozlamalar Git tarixiga kiritilmaydi.
4. Node sinovlari 1147 asosiy, 95 ijrochi va 56 Worker. Bitta alohida Linux HyperFrames + Workerd integratsiyasi Mac’da o‘tkazib yuborildi. Ikkala HyperFrames versiyasi (0.8.107 va 0.8.148) alohida Linux’da 30 tadan o‘zgaruvchan kadr berdi. Python 10, lint, consistency va OpenSpec 3/3 o‘tdi.
5. Railway mavjud pulli tarifda uyquda, bepul kredit 0, qattiq limit yo‘q. Ushbu tarmoq uchun GitHub CI, Railway deploy, Mac o‘chiq paytda jonli ijro va tiklanish sinalmagan. Cloudflare boshqaruv paneli orqali oldindan egasi bergan OAuth vakolatini kengaytirmang. Bepul ijro manbasi yoki alohida sarf vakolati bo‘lmaguncha pulli render yuborilmadi.
6. Zernio orqali Facebook RU HSK AI 12 ta, TJ Akbarholturaev 6 ta rejalangan post qaytardi. Ikkala ulanish qayta tasdiq kutmoqda. Qayta ulashdan so‘ng o‘sha sahifa va navbatni tekshiring. Postlarni qaytadan yaratmang. HSK AI login va SHOP sinov buyurtmasi hali tasdiqlanmagan.

## Uch biznes uchun sinov

| Yo‘nalish | Tavsiya va namuna | Sinov mezoni |
|---|---|---|
| HSK AI | Multfilmda chiptadagi 03 va 04 qarama-qarshiligi savol tug‘diradi. `这里有人吗？` va `不好意思` bevosita vaziyatda ishlatiladi. RU uchun alohida kirish taklifi «У обоих билет на это место. Кто ошибся?» | Bitta RU YouTube darsida faqat kirishni almashtirish. Dastlabki ushlab qolish, yakunlash va kuzatilgan o‘tishlarni solishtirish. |
| HSK AI SHOP | «Последняя черта опять не поместилась». Panda xatosi, ErichKrause haqiqiy muqovasi, kattalashtirilgan katak, 三 ni qayta yozish. Xarid havolasini faqat dolzarb SKU bilan tekshirgandan keyin berish. | Faqat mahsulot ko‘rinishini o‘zgartirish. Mahsulotga o‘tish, xarid, qaytarish. |
| PROFESSIONAL FORMAT | «Знаешь тысячу слов, а говорить можешь?» Ofitsiant kutadi. Beshta so‘zni tanlang, menyuni yoping, bir gap ayting. Oxirida «И стакан воды!» Misol va mashqni ajrating. | Bir xil ovoz bilan mashqni ekranda ko‘rsatish ta’siri. Saqlash va oxirigacha ko‘rish. Expert tasdiqlari saqlanadi. |

`#168` qoidasi 2027-01-04 dan darslar va serial qismlari uchun. SHOP va Expert uchun alohida yo‘nalish saqlandi. 2027-01-11 dan boshlanadigan ssenariy siyosati hali boshqa ish tarmog‘ida. `learn` va yozuvsiz `freeze` natijasida 104 postdan 21 ssenariy (RU 15, TJ 6, UZ 0) ajraldi. Hozirgi yozuvchi platforma ballarini o‘rtachalaydi. Xuddi shu `leads` hisobini har platformada alohida ishlatganda RU YouTube 8 va 7 ssenariy orasida 38 ball farq berdi. Bu qo‘shni postlarga nisbatan ko‘rishlar reytingi. Foizli o‘sish yoki sababiy ta’sir sifatida ishlatilmaydi. RU Instagram 14 ssenariyda bunday dalil topilmadi. Yangi multfilmda real nashr natijasi hali yo‘q.

`review/server/movies.json` ikki yangi variant va poyezd filmining xeshlarini saqlaydi. Uchala MP4 to‘liq dekodlandi. Ikki muqobil variantning AAC ovozi asosiy paket bilan baytma-bayt bir xil. Muqobil variantlar 9 ta paketning eski tasdig‘ini olmaydi va nashr qilinmadi.
