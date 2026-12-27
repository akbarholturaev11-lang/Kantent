# Natijani qanday o‘lchaymiz

[Reja](proposal.md) · [Dastlabki dalillar](evidence.md) · [Ijro navbati](tasks.md). Quyidagi yangi mezonlar sinov uchun taklif. Amaldagi Hook Lab, Discovery, nashr huquqi va moliyaviy hisob qoidalari o‘z manbalaridan olinadi.

## Bitta kampaniyaning izlari

| Bosqich | Mavjud yoki taklif etiladigan kalit | Mas’ul manba |
|---|---|---|
| Mavzu | `campaignRef`, maqsad, mahsulot, vaqt oralig‘i | Kampaniya rejasida tasdiqlangan tasodifiy yoki qisqa ochiq kod |
| Ssenariy | `id, type, language, sourceHash`, tegishli tajriba va variant | Kantentdagi mahalliylashtirilgan matn |
| Nashr nusxasi | MP4 va muqova xeshi, CTA varianti yoki uning yo‘qligi, platforma, akkaunt, vaqt | Kantent tasdiqlagan paket. Xesh xususiy reyestrda qoladi |
| Haqiqiy post | Provayder yozuvi va tarmoq bergan post ID, faktik chiqish vaqti | Ruxsatli nashr reyestri va Zernio tekshiruvi |
| Ta’limga kirish | Xavfsiz `utm_campaign`, `utm_content`, yo‘l bergan til, manba va profil guruhi | HSK AI ichidagi kampaniya ro‘yxati |
| Savdoga kirish | `campaignRef, sourceRef, publicLinkId, materialId, publicationId` va o‘zgarmas reviziya bog‘lanishi | SHOP ichidagi tasdiqlangan material va ommaviy havola |
| Yakun | Mahsulot ichida takrorlanmaydigan hodisa yoki to‘lov. Tashqariga mahsulot, kampaniya, versiya, davr va umumiy son | HSK AI va SHOP o‘z hisobini alohida tasdiqlaydi |

**Misol.** Bitta mavzu kodi `recall-01`. HSK AI darsining aniq postiga `lesson-uz-a` belgisi ruxsatli havolada berilishi mumkin. Umumiy profil havolasi faqat profilga yoziladi. SHOP’dagi alohida material avtomatik yaratilgan o‘z `publicLinkId` qiymati orqali o‘lchanadi. URLga foydalanuvchi, bot, akkaunt ID, shaxsiy ma’lumot yoki ichki xesh chiqarilmaydi. Expert va serialga yangi reklama chaqirig‘i qo‘shilmaydi.

**Dalil darajasi.** Aniq nashrga tegishli va tekshirilgan havola → post darajasi. Bir nechta post uchun umumiy havola → kampaniya yoki profil darajasi. Qolgan holatlar → noma’lum. Havola tarqatilgan bo‘lishi mumkin, shu bois natija tegishli havola orqali kelganini bildiradi. Tomoshabin aynan shu postni ko‘rganini isbotlamaydi. Bir maqsadli hodisaga bir mahsulot ichida ko‘pi bilan bitta asosiy manba beriladi. Bir nechta mos manba bo‘lsa yagona tasdiqlangan bog‘lanishgacha alohida saqlanadi.

**Davr.** Hodisa vaqtini UTC’da saqlash, jadval uchun Asia/Shanghai ko‘rsatish. `[boshlanish, tugash)` chegarasi ishlatiladi. Keyin kelgan ma’lumot uchun hisobotning yangi versiyasi chiqariladi. Pilotda kirishdan keyingi 7 kunlik natija alohida belgilab ko‘riladi, uzoqroq savdo sikli bo‘lsa keyingi davr oldindan belgilanadi. Bu muddat Zernio’ning post chiqqandan keyingi aniq 7 kunlik oynasidan alohida.

## Ko‘rsatkichlar

| Savol | Hisoblash | Qachon xulosa qilinmaydi |
|---|---|---|
| Qancha post chiqdi | O‘z muddati o‘tgan tasdiqlangan rejalardan faktik e’lon qilinganlari / shu rejalar. Bekor qilinganlar alohida | Kelajakdagi reja, `publishing`, aloqasi uzilgan yoki noma’lum post chiqarilgan deb olinmaydi |
| Manba qanchalik to‘liq | Manba xeshi bor eng so‘nggi post-davr yozuvlari / barcha shunday yozuvlar. Yangi nashr va tarix alohida | Eski postga taxminiy bog‘lanish berilmaydi |
| Darsga o‘tish | Birinchi darsni boshlagan yangi o‘quvchilar / xuddi shu davr va manbada mos, bog‘langan yangi foydalanuvchilar | Saytning umumiy tashriflarini noyob o‘quvchilar soniga bo‘lish mumkin emas |
| Mashq va qaytish | Birinchi testni tugatganlar / dars boshlaganlar. D7 — HSK AI’dagi mavjud qaytish ta’rifi bo‘yicha 7-kuni qaytganlar / 7-kuni to‘liq kuzatilgan guruh | Hali kuzatish tugamagan guruh maxrajga kirmaydi |
| Pro | Tasdiqlangan birinchi Pro xaridi bo‘lganlar / bir xil kuzatuv davridagi mos yangi o‘quvchilar. Yangilash alohida | Trial, chek rasmi, tanlangan tarif va bir to‘lovning takror hodisalari yangi xaridga qo‘shilmaydi |
| SHOP | Bir xil guruhda so‘rovdan tasdiqlangan savdoga o‘tganlar / mos noyob so‘rovlar. Buyurtma va so‘rovni bog‘lab bo‘lmasa faqat alohida sonlar | Tashrif bilan mahsulot ko‘rilishi qo‘shib noyob odam deb hisoblanmaydi |
| Savdo marjasi | Tan olingan tushum − tegishli qaytarish − tasdiqlangan tannarx, yetkazish, komissiya, reklama va boshqa o‘zgaruvchan xarajatlar | Bir xarajat ikki marta ayrilmaydi. Bitta zarur qiymat noma’lum bo‘lsa natija ham noma’lum. Doimiy xarajatlar kirmagan marja sof foyda sifatida berilmaydi |

SHOP’da hisob-kitob TJS’ning eng kichik birligida. Mahalliy savdo va `china_agency` alohida yuritiladi. Agentlikda faqat xizmat haqi tan olinadi. Asosiy pul qaytsa, xizmat haqining qancha qismi qaytgani isbotlanishi kerak. To‘liq va qisman qaytarish bitta savdo bilan bog‘lanadi. Hisobot davridan keyingi qaytarish avvalgi natijaga tuzatish sifatida ham ko‘rsatiladi. Manfiy marja yashirilmaydi. Valyutalar aralash qo‘shilmaydi.

Har nisbat bilan surat, maxraj, sanalar, manba, qamrov va so‘nggi yangilanish chiqadi. Maxraj nol, ma’lumot to‘liq kelmagan yoki usul mos kelmaganda `null` va sabab beriladi. Tasdiqlangan haqiqiy nol qiymati 0 bo‘lib qoladi.

## Sinovlar navbati

| Navbat | Bir o‘zgaruvchi | Asosiy dalil | Himoya |
|---|---|---|---|
| A · Montaj | Bir xil ovozga joriy belgilar yoki harakatlanuvchi taqvim | Bir marta ko‘rgach to‘rt qaytarish vaqtini yordam olmasdan ayta olganlar ulushi | Yangi ovoz 0, muhim ma’no yoki vaqt xatosi 0. Ikkala guruhga bir xil savol |
| B · Expert | Bir xil akkauntda tanlangan muammo birinchi kadrda amaliy misol yoki joriy usul bilan ko‘rsatiladi | Ko‘rish. Qo‘shimcha ravishda saqlash, ulashish va tomosha ulushi | Qo‘lyozma va pinyin alohida mavzular. Shaxsiy va brend akkauntlari aralashmaydi |
| C · Dars | Tanlangan yangi darsda so‘z ma’nosi harakat bilan ochiladi | Amaldagi 1 000 ko‘rishga izoh va alohida hisoblangan birinchi dars | Avval muzlatilgan Discovery taqsimoti va amaldagi CTA saqlanadi |
| D · Serial va reklama | Alohida sinovlarda serialning birinchi ziddiyati yoki reklamadagi haqiqiy mahsulot isboti | Serialda 1 000 ko‘rishga obuna, reklamada qamrov | Serialning birinchi qismi boshqa birinchi qism bilan solishtiriladi. Ko‘rishlar nisbati odamlar o‘tishi sifatida berilmaydi |
| E · SHOP | Bir xil mavjud mahsulotning bitta tasdiqlangan namoyish farqi | Har reviziya bo‘yicha tasdiqlangan savdo va qaytarishdan keyingi marja | Narx, mavjudlik, xarajat, kanal yoki segment farqi qayd etiladi. Taqqoslab bo‘lmasa qaror kechiktiriladi |

**A uchun kichik sinov.** Mavjud tadqiqot doirasida ruxsatli ishtirokchilar bo‘lsagina birinchi o‘lchov bir tilning teng ikki guruhida kamida 5 nafardan ishtirokchi bilan o‘tadi. Har kim tasodifiy tanlangan bitta variantni bir marta ko‘radi. Oldin javob berilmaydi. Ovozdan keyin “So‘zni qaysi kunlari eslaysiz?” savoli beriladi. To‘rt vaqtni to‘liq eslaganlar soni kasr bilan beriladi. Yangi usul yomonlashsa yoki aniq ustunlik bo‘lmasa kengaytirilmaydi. Kichik sinov faqat kengroq tekshiruvni tanlashga yordam beradi. Ijtimoiy tarmoqda g‘olibni isbotlash uchun yetarli emas.

**B–D uchun.** Platforma, akkaunt, til, format, davomiylik toifasi, serial qismi, daraja va sinovdan tashqari ijodiy shartlar mos bo‘ladi. 24 soatlik signal va aniq 7 kunlik qaror [mavjud siyosat](../../../hsk-tu-vous/content/EXPERIMENTS.md) bo‘yicha. 168–192 soatdagi jamlanma taxminiy yo‘nalish sifatida qoladi. Discovery’dagi dastlabki tanlash alohida. Xom xabarlar olinmaydi. `social-inbox-feedback` ning tekshirilgan, shaxssiz jamlanmasidan mavzu olinadi. Natijadan so‘ng faqat tavsiya yoziladi.

## Tejamkorlik

Birinchi ikki mos haftalik to‘plamda har til va format uchun alohida boshlang‘ich ko‘rsatkich yig‘iladi. Keyin bir xil tarkibda o‘lchanadi. Tarmoq kutish va egasining faol vaqti alohida. Til yoki video uzunligi keskin farqlansa 1 daqiqa tasdiqlangan video uchun ham hisob beriladi.

- Ish vaqti — g‘oyadan tayyor ko‘rikkacha median va 90-persentil. Qo‘shimcha ravishda faol tahrir daqiqalari, navbat kutishi va qayta ishlash soni.
- Xarajat — berilgan real kirish, keshlangan va chiqish tokenlari, audio daqiqalari, STT urinishlari, render daqiqalari, noyob baytlar, bulut amallari va ko‘rsatilgan pul birligi. Mavjud bo‘lmagan hisob nolga to‘ldirilmaydi.
- Sifat — birinchi ovoz urinishida qabul qilinganlar, tasdiqlangan ovozni qayta yaratishlar, kritik ma’no va vaqt xatolari, yuborish takrorlari va qo‘lda tuzatishlar.
- **Pilot maqsadi.** Har yangi tasdiqlangan nashrda manba bog‘lanishi 100%, ruxsatsiz qayta ovoz va dublikat 0. Bir xil kirishda yangi AI chaqiruvi 0. Taqqoslanadigan to‘plamda egasining faol ishtirok vaqti medianini kamida 20% qisqartirish va o‘lchangan tokenni oshirmaslik. Vaqt, token yoki sifat dalili yetishmasa tejalgan deb yozilmaydi.

**AI boshqaruvi uchun qabul mezoni.** Oddiy ruxsatli topshiriqqa egadan bitta xabar, ortiqcha texnik savol 0, fayl tanlash 0. Bir xil holatga takror bildirish 0. Ruxsatli ishlarning egasiz yakunlanish ulushi, egasi kutgan vaqt va majburiy tasdiqlar alohida o‘lchanadi. Tizim o‘z ishini kuzatish uchun egaga vaqt hisobi yuritishni yuklamaydi.

Haftalik AI xulosasi uch satrgacha. Muhim natija, Pro va SHOP bo‘yicha dalil, zarur bo‘lsa bitta qaror. O‘zgarishsiz fon tekshiruvi jim tugaydi. Tafsilot va dalil faqat so‘ralganda olinadi.

## Mahsulot eksporti v1

`scripts/ai-outcomes.mjs` dagi qat’iy ro‘yxat bilan aynan bir xil maydonlar qabul qilinadi. Har mahsulot o‘zida hisoblab yangi jamlanmani chiqaradi. Lokal faylning sxemaga mosligi haqiqiy savdo dalili bermaydi. Kirish yo‘li faqat vakolatli mahsulot eksporti uchun ajratiladi.

- `version=1`, `product`, `revision`, `from`, `until`, `asOf`, `campaign`, `source`, `level`, `counts`, `complete`. Vaqtlar UTC millisoniyali ISO. Daraja `post`, `profile`, `campaign` yoki `unknown`. Tasdiqsiz belgi bo‘lsa ikkala kod ham `null`. Yosh chegarasi 24 soat.
- `shop` uchun `requests, convertedRequests, sales, refunds, revenueMinor, returnedMinor, costMinor`. `hsk-ai` uchun `learners, firstLesson, testCompleted, d7Eligible, d7, firstPro, renewals`. Noma’lum qiymat `null`.
- Ortiqcha maydon, shaxs, kontakt, URL, xom hodisa, kalit, akkaunt yoki buyurtma ID, to‘lov isboti, ichki xesh qabul qilinmaydi. Bitta davrning kechikkan natijasi alohida reviziya. Dublikat eksportlar jamlanmaydi.
