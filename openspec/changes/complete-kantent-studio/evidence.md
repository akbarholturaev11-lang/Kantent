# 2026-12-28 · Qayta tekshirish dalillari

[Ijro navbati](tasks.md) · [Qamrov va bog‘lanishlar](design.md) · [Mahalliy sinov tartibi](../../../hsk-tu-vous/content/studio/README.md)

## Qaysi kod saqlandi

- Tekshirilgan `main` va `feat/shop-video-factory-20261228` bir xil `1cd60f3f` nuqtada edi. SHOP’ning mahalliy ishchi fayllaridan 24 format, RU va TG ssenariylari, sahna, dizayn, navbat, taklif va nashrdan oldingi tekshiruvlar olindi. Migratsiya raqami to‘qnashmasligi uchun `0014_shop_video_packs.sql` ishlatildi. Avtomatik o‘chirish yoqilmadi. Asl ishchi nusxa o‘z holida qoldi.
- `feat/kantent-studio-20261228` tarmog‘i [#156](https://github.com/akbarholturaev11-lang/Kantent/pull/156) dagi `9b4e09b3` hamda undan keyingi [#167](https://github.com/akbarholturaev11-lang/Kantent/pull/167) dagi `7ff2a341` ni o‘z ichiga oladi. Ikkinchisining to‘rtta CI tekshiruvi o‘tgan. Quyidagi mahalliy o‘zgarishlar uchun masofaviy CI hali tasdiqlanmagan.
- Avvalgi ikkita navbatning 13 ta bulut va 8 ta qabul bandi [bir marta bog‘landi](design.md#avvalgi-rejalar). Birinchi tahrirdagi reja tekshiruvi tiklashga, postdan taklifgacha namuna mahalliy qabulga qo‘shildi. Akkauntni tekshirish, mahalliy MCP va yozuvsiz nashr sinovidan keraksiz server bog‘liqliklari olib tashlandi.

## Serverda oxirgi ma’lum holat

Vaqt UTC bo‘yicha. Kantent Cloud qayta o‘qilganda `ok=true`, `executionEnabled=false`. Railway’da oxirgi ko‘rilgan xizmat uyquda, bitta nusxa, 2 CPU va 8 GB xotira. 13:49:22 dagi joylashtirishda commit ko‘rsatilmagan. Tayyorlangan tarixiy to‘plam 137 fayldan, alohida solishtirish namunasi olti fayldan iborat. Tayyorlash yozuvi yangi yuklashni tasdiqlamaydi.

| Vaqt | Dalil | Xulosa |
|---|---|---|
| 13:52–13:54 | Railway HTTP jurnalida start 200, stop 204 va status 200 | Oldingi xizmat sinovi tugagan. |
| 13:56–14:01 | Saqlangan holatda start bosqichida URLError, 66,44 s, renderRequested=false. Jurnalda 13:59:15 stop 204 va 13:59:38 status 200. Shu oraliqda start topilmadi. | Yangi render yuborilmagan. Uzilishning aniq sababi ochiq. |
| Mahalliy qayta sinov | Imzolangan Worker, Railway HTTP, D1/R2 va qayta ishga tushish sinovida 2 start, 2 stop va bitta yakuniy ish. Yopiq to‘plam tayyorlashning 5 sinovi o‘tdi. | Sintetik sinov. Haqiqiy Linux natijasi va Mac o‘chiq sinov qolgan. |

3.1 da [Railway tartibi](../../../hsk-tu-vous/cloud/private-runner-image/RAILWAY_PRIVATE_CONTEXT.md) bo‘yicha joylangan kod, haqiqiy hisob, qolgan urinish va xarajatni tasdiqlang. So‘ng ruxsat bo‘lsa ulanish va javob bosqichlarini vaqt bo‘yicha ajrating. Yangi haqiqiy start, xarajat, nashr yoki serverga o‘tish amalga oshirilmadi.

## Natijadan yangi ssenariygacha

Mahalliy yozuvlardan 45 tasdiqlangan post bo‘yicha 78 taklif hisoblandi. Birgina RU Expert Instagram taklifida kirish o‘zgardi. 15-dekabrdagi post uchun 27-dekabr kuzatuvida 267 ko‘rish, 81,8% o‘tkazib yuborish va o‘rtacha 13,44% tomosha ulushi qayd etilgan.

- Avvalgi kirish — «Знаешь тысячу слов, а говорить можешь?»
- Sinov taklifi — «Мне, пожалуйста…» Бариста ждёт, а слово «чай» осталось в меню.

Bu bitta postning jami kuzatuvi. Taqqoslash uchun teng muddatli guruhlar, ro‘yxatdan o‘tish va xarid ta’siri hali yo‘q. Boshqa tilga o‘zgartirish o‘tkazilmadi. Yangi videolar nashr qilinmadi.

## Nashr oldida ochiq masalalar

SHOP tasvirining xeshi va foydalanish huquqi tekshirildi. Narx va qoldiq eski suratdan olinmasin. HSK AI yuklash sahifasi 200 qaytardi, LakLak 403 qaytardi. HSK AI ichidagi kirish va SHOP xaridigacha sinov yakunlanmagan. Instagram’dagi SHOP, Facebook’dagi HSK AI va Akbarholturaev ulanishlari qayta tekshiruvni talab qiladi. Eski post, buyurtma, e’lon navbati va tasdiqlar o‘zgartirilmadi.

## Mahalliy qayta sinov · f615af5e

| Tekshiruv | O‘tdi | Xato | O‘tkazib yuborildi |
|---|---:|---:|---:|
| Asosiy Node, studiya va SHOP | 1112 | 0 | 0 |
| Ijrochi, integratsiya va server tasviri | 91 | 0 | 0 |
| Auth Worker va Workerd | 55 | 0 | 1 |
| Railway kontekstini tayyorlash, Python | 5 | 0 | 0 |

Linux uchun mahkamlangan HyperFrames muhiti Mac’da yo‘q. Shu sinov ochiq. Yetti alohida Railway va ovoz tekshiruvi umumiy testlarga kiradi va qayta sanalmadi. Lint, TypeScript, loyiha qoidalari va OpenSpec qat’iy tekshiruvlari o‘tdi. Ikki eski ovoz xatosi Mac’dagi ajratilgan ijrochi FFmpeg’ni topmagani bilan bog‘liq edi. Linux yo‘li saqlangan.

Qayta sinashda ikkala rakursning fayli bir xil chiqqani aniqlandi. Remotion avvalgi kompozitsiya parametrini qayta ishlatgan. Har suratning hisoblangan va uzatilgan parametrlari endi bir xil kadrga bog‘lanadi. Takror yoki yetishmagan rakurs rad etiladi. Xatoli urinish to‘xtatilib, dastlabki dalil saqlangan.

SHOP’da birinchi kadr rakursi o‘zgartirilganda 11/12 bo‘lak qayta ishlatildi. 15,565 soniyada boshqa fayl hosil bo‘ldi. Avvalgi rakursga qaytishda 12/12 bo‘lak qayta ishlatildi. 4,623 soniyada MP4 xeshi asl holatga qaytdi. Ovozning xeshi o‘zgarmadi. Kalendarni yozmasdan o‘qigan sinovda manba post va tavsiya etilgan kirish aynan RU Expert Instagram uchun mos keldi.

## Videolar

Vaqt faqat mahalliy renderga tegishli. Sinovlar qisman bir vaqtda bajarilgan. Tayanch suratlar alohida o‘lchandi. HSK AI va Expert uchun mavjud tasdiqlangan ovoz, SHOP uchun avval saqlangan bepul ovoz ishlatildi. Qayta sinovda yangi ovoz so‘rovi bo‘lmadi. Render provayderi uchun qo‘shimcha sarf 0 USD. Jami mehnat, elektr, oldingi generatsiya va server hisobining yakuniy narxi aniqlanmagan.

| Yo‘nalish · RU | Video | Rakurslar | Tayanch suratlar | Render | SRT | MP4 SHA-256 boshi |
|---|---:|---:|---:|---:|---:|---|
| hsk-ai | 26.07 s | 21 × 2 | 13.38 s | 138.34 s | 34 | `bdb400edc92b1d95` |
| shop | 18.30 s | 12 × 2 | 8.42 s | 102.03 s | 28 | `3fe216bd804002f7` |
| professional | 29.17 s | 23 × 2 | 22.21 s | 92.10 s | 54 | `14e159c85dde99e4` |

Barcha 56 bo‘lak bo‘sh keshdan tayyorlandi. 112 tayanch suratda har bir juftlikning xeshi farqli. 1080×1920, 30 fps fayllarning barchasi to‘liq dekodlandi. Video va ovoz xeshlari avvalgi tanlangan montajga mos. Ovoz bilan bir vaqtdagi korrelyatsiya 0,99988 dan yuqori. SRT matni va vaqti tekshirildi. Kadrlar jadvalida kafedagi tushunmovchilik, katak ichiga yozish va buyurtma paytida so‘zni eslay olmaslik ketma-ketligi ko‘rildi.

SHOP F07 maqsadi 22–34 s, amalda 18,30 s. Ovoz cho‘zilmadi. Telefon va quloqchinda tabiiy nutq, barcha tillarda mustaqil ko‘rik va egasining nashr tasdig‘i ochiq. Xususiy fayllar shu ishchi nusxada `hsk-tu-vous/review/studio/delivery/` ichida saqlangan. To‘liq xeshlar `technical.json` da, ssenariy `next-script.md` da. Git ichiga asl media qo‘shilmagan.
## 2026-12-29 · To‘liq ekranli sinov · a35c8b32

[Ijodiy xarita](creative-scope.md) va [texnik topshiriq](handoff.md) ishni bir-biriga aralashmay davom ettirish uchun ajratildi. OpenSpec’dagi ijro bandlari o‘z joyida. Asl ovoz va birinchi ko‘rik fayllari saqlandi. Ikkinchi ko‘rik materiallari mahalliy `hsk-tu-vous/review/studio/fullscreen/` ichida.

| Video | Soniyalar | Render vaqti | MP4 SHA-256 boshi |
|---|---:|---:|---|
| HSK AI | 26,07 | 132,61 s | `d8f54f3b56957612` |
| SHOP | 18,30 | 84,38 s | `637ccf6963c8b7e5` |
| PROFESSIONAL FORMAT | 29,17 | 94,05 s | `de1390d1dd7a8f51` |

To‘liq dekodlash, asl ovoz xeshi, subtitr vaqti, 56 kadrning ikki rakursi tekshirildi. 171 ta namunada sarlavha, replika va subtitrning brauzerdagi chegaralari xavfsiz maydon ichida qoldi. Bu hisobga mobil ilova ustidagi real ko‘rik kirmaydi. Kadrlar jadvali ko‘rildi. Avval Panda panjasi ko‘tarilgan holatda boshqa tayanch chizig‘i ishlatilgani uchun Expert sinovi to‘xtadi. To‘g‘ri tayanch tanlandi va qayta sinov o‘tdi.

[Liquid Glass](https://github.com/bilalgursen/liquid-glass) reyestrining 42 fayli mahalliy `review/studio/glass-check/` ga olindi. MIT litsenziyali prujina harakati replikaga ulandi. Personajlar loyiha manbasidan olingan. Og‘iz ochilishi asl ovoz kuchiga moslangan. Kamera yoki so‘z harakatini tasdiqlash uchun egasining ko‘rigi qolgan.

Asosiy 1 113 ta test, lint, TypeScript va sozlamalar tekshiruvi o‘tdi. 6 ta tilga xos qoralama va SHOP uchun 48 ta kirish varianti yangilandi. Kalendar taklifida avvalgi post bo‘yicha faqat RU Expert Instagram o‘zgardi. Videolarga avvalgi ovozlar ishlatildi. Yangi ssenariylar qoralama holida. Server holati bu bosqichda qayta sinovdan o‘tkazilmadi. Pulli xizmat va nashr bo‘lmadi.
