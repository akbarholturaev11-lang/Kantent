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
| SHOP | Haqiqiy SKU, litsenziyali rasm, foydalanish va xaridorga foyda. Narx videoga kiritilmaydi. 12 asosiy va 12 qo‘shimcha format. | RU va TG. Ovozli yoki harakatli matn. SHOP TG ovoziga alohida ruxsat kerak. Izohga avtomatik javob, chegirma, mavjudlik va yetkazish faqat isbotlanganida. |
| PROFESSIONAL FORMAT | Mavjud Expert shaklida muammo, dalil, mashq va xulosa. Oson tushuniladigan sahna yoki obyektdagi o‘zgarish. | RU, TG va lotin UZ uchun alohida Expert profili va navbat. Savdo chaqirig‘i yo‘q. To‘xtatilgan til yoki cheklangan akkaunt uchun matn taklifi faqat qoralama. |

Jadval qamrovni ko‘rsatadi. Amal qilish paytida [tillar](../../../hsk-tu-vous/content/languages.json), [formatlar](../../../hsk-tu-vous/content/creative-formats.json), [kanallar](../../../hsk-tu-vous/content/publication-destinations.json), [haftalik qoida](../../../hsk-tu-vous/content/weekly-autopilot.json), [SHOP](../../../hsk-tu-vous/content/shop/channel-pacing.json) va tegishli ovoz profili qayta o‘qiladi. Sinov natijasini har bir til × format × platforma bo‘yicha alohida yozing. Ruxsat kutilayotgan satrni o‘tdi deb belgilamang.

## Serverda davom ettirish

- Cloudflare’dagi mavjud egaga bog‘langan MCP, Durable Object, D1 va yopiq R2 holatni boshqaradi. Railway faqat izolyatsiyalangan hisoblashni bajaradi. Cloudflare Container zaxira bo‘lishi mumkin. Bir vaqtda bitta ijrochi va bitta nashr yozuvchisi ishlaydi. SHOP login yoki mijozlar bazasi ko‘chirilmaydi.
- Avval [oxirgi dalillarni](evidence.md) yangilang. Saqlangan xato so‘rov sababini to‘liq ko‘rsatmaydi. Keyingi ruxsatli tekshiruvda DNS, TLS, ulanish, xizmatning uyqudan chiqishi, HTTP javobi, imzo va vaqt chegaralarini alohida o‘lchang. Xatoni qisqa tur va davomiylik bilan saqlang. Identifikator, kalit, maxfiy URL yoki so‘rov tanasini hisobotga yozmang.
- Eski ishda to‘xtatish va holatni o‘qish so‘rovlari muvaffaqiyatli bo‘lgan. Uni takror yubormang. Hali ishlayotgan yoki javobi noma’lum ish bo‘lsa, saqlangan egasi, versiyasi, faol ijro huquqi va fayl qaydini solishtiring. Huquq tugagach yangi ijrochi eski yozuvchini rad etadi va tekshirilgan oxirgi bosqichdan davom etadi. Tarmoq uzilishiga qarab boshqa provayder tanlanmaydi.
- [Yopiq to‘plam tartibi](../../../hsk-tu-vous/cloud/private-runner-image/RAILWAY_PRIVATE_CONTEXT.md) bo‘yicha 137 faylli tarixiy manbani olti faylli solishtirish namunasidan ajrating. Yangi aniq commit uchun tasvirga kiruvchi fayllar, ishchi nusxadan tiklanadigan materiallar, shriftlar, Chromium, FFmpeg, Whisper va versiya xeshlarini tekshiring. Asl uchta HyperFrames loyihasining o‘z ijro yo‘lini saqlang. Ochiq CI’ga haqiqiy tasvir yoki ovoz yuborilmaydi.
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
