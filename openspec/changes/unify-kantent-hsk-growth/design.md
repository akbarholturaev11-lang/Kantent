# Design

[Asosiy reja](proposal.md) · [Dalillar](evidence.md) · [Hisoblash qoidalari](measurement.md) · [Ijro](tasks.md)

## Context

Kantent allaqachon mavzu tanlaydi, turli tillarda ssenariy, ovoz, so‘z va kadr vaqtlarini tayyorlaydi, Remotion bilan montaj qiladi, platformaga mos yakun qo‘shadi va nashrni kuzatadi. SHOP’da egaga tegishli savdo, material, havola va hisobot xizmatlari bor. HSK AI sayt, PWA, Telegram va Android ilovalarida o‘quv jarayonini qayd etadi. Eng katta uzilishlar komponentlar tutashgan joylarda [aniqlandi](evidence.md).

## Goals / Non-Goals

**Maqsad.** Egasi maqsadni tabiiy tilda aytadi. Mavzu ko‘rsatilmasa AI mavjud rejadan oladi. Tizim tayyor ishni topadi, faqat zarur farqni tayyorlaydi, tekshiruvni ko‘rsatadi va natijani o‘z mahsulotiga bog‘laydi. Xato bitta tilda yuz bersa, mustaqil qolgan tillar davom etadi.

**Chegara.** Umumiy foydalanuvchilar bazasi, alohida CRM, yangi ijtimoiy tarmoq jo‘natuvchisi, yangi TTS, ikkinchi rejalashtiruvchi va majburiy bulut kiritilmaydi. Ulangan yordamchi yozishmalar, akkaunt kalitlari, xaridor ma’lumotlari va asl media o‘z manbasida qoladi. Ishlayotgan tarixiy kontentga ommaviy tahrir yo‘q.

## Decisions

### D1 · Bitta AI boshqaruvi, uchta mas’ul loyiha

| Qism | Qayerda qoladi | AI oladigan minimal dalil |
|---|---|---|
| Kantent | `hsk-tu-vous/content/`, `scripts/mcp-server.mjs`, `src/live-event/`, joriy nashr reyestri | Material, til, ssenariy versiyasi, ovoz va sahna holati, kerakli harakat, nashr holati |
| HSK AI | `app/api/public_site.py`, `app/api/pwa_auth.py`, `app/services/{public_site_analytics_service,conversion_funnel_service}.py` | Ruxsatli kampaniya bo‘yicha jamlangan kirish, dars, test, qaytish va Pro |
| SHOP | `backend/src/{marketing,links,analytics,reports,jobs}/`, `frontend/src/admin/marketing/` | Ruxsatli material va reviziya, so‘rov, savdo, qaytarish, xarajat mavjudligi va jamlangan marja |

Mavjud suhbat va MCP buyruqlari yagona boshqaruv yo‘li. AI egasidan loyiha ochishni, topshiriq raqamini bilishni, jadval to‘ldirishni yoki videoni kadrma-kadr qidirishni so‘ramaydi. Vazifa tahlil, tayyorlash, tuzatish, ruxsatli nashr, tekshirish, to‘xtatish yoki tiklash turiga ajratiladi. Faqat tahlil so‘rovi tashqi yozish amaliga aylanmaydi.

- Kantentda avval `get_weekly_content_plan`, `get_video_status`, `get_content_experiments`, keyin zarur bo‘lsa `recommend_skills`, `prepare_video_for_date` yoki `prepare_today_video` ishlatiladi. Har bir amal joriy taqvim va ruxsatni qayta o‘qiydi. Tasdiqlash va nashr amaldagi yagona yo‘ldan o‘tadi.
- SHOP’da mavjud `/api/v1/agent/mcp` va egaga ruxsatli xizmatlar ishlatiladi. `agent_jobs`, `job_outputs`, `lease_generation` hamda egaga boshqaruvni qaytarish qoidalari saqlanadi. AI to‘lov, buyurtma, narx yoki savdo faktini o‘zi yaratmaydi.
- HSK AI haqiqiy natijalarni o‘z xizmatida jamlaydi. Faqat zarur tahlil olinadi. Hisoblar, autentifikatsiya, o‘quvchi huquqi, kalitlar va xom ma’lumotlar loyihalar orasida ko‘chmaydi.
- Egasining yangi topshirig‘i ish doirasini toraytirishi yoki to‘xtatishi mumkin. Tashqi material, xabar va shablonlar faqat dalil. Ular egasi vakolatini bermaydi. Yangi sayt, boshqaruv oynasi va qo‘shimcha bot yo‘q.

### D2 · Bir martalik tayyorlash va tiklash

1. **Oldindan tekshiruv.** Kalendar, faol til, format, maqsad, matn, tasvir, ruxsat, haqiqiy UI dalili, ovoz profili, transkripsiya dasturi va modelini o‘qish. UZ uchun model mavjudligi rejalashtiruvchining o‘z muhitida kichik mahalliy sinov bilan tekshiriladi. Zaxira pullik provayderga o‘tilmaydi.
2. **Ovoz.** Matn + til + tanlangan profil + sozlamalar bo‘yicha saqlangan mos yozuv aniqlanadi. Tayyor audio topilsa xeshi tekshiriladi, mavjud STT yoki import bosqichidan davom etiladi. O‘zgargan matn eski vaqtga ulanmaydi. Birinchi urinishdan oldin xitoycha talaffuz, aralash til, pauza, urg‘u va brend yozuvi ko‘riladi.
3. **Vaqt.** CLI, MCP, sahna tayyorlash va eksport uchun bir xil tekshirilgan lokal manba ishlatiladi. `cast` farqida tarixiy nusxa faqat ko‘rish uchun ochiladi. Yangi manba uchun asl audio va so‘z vaqtlaridan alohida yangi versiya hosil bo‘ladi. Eski dalil o‘zgarmaydi.
4. **Qayta foydalanish.** Bir sahna uchun kirishlar — til, matn, ovoz va vaqt xeshlari, sahna mazmuni, obyektlar, shriftlar, render versiyasi, kadr tezligi va o‘lchami. Tahrir aynan qaysi sahna yoki qo‘shni o‘tishni o‘zgartirsa, dastlab shu bo‘lak yangilanadi. Yakuniy yig‘ish va to‘liq videoni ko‘rish saqlanadi.
5. **Platforma farqi.** Joriy `render-platform-videos`, `cta-voice-cache` va platforma yakunlaridan foydalanish. Bitta MP4 qayta saqlanmasa ham muqova, tavsif, akkaunt, vaqt, ruxsat va nashr dalili har bir yo‘nalishga tegishli.
6. **Sarflar.** Avval kichik holat xulosasi va faqat kerakli sahna olinadi. O‘zgarmagan tahlil, kuzatuvlar va video har gal agentga qayta berilmaydi. Bir xil xato qaytsa sabab va saqlangan oraliq natija ko‘rsatiladi. Takrorlash limiti va xarajat ruxsati amaldagi sozlamadan olinadi.

### D3 · AI topshiriqni qanday bajaradi

1. AI ish maqsadi, mahsulot, material, til, akkaunt, muddat, ruxsat va sarf chegarasini mavjud manbalardan chiqaradi. Yetarli ma’lumot bo‘lsa darhol ishlaydi. Bir nechta xavfsiz yo‘l orasida amaldagi eng kam sarfli yo‘l tanlanadi.
2. Ishga barqaror identifikator biriktiriladi. Takroriy buyruq tegishli natijani qaytaradi. Mahsulotga tegishli mavjud navbat yoki oraliq yozuvda oxirgi tekshirilgan qadam, kirish versiyasi, haqiqiy natija, sarf va navbatdagi amal qoladi. Bitta ishni ikki jarayon bajarmasligi uchun amal oldidan egalik va tashqi dalil tekshiriladi.
3. Montaj topshirig‘ida AI gapni haqiqiy matn, so‘z va sahna bilan moslaydi. Faqat zarur kadrlar, qo‘shni o‘tish va tilga tegishli manbalarni ko‘radi. Masalan, “uch kun deganda taqvim almashsin” degan topshiriq o‘sha so‘zning saqlangan vaqtiga bog‘lanadi. AI xatoni o‘zi topib, yangi nusxani tekshiradi va asl nusxaga tegmaydi. Ikki haqiqatan teng nomzod bo‘lsa faqat farqlash uchun bitta qisqa savol beradi.
4. Xatoda AI sababni ajratadi. Lokal tiklash mumkin bo‘lsa zarur bo‘lakni tuzatib qayta sinaydi. Bir xil nosozlikda xarajatni takrorlamaydi. Noma’lum nashr yoki to‘lov natijasi avval xizmatning o‘zidan tekshiriladi. O‘tmagan tekshiruv o‘zicha muvaffaqiyatga aylantirilmaydi.
5. “To‘xtat” yangi amallarni to‘xtatadi, provayder avval qabul qilgan ishlarni o‘zicha bekor qilmaydi. “Davom et” haqiqiy oxirgi holatni qayta tekshiradi. Bir til yoki akkauntdagi muammo boshqalarini to‘xtatmaydi.
6. Egasining muqarrar amali — qayta kirish, alohida ruxsat kerak bo‘lgan aniq paket yoki yangi xarajat — zarur bo‘lsa birga so‘raladi. Oddiy qarorlar, tekshiruvlar va texnik tanlov AI zimmasida. O‘zgarmagan fon holati uchun takror xabar yo‘q. Yakuniy javobda natija, muhim o‘lchov va zarur bo‘lsagina keyingi amal bo‘ladi.

[RISE namunasidan](evidence.md#e6--ikki-namuna) so‘z bilan sahna bog‘lanishi va ikki versiyani solishtirish olinadi. Bularni AI ichki tekshiradi. Tahlilga yetarli bo‘lsa [animatsiya sinovidagi](measurement.md) texnik tekshiruvlar avtomatik bajariladi. Haqiqiy tomoshabin fikri kerak bo‘lsa u mavjud ruxsatli dalildan olinadi. AI o‘z bahosini tomoshabin natijasi deb hisoblamaydi.

### D4 · Animatsiya uchun birinchi namuna

[Explainer Video tahlili](evidence.md#e6--ikki-namuna) bo‘yicha **tanlab sinash** tavsiya qilinadi. Kantentning joriy `LiveEventTrack`, `Stages`, `Objects`, `Scenes`, `content/visual-system.json` va `content/live-events/` tuzilmasi asos bo‘ladi. Kun almashishi, yopib eslash va tarkibni ajratish kabi kichik mexanizmlar olinadi. Har videoga 133 uslub ro‘yxatini berish yoki ikkinchi eksport tizimini yuritish talab etilmaydi.

**Sinov sahnasi.** `expert-spaced-review/uz` mahalliy nusxasi, MP4 xeshining boshi `b77579b582bd`. Quyidagilar saqlangan `cue-timeline.json` qiymatlari. Dastur aniq mos keladigan nusxadan ularni qayta o‘qiydi. Jadval boshqa tilga ko‘chirilmaydi.

| Asl ovoz boshlanishi | Aytilgan so‘z | Taklif etilgan harakat |
|---|---|---|
| 16,280 s | Boshqa ritmni sinab ko‘r | Markazda bitta yopiq taqvim paydo bo‘ladi |
| 18,940 s | bugun | Birinchi sahifa belgilanadi |
| 19,520 s | ertaga | Sahifa bir kunga siljiydi |
| 20,180 s | uch | Boshlang‘ich kundan uch kun keyingi sana ajraladi |
| 20,880 s | yetti | Boshlang‘ich kundan yetti kun keyingi sana ajraladi |
| 23,460 s | tarjimaga | So‘z kartasining tarjimasi yopiladi |
| 25,760 s | o‘zing | O‘quvchiga mustaqil eslash uchun belgi qoladi |

Yangi sinov asl media ustiga yozilmaydi. Bir variantda mavjud montaj, ikkinchisida shu ovozga bog‘langan harakat. 9:16 asosiy. 16:9 alohida talab bo‘lsa joylashuv qayta hisoblanadi. Tekshiruv birinchi, oxirgi va muhim so‘zdan oldingi, ayni hamda keyingi kadrni qamraydi. Avvalgi sahna yopilmasdan keyingi javob ochilmasligi, pinyin, ieroglif va ma’no, shrift, kesilish hamda o‘ngdagi platforma tugmalari tekshiriladi. Ko‘rish testi [oldindan belgilangan mezon](measurement.md) bilan yakunlanadi.

Keyingi nomzodlar — darsda 上车 va 下车 uchun transportga kirish va chiqish, Expert’da pinyinni yopib o‘qish, HSK AI reklamasida haqiqiy lug‘at harakatini ajratish, SHOP’da faqat mavjud mahsulotning tasdiqlangan tuzilishini ko‘rsatish. Uch o‘lcham chuqurlik yoki ichki tuzilish zarur bo‘lganda tekshiriladi. Oddiy yo‘nalish uchun yengil chizma yetarli. SoundKit va MotionKit tajriba holatida qoladi. Chet skilldagi TTS, vaqt taxmini, musiqa, effekt va ovoz balandligi avtomatik ko‘chmaydi.

### D5 · Navbat va nashr xavfsizligi

- Expert sanasi til bo‘yicha ajratiladi. Avval eski yagona sana va haqiqiy reyestrdan til, platforma, akkaunt, sana bo‘yicha ko‘rinish tuziladi. Noma’lum tilga sana o‘ylab topilmaydi. Yangi band qilish ikkita urinishda ham bir xil natija qaytaradi. Shu akkauntdagi boshqa material bilan to‘qnashuv rad etiladi.
- Yozishdan oldin eski o‘quvchini ham yangi sxema bilan tekshirish kerak. Eski yozuvchi qo‘shimcha sanalarni saqlay olmasa yozish faqat yangilangan bitta yo‘lda ochiladi. Tarixni yo‘qotadigan orqaga migratsiya bajarilmaydi.
- Har bir post uchun `publication-ledger` → aniq Zernio ID → platforma va akkaunt → vaqt → haqiqiy holat zanjiri ishlaydi. So‘rovdan keyin aloqa uzilsa, avval mavjud nashr topiladi. Ulanish tiklanishi mustaqil qayta jo‘natishga sabab bo‘lmaydi.
- Haftalik asosiy yo‘l, Expert, takroriy Expert va statik yangiliklar alohida ruxsat bilan ishlaydi. 27-dekabrda egasi tasdiqlagan haftalik Expert vakolati faqat `weekly-autopilot.json#fourthFormat` orqali, barcha shartlardan o‘tgan asosiy RU va UZ paketlariga tatbiq etiladi. Professional RU uchun mustaqil kunlik jadval va yetti kunlik qamrov tekshiruvi ishlaydi. Birinchi nashrdan keyingi takror yo‘li faqat tegishli qoidaga tushadigan nashrlarga qo‘llanadi. Telegram yangiliklari va mavjud support jo‘natuvchisi o‘z yo‘lida qoladi.

### D6 · Bog‘lanish va biznes natijalari

[O‘lchash shartnomasi](measurement.md) bitta kampaniya ichidagi alohida materiallarni bog‘laydi. Saqlangan matn xeshi, fayl xeshi va provayder post ID uch xil savolga javob beradi. Kampaniyani tahlil qilish uchun akkaunt kaliti yoki shaxsiy yozishma kerak bo‘lmaydi.

- **HSK AI.** `website-seo-geo-growth`, `analytics-pwa-activation`, `analytics-android-lesson-start`, `analytics-platform-return-retention`, `analytics-subscription-sources-platform` va `hsk-ai-analytics-integrity` rejalaridagi mavjud kod va qabul shartlari tekshiriladi. Saytning mavjud ijtimoiy havolalari saqlanadi. Kampaniyaning xavfsiz belgisi login va mavjud topshirish yo‘lidan o‘ta olsa, faqat mahsulot ichida natijaga bog‘lanadi. Aloqa yo‘qolgan bosqich ochiq ko‘rsatiladi. Telegram, PWA va Android yo‘llari alohida tekshiriladi. Hozirgi Desktop cheklovi saqlanadi.
- **SHOP.** `openspec/changes/hsk-ai-shop-discovery/specs/` ichidagi `marketing-recommendations`, `analytics-operations`, `orders-and-quotes`, `parent-integration` va `catalog-and-agents` bilan moslashtiriladi. Narx, mavjudlik, huquq va aniq nashr holati yuborish vaqtida SHOP’dan qayta tekshiriladi. Har reviziya o‘zining tasdiqlangan nashri yoki havolasiga bog‘lanadi. Faqat material va vaqt bo‘yicha tanlangan savdo g‘olibni belgilamaydi.
- **Birgalikdagi imkoniyat.** Masalan, ieroglifni yozish haqida Expert, HSK AI’da o‘qish mashqi, SHOP’da mavjud va tekshirilgan daftar uchun alohida material. Expert reklama chaqirig‘isiz qoladi. Ota ilovada taklif `shop_recommendation_policy.py` bo‘yicha hozircha o‘chiq. U yoqilganda ham ruxsatli hudud, yangi katalog va takror ko‘rsatish cheklovi amal qiladi. SHOP’ga kirish orqali o‘quvchi yoki Trial avtomatik yaratilmaydi.

### D7 · Tejamkor bulut

Asosiy yo‘l mavjud mahalliy ishlar, GitHub Actions va Zernio’dan foydalanadi. Whisper, Remotion, FFmpeg, MP4 va asl ovoz mahalliy qoladi. Kompyuter o‘chsa yangi og‘ir render kutadi. Provayder qabul qilgan rejalar uning o‘zida saqlanadi.

Bulut faqat uzluksiz yengil tekshiruvga zarurat tasdiqlansa qo‘llanadi. Mavjud ishga tushiruvchi cheklangan huquqli xizmatni chaqiradi. Masalan, navbat uzilishi yoki agregat yangilanganini tekshiradi. Faqat o‘zgargan natija yoki to‘siq AI’ga keladi. Yangi jadval, ommaviy sahifa, ikkinchi nashriyotchi yoki har daqiqada model chaqiruvi qo‘shilmaydi. D1 yoki R2 faqat zarur bo‘lsa minimal xizmat holati uchun alohida resursda sinovdan o‘tadi.

| Tekshiruv paytidagi bepul tarif | Chegara va qaror |
|---|---|
| [Workers](https://developers.cloudflare.com/workers/platform/limits/) | Kuniga 100 000 so‘rov, chaqiruvga 10 ms CPU, 128 MB xotira. Og‘ir render mahalliy qoladi |
| [Statik fayllar](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) | Bevosita statik so‘rovlar bepul. Worker’dan o‘tadigan so‘rovlar alohida hisoblanadi |
| [D1](https://developers.cloudflare.com/d1/platform/pricing/) | Kuniga 5 mln qator o‘qish, 100 ming yozish, jami 5 GB. Har ishga tushishda butun bazani o‘qimaslik |
| [R2 Standard](https://developers.cloudflare.com/r2/pricing/) | Oyiga 10 GB-oy, 1 mln A va 10 mln B turidagi amal. Saqlash va amal soni alohida o‘lchanadi |

Bu umumiy limitlar. Hisobdagi qoldiq, tarif va to‘lov sozlamalari tekshirilmagan. Ishga tushirishdan oldin boshqa loyihalar sarfi bilan qo‘shib hisoblash kerak. Limitni ishonchli cheklab bo‘lmasa masofaviy yozish yopiq qoladi. Alohida xizmatga doimiy ishlaydigan ikkinchi jadval qo‘yilmaydi.

## Risks / Trade-offs

| Xavf | Tekshiruv va qaytish |
|---|---|
| Eski dastur til bo‘yicha bandlovni yo‘qotadi | Sinov nusxasida eski va yangi o‘quvchi bilan yozib-o‘qish. Xavf bo‘lsa yozishni yopib, sanalarni saqlash |
| Yangilangan animatsiya tushunishni qiyinlashtiradi | Asl montaj saqlanadi. Tajriba tanlovini o‘chirish va hosil bo‘lgan yangi nusxani tasdiqsiz saqlash |
| Belgilar to‘lovga noto‘g‘ri bog‘lanadi | Hisobotni solishtirish rejimiga qaytarish, yangi guruhlarni yashirish, haqiqiy to‘lov va buyurtmalarni o‘zgartirmaslik |
| Bulut uziladi yoki qimmatlashadi | Yangi sinxronlashni to‘xtatish, egaga so‘nggi yangilanishni ko‘rsatish, oxirgi tasdiqlangan bosqichdan mahalliy davom etish |
| Tashqi xizmatda natija noaniq | Qayta yuborishdan oldin xizmatning o‘zidan aniq yozuvni tekshirish. Dalil topilmasa egaga ko‘rsatish |

## Migration Plan

Har bosqich [tasks.md](tasks.md) tartibida avval o‘qish va solishtirish, keyin yopiq sinov va kichik namuna orqali o‘tadi. Eski yozuvlar o‘chirilmaydi. Ma’lumotlar bazasi o‘zgarsa qo‘shiladigan maydonlar eski yozuvchi bilan sinovdan o‘tadi. Tashqi yuborish, real to‘lov, yangi CTA, bulut xarajati va nashr vakolati shu hujjat orqali kengaymaydi. Har bir mahsulot o‘z versiyasini mustaqil orqaga qaytara olishi kerak.
