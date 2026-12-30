# Qanday davom etamiz

## Bitta ishning yo‘li

1. Amaldagi taqvim va kampaniyadan maqsadni oling. Har bir til uchun auditoriya, mahalliy misol, kirish, voqea va ruxsatli yakunni mustaqil yozing. Mahsulot funksiyasi yoki taklif uchun vaqt, manba va versiyani yozing. HSK AI ichida mavjud bo‘lmagan ekran, kafolat yoki natijani chizmang.
2. Muallif g‘oyani kuzatiladigan harakatlarga ajratadi. Masalan, kitobda choy so‘zini topgan talaba buyurtma payti gapni boshlaydi, jim qoladi, menyuni yopadi, qayta urinib choy so‘raydi. Har sahna boshi va oxirida kim qayerda, kiyim, buyum va holat qanday ekanini saqlang. Bir xil ibora takrorlansa aynan qaysi takror nazarda tutilganini belgilang.
3. Tasdiqlangan ovoz bo‘lsa xeshni tekshirib oling. Yetishmayotgan yangi ovoz faqat o‘z profilida va tasdiqlangan xarajat doirasida yaratiladi. Noaniq so‘rov qayta yuborilmasin. STT xatosi uchun asl ovozni saqlang. O‘lchangan so‘zlardan vaqt, ikki rakurs, animatsiya, SRT va montaj hosil qiling. Ekrandagi belgi va pinyin talaffuzdan ilgari javobni ochmasin.
4. Har bir kadrni qayta tiklash kalitiga sahna mazmuni, vaqt, qahramon, buyum, manba va render muhiti kirsin. Kamera o‘zgarsa faqat o‘sha kadr, davomiylik o‘zgarsa siljigan qo‘shni kadrlar ham tekshirilsin. Yangi montajga eski nashr ruxsati o‘tmaydi.
5. Barcha variantlar texnik tekshiruv va ma’no ko‘rigidan o‘tadi. Tasdiqlashdan oldin ko‘rish uchun yakuniy video, muqova, subtitr, matn, platforma, akkaunt va vaqt bir paketda ko‘rsatiladi. Faqat amaldagi nashr yo‘li shu paketni qabul qiladi.
6. Natija mahsulot ichidagi agregatlar va platformadagi post orqali tekshiriladi. Muallif aynan tegishli til va formatning keyingi rejasida dalil, o‘zgaruvchi, to‘xtatish sharti va qarorni ko‘radi. Tugallanmagan ssenariy kalendardagi tayyor manba hisoblanmaydi.

Sahna tuzishda [ViMax](https://github.com/HKUDS/ViMax) usulidan qahramon, muhit va alohida kadrni saqlash, [MovieAgent](https://weijiawu.github.io/MovieAgent/) usulidan voqea va rakursni birga tanlash, [KupkaProd](https://github.com/Matticusnicholas/KupkaProd-Music-Video-Pipeline) usulidan tayanch kadrni solishtirish olindi. Uchalasini mavjud rejissyor va render jarayoni bajaradi.

## Yo‘nalishlar

| Yo‘nalish | Ssenariy va ko‘rinish | Til, ovoz va chaqiriq |
|---|---|---|
| HSK AI | Dars, serial, dalilli reklama. O‘quvchi muammosi, urinish, tuzatish va amaliy foyda. Faqat tekshirilgan ilova ekrani. | RU, TG va lotin UZ. Amaldagi kundalik va haftalik til tanlovi alohida. Mahalliy Hook Lab, ovoz, CTA Lab, serial va Threads yakuni saqlanadi. |
| SHOP | Haqiqiy SKU, litsenziyali rasm, foydalanish va xaridorga foyda. Narx videoga kiritilmaydi. 12 asosiy va 12 qo‘shimcha format. | RU va TG. UZ uchun yopiq F07 sinovi savdo kanalini ochmaydi. Ovozli yoki harakatli matn. TG uchun tasdiqlangan Puck yozuvi joriy matn va o‘lchangan so‘zlarga mos bo‘lsin. Izohga avtomatik javob, chegirma, mavjudlik va yetkazish faqat isbotlanganida. |
| PROFESSIONAL FORMAT | Mavjud Expert shaklida muammo, dalil, mashq va xulosa. Oson tushuniladigan sahna yoki obyektdagi o‘zgarish. | RU, TG va lotin UZ uchun alohida Expert profili va navbat. Savdo chaqirig‘i yo‘q. To‘xtatilgan til yoki cheklangan akkaunt uchun matn taklifi faqat qoralama. |

Jadval qamrovni ko‘rsatadi. Amal qilish paytida [tillar](../../../hsk-tu-vous/content/languages.json), [formatlar](../../../hsk-tu-vous/content/creative-formats.json), [kanallar](../../../hsk-tu-vous/content/publication-destinations.json), [haftalik qoida](../../../hsk-tu-vous/content/weekly-autopilot.json), [SHOP](../../../hsk-tu-vous/content/shop/channel-pacing.json) va tegishli ovoz profili qayta o‘qiladi. Sinov natijasini har bir til × format × platforma bo‘yicha alohida yozing. Ruxsat kutilayotgan satrni o‘tdi deb belgilamang.

## Serverda davom ettirish

- Cloudflare’dagi mavjud egaga bog‘langan MCP, Durable Object, D1 va yopiq R2 holatni boshqaradi. Yopiq paketni [GitHub Linux ijrochisi](cloud-delivery.md) chizadi. GitHub R2 ni bevosita kuzatadi. Railway loyihasi o‘chsa ham kutish yoki qayta ulash kerak emas. Tugallangan ish uchun ayni kirish, qayd va master xeshi mos bo‘lishi shart. Uning pulli starti bepul yo‘l uchun shart emas. Har vazifada bitta faol ijrochi, har postda bitta nashr yozuvchisi bo‘ladi. SHOP login yoki mijozlar bazasi ko‘chirilmaydi.
- Avval [oxirgi dalillarni](evidence.md) yangilang. Saqlangan xato so‘rov sababini to‘liq ko‘rsatmaydi. Keyingi ruxsatli tekshiruvda DNS, TLS, ulanish, xizmatning uyqudan chiqishi, HTTP javobi, imzo va vaqt chegaralarini alohida o‘lchang. Xatoni qisqa tur va davomiylik bilan saqlang. Identifikator, kalit, maxfiy URL yoki so‘rov tanasini hisobotga yozmang.
- Eski ishda to‘xtatish va holatni o‘qish so‘rovlari muvaffaqiyatli bo‘lgan. Uni takror yubormang. Hali ishlayotgan yoki javobi noma’lum ish bo‘lsa, saqlangan egasi, versiyasi, faol ijro huquqi va fayl qaydini solishtiring. Huquq tugagach yangi ijrochi eski yozuvchini rad etadi va tekshirilgan oxirgi bosqichdan davom etadi. Tarmoq uzilishiga qarab boshqa provayder tanlanmaydi.
- [Yopiq to‘plam tartibi](../../../hsk-tu-vous/cloud/private-runner-image/RAILWAY_PRIVATE_CONTEXT.md) bo‘yicha 137 faylli tarixiy manbani olti faylli solishtirish namunasidan ajrating. Yangi aniq commit uchun tasvirga kiruvchi fayllar, ishchi nusxadan tiklanadigan materiallar, shriftlar, Chromium, FFmpeg, Whisper va versiya xeshlarini tekshiring. Asl uchta HyperFrames loyihasining o‘z ijro yo‘lini saqlang. Ochiq CI sinovi sintetik manba oladi. Vakolatli render ishida yopiq material faqat tekshirilgan ijrochiga vaqtincha beriladi. Repo, ochiq jurnal va ochiq artefaktlarda qolmaydi.
- Sinov xarajatiga hisoblash, R2 saqlash va uzatish, ovoz, STT, model hamda qayta urinishlar kiradi. Tasdiqlangan limit, amaldagi kunlik ishga tushirish soni va qolgan summa oldindan o‘qiladi. Noma’lum sarf nolga tenglashtirilmaydi. Ruxsat bo‘lmasa masofaviy start yopiladi.
- Sinov avval yozuvsiz ishlaydi. Mac o‘chirilgach masofaviy mijoz ish yuboradi, ijrochi uziladi va boshqasi ishni tiklaydi. Yakunda mijozdan tasdiq talab qiluvchi bitta yopiq paket o‘qilsin. Shu vaqt ichida amaldagi taqvim, band joy va postlar o‘zgarmasin.
- O‘tishda avval eski yozuvchini to‘xtating, navbat va provayder holatini solishtiring, keyin bitta ijro huquqini o‘tkazing. Ortga qaytishda yangi yozuvchini to‘xtating, noma’lum natijani asl ID bilan tekshiring va eski yozuvchini eng so‘nggi tasdiqlangan holatdan tiklang. Noaniq post avtomatik qayta yaratilmaydi. Ochiq sinov bo‘lsa faqat o‘sha ishni to‘xtating.

## Avvalgi rejalar

[G — o‘sish va qabul](../unify-kantent-hsk-growth/tasks.md) va [C — bulutga ko‘chirish](../cloud-runtime-migration/tasks.md) o‘z talablarini saqlaydi. Quyida har bir ochiq bandning dalili uchun bitta mas’ul vazifa bor. Eski belgi faqat o‘sha bandning barcha sharti bajarilganda yangilanadi. Bir ish uchun ikkita topshiriq yoki jadval yaratilmaydi.

| Yangi vazifa | Ochiq bandlar | Tekshiriladigan natija |
|---|---|---|
| 2.4 | G4.3 G4.4 G4.5 C3.2 | Kadr, til, ovoz, telefon, eslash va formatlar jadvali |
| 3.2 | C0.2 C1.1 C1.2 C1.3 C2.1 | Hisob, xarajat, autentifikatsiya, ruxsatni bekor qilish, ishlab turgan versiya va Linux muhiti |
| 3.3 | C2.3 | Asl tarixiy namunaning mustaqil sifat va sarf solishtirishi |
| 3.4 | C2.2 C3.1 | Manba, fayllar, tiklash, real ekran va amaldagi vositalar |
| 3.5 | C4.1 C4.2 | Yagona navbat va Mac o‘chiq paytdagi yozuvsiz sinov |
| 4.1 | G1.5 G7.3 | Muammoli akkauntlar, postlar soni, PWA, Telegram va Android kirishi |
| 4.3 | C4.3 C4.4 | Nazoratli o‘tish, ortga qaytish va bir haftalik kuzatuv |
| 4.4 | G8.2 | Tasdiqlangan anonim savoldan tegishli til taklifigacha |
| 4.5 | G8.3 G9.5 | Sinovlar va uch loyiha natijasi |

## Natijani baholash

[Mavjud o‘lchovlar](../unify-kantent-hsk-growth/measurement.md) va [tajriba qoidalari](../../../hsk-tu-vous/content/experiments.json) ishlatiladi. Yangi mavzu, kirish, mazmun, kamera yoki montaj, uzunlik va yakun bo‘yicha farqlar alohida ko‘rsatiladi. Taqqoslanadigan postlar yetishmasa kuzatuv faqat savol tug‘diradi. Bitta sinovda bitta sabab o‘zgaradi. Avval yozilgan gipoteza, variantlar va o‘lchov oynasi saqlanadi. Foyda tasdiqlansa egaga ko‘rib chiqish uchun yuboriladi. Salbiy variant shu guruhda qayta taklif etilmaydi. Dalil yetishmasa amaldagi usul saqlanadi.

### Qaysi ma’lumot qaysi ishni boshqaradi

| Manba | Amal va dalil | Egasi |
|---|---|---|
| [Kunlik kuzatuv](../../../hsk-tu-vous/cloud/auth-worker/src/research.mjs) | Raqib, mavzu, bozor, ko‘p ko‘rilgan va tez o‘sayotgan videolardan havola, vaqt va sinaladigan g‘oya olinadi. Bir martalik ko‘rish soni trendni isbotlamaydi. Eskirgan manba belgilanadi. | 2.2, 3.4 |
| [Nashr reyestri va kuzatuvlar](../../../hsk-tu-vous/scripts/studio/results.mjs) | Haqiqiy post va uning o‘lchangan natijasi. Atom lentasi, Zernio media kvitansiyasi va band vaqt bu hisobga kirmaydi. | 4.6 |
| [Mahsulot eksporti](../unify-kantent-hsk-growth/measurement.md#mahsulot-eksporti-v1) | Faqat mahsulot tasdiqlagan daraja va davrda natija, sarf va qaytarish. | 4.4 |
| [Tahrir rejasi](../../../hsk-tu-vous/scripts/studio/editorial.mjs) va [server taklifi](../../../hsk-tu-vous/scripts/studio/research-brief.mjs) | Bir xil dalil va siyosat versiyasi bilan qaror hamda yangi qoralama. | 4.7 |
| [Sinov reyestri](../../../hsk-tu-vous/content/experiments.json) | Oldindan belgilangan guruh, bitta farq va keyingi mustaqil postlarda natija. | 4.5 |

### 4.6 · Muddatli yig‘ish va yo‘qolgan yozuvlar

1. Mavjud server jadvaliga [yig‘uvchi](../../../hsk-tu-vous/scripts/scenario.mjs) va [sinxronlash](../../../hsk-tu-vous/scripts/studio/learning-sync.mjs) imkoniyatlarini ulang. Mac’dagi fayl, qo‘lda buyruq yoki faqat yakshanbadagi agentga bog‘liqlikni bartaraf eting. Yangi nashr yozuvchisi ochilmaydi. Har urinishda oxirgi muvaffaqiyatli holat, navbatdagi o‘qish va xato saqlansin.
2. Platforma, akkaunt va haqiqiy post ID si orqali nashrni yagona media versiyasiga bog‘lang. [Dars va serial siyosati](../../../hsk-tu-vous/content/studio/scenario-policy.json) bo‘yicha 60–96 soat ichida 72 soatga eng yaqin kuzatuv tanlanadi. Boshqa formatlar o‘z qoidasi bo‘yicha baholanadi. Bir davr qayta o‘qilsa faqat bitta taqqoslanadigan natija qolsin.
3. O‘tkazilgan 44 yozuvni [kunlik tarix](../../../hsk-tu-vous/scripts/studio/timelines.mjs) orqali tekshiring. Faqat ishonchli vaqt va kelib chiqishi ma’lum qiymatni tiklang. Qolganlari uchun sabab saqlang. 58 ta boshqa turdagi yozuvni format bo‘yicha ajrating. Mos hisoblagichga yuboring yoki chiqarish sababini yozing. Umrbod jamini eski vaqtga yozmang.
4. Haqiqiy jadvaldan kamida bir kuzatuv davrini tekshiring. Kutilgan har bir haqiqiy postga bitta holat bering. O‘lchangan, vaqti kelmagan, kechikkan, tiklab bo‘lmaydigan, mosligi noaniq va doiradan tashqari yozuvlarni alohida sanang. Qamrov suratida o‘lchanganlar, maxrajida shu guruhda muddati kelgan mos postlar tursin. Indikatorlar bo‘yicha qamrov ham alohida chiqsin.
5. Vaqtinchalik xato, limit, uzilgan akkaunt, takroriy javob, kechikkan yangilanish va ijrochi almashishini sinang. Faqat zarur yozuvlarni cheklangan takror bilan tiklang. Yaroqli avvalgi kesim saqlansin. Yangilanmagan kanal g‘olib tanlamasin. Muddat xavf ostida bo‘lsa mas’ulga bitta aniq ogohlantirish bering.

### 4.4 · Marketing natijasi

Har biznesda maqsadni avval belgilang. Ko‘rish, ilk soniyalardan keyin qolish, o‘rtacha ko‘rilgan ulush, oxirigacha ko‘rish, saqlash, ulashish va bosish uchun manba, sana, maxraj va mavjudlikni yozing. Tugallanishni o‘rtacha tomosha vaqtidan chiqarmang.

- **HSK AI** uchun tasdiqlangan havola va kampaniyadan kirish, ro‘yxat, ilk dars, test, D7, ilk Pro va uzaytirishgacha manbani solishtiring. O‘quvchi soni o‘zicha yangi ro‘yxatni tasdiqlamaydi.
- **SHOP** uchun so‘rov, buyurtma, sotuv, qaytarish, tushum, qaytarilgan summa va tannarxni ajrating. Bir xil valyuta va davrda tasdiqlangan xarajatlar to‘liq bo‘lgandagina tegishli foyda yoki qaytimni hisoblang. Tannarx, kontent va reklama sarfini ikki marta ayirmang.
- **Professional** uchun tasdiqlangan Expert maqsadi, tomosha, saqlash, ulashish va mashq natijasi mavjud bo‘lsa uni ko‘rsating. Savdoni majburiy mezon qilmang.

Postga bog‘lanmagan profil va kampaniya summasi postlar orasida taqsimlanmaydi. Mavjud eksport yetishmasa bo‘shliqni mahsulot jamoasiga qaytaring. Yangi maydon faqat moslashtirilgan versiya va ikki tomon sinovi bilan olinadi. Yetishmagan son noma’lum qoladi. Kechikkan qaytarish eski reviziyani almashtirib, aynan tegishli xulosani qayta tekshirtiradi. Xom shaxsiy ma’lumot saqlanmaydi.

### 4.7 · Qarorning ssenariyga ta’siri

[Mahalliy reja](../../../hsk-tu-vous/scripts/studio/scenario.mjs), SHOP tahlili va server taklifida yo‘nalish, format, til, platforma, akkaunt, maqsad va o‘lchash davri mos bo‘lsin. Hozirgi serverdagi RU uchun yozilgan bitta kirish misoli va barcha topshiriqlar uchun YouTube tanlovi boshqa yo‘llarga dalil bermaydi. Faol manzilni amaldagi sozlamadan oling. Har bir guruh uchun quyidagilarni qayta ko‘rsata oling.

- Post va media versiyasi → kuzatuv va mahsulot reviziyasi → taxmin, dalil kuchi va qaror → eski va yangi ssenariy farqi → kalendar taklifi. Sinovda bitta o‘zgaruvchi tanlanadi. Keyingi nashr, oynasi va qaror 4.5 da shu yozuvga qaytadi.
- Bir xil kirishda mahalliy va server qarori mos tushsin. 8 juftlikning har birida mos signal, dalil kamligi va begona guruh signali tekshirilsin. Sintetik holatlar bilan haqiqiy kuzatuvni alohida yozing. Eskirgan yoki yetarli bo‘lmagan ma’lumotda matnni majburan almashtirmang.
- Ijobiy usul faqat tasdiqlangan doirasida saqlansin. Samarasiz variant dam olish davrida qaytmasin. [Siyosat](../../../hsk-tu-vous/content/studio/scenario-policy.json) kuchga kirish sanasi, muzlatilgan hafta, ovozli ishlar, brend, CTA, byudjet va band postlar himoyalansin. Erkin buyurtma alohida qoladi.
- Yakuniy hisobotda har biznesga bittadan satr ajrating. Maqsad, natija, o‘zgarish va keyingi qarorni ko‘rsating. Ichki dalilda kod versiyasi, sinovlar, vaqt, egasi sarflagan vaqt, tokenlar, xarajat va qamrov saqlansin.

#### Platforma uchun variant

Har bir tilning mustaqil ssenariysi o‘sha tildagi platformalar uchun asos bo‘ladi. Har platformaning tavsiyasi alohida hisoblanadi. Subtitr maydoni, texnik eksport, ruxsatli CTA va havola birinchi kundan o‘z kanaliga mos qoladi.

| Taqqoslanadigan natija | Keyingi qadam |
|---|---|
| Asosiy ssenariy barcha baholangan kanallarda maqsadga yetdi | Umumiy matnni saqlang. Qo‘shimcha ovoz yoki montaj buyurtma qilmang. |
| Bitta past natija, yetishmagan o‘lchov yoki nosoz havola | Sababni tekshiring. Ssenariyni ajratmang. |
| Bir xil mahalliy ssenariylar bir kanalda yaxshi, boshqasida takroran sust | Kuchli kanalni o‘z holida qoldiring. Faqat sust kanalda dalil ko‘rsatgan bitta omilni 4.5 bo‘yicha sinang. |
| Bir xil muammo barcha kanallarda takrorlandi | Avval umumiy syujet, taklif va auditoriya mosligini tekshiring. Bir xil tuzatishni alohida nusxalarda takrorlamang. |

Har platformani o‘z akkauntidagi o‘xshash postlar, oldindan tanlangan maqsad va teng kuzatuv davri bilan solishtiring. Mutlaq ko‘rishlar farqi yoki platformalar o‘rtachasi alohida variantga asos bo‘lmaydi. Amaldagi [ssenariy](../../../hsk-tu-vous/content/studio/scenario-policy.json) va [tajriba](../../../hsk-tu-vous/content/experiments.json) mezonlarini qo‘llang.

Masalan, TikTok’da tomoshabin boshidayoq chiqib ketsa, birinchi kadrni yoki kirish gapini alohida sinang. Keyinroq chiqib ketsa, o‘sha sahna ritmini tekshiring. Faqat shu kanalning keyingi natijasi foydani tasdiqlasa va sifat hamda sarf chegaralari saqlansa, variantni o‘sha yerda davom ettiring. Aks holda asosiy variantni saqlang.

## Haftalik xususiy video

3.10–3.11 uchun har bir yo‘nalish, til va UTC haftasi bitta ishga tegishli. Ssenariy yozilgach ayni hafta uchun o‘zgarmaydi. Matn va ovoz profili saqlangan ovozni aniqlaydi. Sahna o‘zgarsa qayta ishlash mumkin. Yangi haftada avvalgi matn takrorlansa ijodiy manbani yangilang. Instagram tavsiyasi faqat o‘z biznesi va tili uchun kirish yoki ritm sinoviga ta’sir qiladi. Natijani ko‘rish nashr huquqini bermaydi.
