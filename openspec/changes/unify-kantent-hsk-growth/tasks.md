# Ijro navbati

[Asosiy reja](proposal.md) · [Qarorlar](design.md) · [Dalillar](evidence.md) · [O‘lchovlar](measurement.md)

**Ijro AI zimmasida.** Egasi bitta topshiriq beradi. AI navbatdagi ochiq bandlarni o‘zi tanlaydi, oldingi dalilni tekshiradi, bajaradi va sinaydi. Vazifalar ro‘yxatini egasi yuritmaydi. AI shu band yoniga repozitoriy, commit, sinov va natijani qayd etadi. Bir bosqichdan keyingisiga o‘tish uchun odatiy tasdiq so‘ralmaydi. Amaldagi maxsus ruxsat talabi saqlanadi.

**Ketma-ketlik.** Avval 1–2, so‘ng 3–4 va 5. 6 va 7 alohida ishlaydi. 8 mahsulotlar natijalaridan foydalanadi. 9 da bulut zarurati baholanadi. Faqat dalili yetarli bandlar yopiladi.

**28-dekabr holati.** Qolgan 17 banddan 9 tasi yopildi: jami 46/54. Egasi ruxsati bilan [Kantent #130](https://github.com/akbarholturaev11-lang/Kantent/pull/130) `d9ff27ccf264`, [SHOP #29](https://github.com/akbarholturaev11-lang/HSK-AI-SHOP/pull/29) `34dcfba04f8e` va [HSK AI #543](https://github.com/akbarholturaev11-lang/HSK-AI-Bot/pull/543) `5b058a1cac6f` orqali main’ga birlashtirildi. Kantent birlashgan daraxtida 1 034 test va haqiqiy MCP, SHOP’da to‘liq main CI, avtomatik release va 10 ta funksional test o‘tdi. HSK AI joriy main bilan yangilangach majburiy analytics CI yashil bo‘ldi; birlashgan kodda SQLite/PostgreSQL bilan 32 ta, aynan main commitida kampaniyaning 4 ta testi o‘tdi. SHOP va HSK AI yangi server versiyalari chiqarilgani tekshirildi. Pullik ovozli ko‘rik va yangi media nashri bajarilmadi. Aloqasiz UI tekshiruvlari kutilmadi. Akkauntni qayta ulash, inson ko‘rigi, haqiqiy client kirishi, aniq savol, muddatli tajriba va sababiy biznes dalili bilan bog‘liq 8 band ochiq.

## 1. Holatni qayta tekshirish

**Kantent · P0 · [AI boshqaruvi](specs/ai-control/spec.md) va [nashr talablari](specs/publication-reliability/spec.md) · [E1–E2](evidence.md)**

- [x] 1.1 Uch loyihaning joriy asosiy commitlari, ochiq PR va rejalarini solishtirish. Eski dalildan so‘ng tuzatilgan ishlarni ajratish. Mahalliy tugallanmagan o‘zgarishlarni saqlash.
- [x] 1.2 Mavjud suhbat va MCP orqali maqsad, amal, doira, ruxsat, xarajat chegarasi va to‘xtash shartini ajratish. “Haftani tayyorla”, “Faqat tahlil qil”, “SHOP’ni tekshir”, “UZ’ni to‘xtat” va “Davom et” topshiriqlarini sinash.
- [x] 1.3 Ish holatini saqlash, qayta chaqiriqni tanish, eskirgan bajaruvchini to‘xtatish va uzilishdan tiklashni tekshirish. Tashqi matn orqali topshiriqni o‘zgartirishni rad etish.
- [x] 1.4 Zernio’dan faqat o‘qish orqali ulanishlar va joriy hafta rejasini yangilash. Tarixiy yozuvlar va haftalik rejani vaqt chegarasi bilan ajratish. Boshqa haftada eski sonlarni majburan qo‘llamaslik.
- [ ] 1.5 Egaga faqat muammoli akkaunt, ta’sirlangan postlar soni va keyingi amalni ko‘rsatish. Egasi Meta orqali qayta ulangach holatni tekshirish. Ta’sirlangan ulanishlar va reja bo‘yicha yangi natijani qayd qilish.
- [x] 1.6 Allaqachon yangilangan TikTok yozuvini qayta yozmaslik. Qolganlarini provayderdagi asl ID bilan tekshirish. Ruxsatli Feedback yo‘lida reyestrni moslashtirish. Noma’lum va xato holatdagi yozuvlarni qayta yubormaslik.
- [x] 1.7 Ulanish yo‘q, reja o‘zgargan, so‘rovdan keyin aloqa uzilgan, ikki marta ishga tushgan va allaqachon e’lon qilingan holatlar bilan takrorlanishga qarshi sinov o‘tkazish.

**Kantent `5aeb1435bdee`** · `ai-control.test`, `publication-batch`, `publication-ledger` va haqiqiy MCP chaqiriqlari o‘tdi. UZ pauza, boshqa tillar, davom, eski ijrochi va takroriy topshiriq sinaldi. Zernio javoblari asl ID bilan faqat o‘qildi. Oldingi xato va kutilayotgan yozuvlar uchun yangi nashr yaratilmadi. 1.5 qayta ulanishdan keyingi tekshiruvni kutmoqda. 1.6 dagi eski yozuvlar asl ID bilan o‘qildi. Ushbu PR reyestrni o‘zgartirmadi. Uni faqat vakolatli Feedback jarayoni moslashtiradi.

**Kantent `32815e858c62`** · Uchta eski UZ yozuvi asl Zernio ID va mos akkaunt bilan qayta o‘qildi. Barchasi haqiqatda chiqqan. Amaldagi Feedback agentining `e1d778c0` commitidagi batafsil reyestr va native ID lar saqlandi. Ikkita eski Facebook xatosi ham qayta tasdiqlandi. Ular qayta yuborilmadi. Video, ovoz, tasdiq va manba xeshlari o‘zgarmadi. Yangi post 0.

**Chiqish sharti.** Har bir tekshirilgan postning aniq holati yoki ochiq sababi bor. Yangi dublikat 0. Ulanish tiklanmagan joyda yuborish yopiq.

## 2. Tayyorlash va nashr ishonchliligi

**Kantent · P0 · [Nashr](specs/publication-reliability/spec.md) va [ko‘rik](specs/content-review/spec.md) · [E2, E3, E7](evidence.md)**

- [x] 2.1 27-dekabrda qolgan ikki xatoni joriy kodda qayta tekshirish. `content-schedule.test.mjs` uchun tarixiy misolni yangi matn qoidasidan ajratish. Hozirgi takror so‘zni rad etadigan salbiy testni saqlash.
- [x] 2.2 #129 da qo‘shilgan Expert testlari va `professional-coverage` tekshiruvini qayta ishlatish. Ikkala mustaqil akkauntning 7 kunlik qamrovida faqat haqiqiy bo‘shliqni ajratish. Faol tilda yetishmagan fayl xato bo‘lsin, pauzadagi tilda sun’iy nusxa talab qilinmasin.
- [x] 2.3 `codex-soundkit-test.test.mjs` da haqiqiy tayyor RU manbasini tekshirish. Rad etishni alohida tayyor bo‘lmagan misolda sinash. Boshlanish, yakun va mos kelmaydigan sahnalar sukuti saqlansin.
- [x] 2.4 Rejalashtiruvchi va terminalning alohida muhitlarida Whisper dasturi, model va o‘qish imkonini yangi TTS’dan oldin tekshirish. Model yo‘q va saqlangan ovoz bor holatlarda yangi provayder chaqiruvi 0 bo‘lsin.
- [x] 2.5 15 tafovutni `cast`, matn, vaqt va audio xeshiga ajratish. Tarixiy nusxalarni o‘zgarishsiz saqlash. Yangi paket uchun CLI, MCP va sahna hisobida aynan bir manbani ishlatish hamda buzilganini rad etish.
- [x] 2.6 `weekly-autopilot.json#fourthFormat`, oxirgi egasi qarori, `AGENTS.md`, `WORKFLOW.md`, `publication-batch` va `expert-publication` ni yo‘l kesimida solishtirish. Aniq vakolatga asoslanib ziddiyatni birgalikda tuzatish. Noaniq joyda egasiga faqat bitta aniq qarorni chiqarish.
- [x] 2.7 Expert bandlovini til kesimiga ajratish. Eski bitta sana, aniq reyestr va yangi til sanalarini saqlaydigan o‘tish tartibini sinash. Eski yozuvchi, ikki parallel urinish, akkaunt to‘qnashuvi, vaqt zonasi va pauza sinovlarini qo‘shish.
- [x] 2.8 To‘rtta ushlangan UZ Expert uchun yangilangan navbatni yubormasdan hisoblash. Band tarix saqlanishini, yangi reja mosligini, mustaqil Professional RU va bog‘liq takroriy nashr yo‘llari aralashmasligini tekshirish.
- [x] 2.9 [E7](evidence.md) dagi barcha Kantent tekshiruvlarini toza muhitda qaytarish. Oldingi xatolarni yashirmaslik, aniq yangi commit CI natijasini qayd etish.

**Kantent `5aeb1435bdee`** · Toza Node 22 muhitida 999/999. `lint`, `check:consistency`, `content:experiments -- --check`, tayyor material 7/7 va mustaqil Professional 14/14 o‘tdi. `ai-media-audit` eski 35 paketdan 15 tasida faqat `cast` farqini aniqladi. To‘rtta UZ Expert uchun 29-dekabr – 1-yanvar kunlari faqat taklif. Qo‘shimcha ikki nomzodda media tekshiruvi zarur. Whisper mahalliy va toza muhitda topildi, haqiqiy rejalashtiruvchi hali kuzatilmadi. Dastlabki tekshiruvda Expert ruxsatlari o‘rtasidagi farq topildi. Yakuniy qaror va parallel sinov quyida.

**CI · `4e795b248464`** · [PR #130](https://github.com/akbarholturaev11-lang/Kantent/pull/130) da 5 ta tekshiruv o‘tdi. Pullik ovozli ko‘rik alohida shart bilan ishlaydi va ishga tushmadi. `c90d62cb` qo‘shilgach 1 014/1 014 lokal test, lint va izchillik tekshiruvi o‘tdi.

**Kantent `b8608a59adf9`** · 27-dekabr qarori `weekly-autopilot.json#fourthFormat` da. Faqat Hafta Rejachisi tayyorlagan asosiy RU va UZ Expert paketlari barcha tekshiruvlar, aniq til bandlovi va yangi akkaunt dalilidan so‘ng rejalanadi. TJ, qo‘shimcha va qo‘lda yuborish yo‘llari bundan mustasno. RU va UZ sun’iy sinovi, alohida nusxadagi haqiqiy UZ media bilan sinov akkaunti, uchta parallel CLI taklifi va eski yozuvchi tekshirildi. Paket o‘zgarishi, pauza, eskirgan dalil va band vaqt rad etildi. Tashqi yuborish 0. Haqiqiy haftalik ijro hali kuzatilmadi.

**Kantent `5663f54f`** · `voice-runtime` terminal, toza muhit, haqiqiy MCP va bir martalik macOS launchd jarayonida tekshirildi. 574 041 195 baytli mavjud Whisper modeli yuklandi va saqlangan audiodan vaqtli 16 so‘z qaytdi. Vaqtinchalik tizim vazifasi olib tashlandi. Bo‘sh, yo‘q yoki ishlamaydigan lokal STT sinovida UZ yangi TTS’dan oldin bloklandi. `voice-take-guard` saqlangan ovozni qayta sotib olmaslikni tekshiradi. Bu dalil so‘zlarni avtomatik ma’qullamaydi va amaldagi haftalik agent ishga tushgani sifatida berilmaydi.

**Chiqish sharti.** Testlar yashirilmagan va yashil, noma’lum huquq bilan yuborish 0, tasdiqlangan media xeshlari o‘zgarmagan. Quyidagi ko‘rik ishlari faqat o‘qish rejimida oldinroq sinab ko‘rilishi mumkin.

## 3. AI orqali montaj va avtomatik nazorat

**Kantent · P1 · [Ko‘rik](specs/content-review/spec.md) va [tejamkorlik](specs/production-efficiency/spec.md) · [D2–D3](design.md)**

- [x] 3.1 AI ikki mos to‘plamda egasining faol vaqti, savollar soni, kutish, token, ovoz, render, xato va sarfni avtomatik qayd etsin. Yetishmagan qiymatlar noma’lum qolsin.
- [x] 3.2 Tabiiy tildagi topshiriqdan joriy material, til, versiya, so‘z va sahnani topish. “Bugun degan joyni o‘zgartir” sinovida egadan vaqt yoki fayl nomi talab qilinmasin.
- [x] 3.3 Haqiqiy hodisa, uning oldi va keyingi kadrlarini avtomatik ajratish. AI matn, ma’no, vaqt, kesilish va ovozdagi muammoni aniqlasin. Aniq bo‘lmagan tekshiruv o‘tgan deb belgilanmasin.
- [x] 3.4 Faqat o‘zgargan sahna, qo‘shni o‘tish, muqova yoki CTA’ni tuzatish. Avvalgi nusxa bilan solishtirish va yakuniy faylni qayta tekshirish. O‘zgarishlar tasdiqlangan nusxani buzmasin.
- [x] 3.5 Bir xil so‘rov, faqat muqova o‘zgarishi, yangi shrift, vaqt, tasvir va buzilgan kesh misollarida takror ishlovni sanash. Mos ovoz, asosiy video va bir xil MP4 qayta ishlab chiqarilmasin.
- [x] 3.6 MCP faqat kerakli sahna, farq va sababni olsin. Holat o‘zgarmasa model chaqirilmasin. Bir xil xatoda pullik takror to‘xtasin.
- [x] 3.7 Oddiy ruxsatli haftani bitta topshiriq bilan yuborishsiz sinash. Bir til uzilishi, qayta boshlash, egasining pauzasi va ikki marta bir xil topshiriq holatlarini tekshirish.

**Kantent `87f485cc34d4`** · Haqiqiy UZ yozuvida «bugun» 1,20 va 18,94 soniyada uchraydi. `takeaway` aniq bo‘lganda MCP va CLI 568-kadrni tanladi. 487–489 va 567–569 kadrlar ikkita o‘lchamda olindi. Navbatdagi tekshiruv avvalgi xeshli fayllardan foydalandi. Toza muhitda 1 004/1 004. 21 ta nazorat paketida pauza, davom va takror sinovida jo‘natish 0. Faol vaqt, real token, mazmun va tabiiylik to‘liq tasdiqlanmagan.

**Chegaralangan tahrir · `a38a4bdd9ed4`** · `expert-spaced-review/uz` misolida ikki bog‘liq voqea va chiqish o‘tishi alohida chizildi. Asl videodan boshqa kadrlar olindi. Yakuniy H.264, AAC, BT.709 va kadr soni FFprobe orqali, ovoz oqimi xesh orqali tekshirildi. Bu faqat ko‘rik nusxasi.

**Kantent `85367edf447d`** · `expert-mp4-smoke` RU, TJ, UZ uchun 120 kadrdan 3 ta sun’iy master va jami 11 ta eksportni FFprobe bilan tekshirdi. Bir xil va faqat muqovasi o‘zgargan 6 takroriy urinishda brauzer renderi 0. `ai-render-cache.test` shrift, vaqt, rasm, ovoz, dastur, buzilgan fayl va tasdiqlangan paketni ajratdi. Bu faqat yangi xesh yozilgan, tekshiruvdagi live-event paketiga tegishli. Muqova va ruxsat qayta tekshiriladi. Saqlangan 35 asl paketda ovoz va video xeshlari o‘zgarmadi.

**Kantent `5663f54f`** · UZ Expert uchun bir xil profil va 35–40 soniya guruhidagi ikki saqlangan paket ko‘rigi avtomatik o‘lchandi. Egasi vaqti, savol va token kabi kuzatilmagan qiymatlar null. Haqiqiy provayder javobidagi token, kesh va kredit maydonlari yig‘iladi. PCM va javob bermagan provayder qiymati taxmin qilinmaydi. Amaldagi MCP 487–489 va 567–569 kadrlarni topdi. Bir xil dalil qayta kelganda qisqa unchanged javobi va `requiresModelReview=false` qaytdi. Alohida AI ko‘rigida asl sarlavha javoblarni oldindan ochishi, sinov taqvimi esa ularni nutq tartibida ko‘rsatishi tekshirildi. Tabiiylik va inson ko‘rigi alohida ochiq. MCP’dagi ikki bir xil xato bergan pullik ovoz bosqichidan keyin uchinchi o‘zgarmagan chaqiriq to‘xtaydi. Manba, ovoz profili, saqlangan egasi tekshiruvi yoki kod tuzatilgach qayta ishlashi sinovdan o‘tdi. Tejash foizi yoki biznes o‘sishi hisoblanmadi.

**Chiqish sharti.** Odatiy ishda texnik savol 0, qo‘lda fayl qidirish 0. Bir xil kirishda takror generatsiya 0. AI faqat natija yoki hal qilinishi zarur to‘siqni qaytaradi.

## 4. Tushuntiruvchi animatsiya va ovoz

**Kantent · P1 · [Animatsiya](specs/explanatory-motion/spec.md) · [D4](design.md) · [E6](evidence.md)**

- [x] 4.1 `explainer-video` dan kerakli harakat, matn kesilishi va to‘qnashuv usullarini tanlash. Litsenziya, manba versiyasi va tashqi so‘rovlarni tekshirish. Joriy Remotion sahnalarida mavjud imkoniyatni avval ishlatish.
- [x] 4.2 `expert-spaced-review/uz` ning saqlangan xeshi va so‘z vaqtlarini solishtirish. Alohida ko‘rikda mavjud variant va taqvim hamda tarjimasi yopiladigan karta variantini ayni ovoz bilan tayyorlash.
- [ ] 4.3 Har muhim so‘zdan oldin, ayni va keyingi kadrni tekshirish. 9:16 matni, xavfsiz maydon, ertaroq ochilgan javob, takror hodisa, til va o‘tishlarni inson ko‘rigi bilan baholash.
- [ ] 4.4 RU, TJ va UZ uchun faol formatlarda mos namunalar olish. Ovoz yo‘li, miks, cho‘qqi va tabiiylikni telefonda va quloqchinda tekshirish. Ovoz balandligini til bo‘yicha ko‘r-ko‘rona o‘zgartirmaslik.
- [ ] 4.5 [A sinovi](measurement.md) orqali mustaqil eslash, xato, tahrir va render vaqtini solishtirish. Foyda yetarli bo‘lsa yo‘nalish va pinyinni yopish namunalari, so‘ng ruxsatli mahsulot namoyishini sinash.

**Kantent `a38a4bdd9ed4`** · `explainer-video` ning `e01d8419` nusxasida MIT tekshirildi. Yangi paket, ovoz yoki tashqi xizmat ishlatilmadi. `node scripts/ai-recall.mjs` ayni so‘z va voqealardan 488, 568, 586, 605, 626, 704 va 773-kadrlarni topdi. 1 037 kadrli faylning 325 kadri uchun Remotion ishladi. Audio paketlari aynan teng, ikkala variantning 31 nuqtasida to‘liq va telefon o‘lchamli kadrlar olindi. Qayta chaqiriq tayyor faylni ishlatdi. 1 016/1 016 test. Inson ko‘rigi, qurilmada eshitish va mustaqil eslash sinovisiz asl variant saqlanadi.

**Chiqish sharti.** Yangi ovoz 0, muhim ma’no yoki vaqt xatosi 0. Tushunish bo‘yicha dalil bo‘lmasa asl montaj saqlanadi. Sinov versiyasi avtomatik e’lon qilinmaydi.

## 5. Bir mavzudan natijagacha

**Kantent + SHOP + HSK AI · P1 · [Bog‘lanish](specs/campaign-attribution/spec.md) · [D6](design.md)**

- [x] 5.1 Mavjud `contentIdentity`, post ID, material reviziyasi, havola va kampaniya orasidagi munosabatlarni misollar bilan hujjatlashtirish. Versiyalangan kichik, shaxssiz jamlanma sxemasi va rad etiladigan maydonlar ro‘yxatini tuzish.
- [x] 5.2 Bitta nazorat kampaniyasida yagona post, umumiy profil, ikki akkauntdagi bir MP4, yo‘qolgan belgi, qarama-qarshi havola va takror hodisani sinash. Har birida kutilgan aniqlik darajasini tasdiqlash.
- [x] 5.3 Har yangi davrdagi noma’lum natijalarni faqat autentik reyestr yoki provayder dalili bilan bog‘lash mumkinligini tekshirish. Xom tarix o‘zgarmasin. Yangi va tarixiy qamrov alohida bo‘lsin.
- [x] 5.4 Bir mahsulot vaqtincha javob bermagan, jamlanma kechikkan, maxraj nol va maxfiy maydon yuborilgan holatlarni sinash. Keraksiz ma’lumotni jurnalga yozmaslik.

**Kantent `2b8995ccfc9c`** · `ai-outcomes.test` yagona nashr, umumiy profil, takroriy belgi, ikki akkaunt, ziddiyatli manba, shaxsiy maydon, kechikish, manfiy marja va nolsiz hisobni tekshirdi. 1 019/1 019. `review/.ai-control/outcomes/{shop,hsk-ai}.json` faqat mahalliy, vakolatli mahsulot eksportlari uchun. API javobi yoki chat matni avtomatik ishonchli manba bo‘lmaydi. 5.3 da tarixiy yozuvlar o‘zgarmagan. Yangi davrning to‘liq dalili ochiq.

**Kantent `5663f54f`** · Vakolatli mahsulot o‘qishidan kelgan eksport uchun `saveProductReadback` qat’iy maydonlar, sana, reviziya va aynan bitta tasdiqlangan postni tekshiradi. Takror natija qayta jamlanmaydi. Eski yoki qarama-qarshi natija avvalgisini bosmaydi. Tarixiy va yangi davr qamrovi alohida hisoblanadi. D1 va SQLite sinovlaridan Kantentgacha manfiy marja hamda bitta Pro natijasi tekshirildi. Asl tarix o‘zgarmadi. Jonli kampaniya kirishlari hali bu sinov dalili bilan almashtirilmaydi.

**Chiqish sharti.** Yangi tasdiqlangan nashrlarda manba bog‘lanishi 100%. Dalilsiz savdo yoki foydalanuvchini aniq videoga yozish 0. Har bir mahsulot o‘zida ma’lumot egasi bo‘lib qoladi.

## 6. HSK AI SHOP savdo yo‘li

**SHOP · P1 · [Savdo talablari](specs/commerce-outcomes/spec.md) · [E5](evidence.md)**

- [x] 6.1 `hsk-ai-shop-discovery` rejasida mavjud marketing, havola, buyurtma va tahlil vazifalarini joriy kod bilan solishtirish. Tegishli vazifa identifikatorlarini shu bandlarga bog‘lash. Tashqi savdo ma’lumoti qayerda uzilishini ko‘rsatish.
- [x] 6.2 Har ruxsatli reviziya uchun `publicLinkId` yoki nashr orqali o‘zgarmas bog‘lanishni sinash. Amaldagi URL ro‘yxati saqlansin. Bir materialning bir vaqtning o‘zida chiqqan A va B nusxalarini ajratish.
- [x] 6.3 Sinov bazasida tashrif → mahsulot → so‘rov → taklif → to‘lov → tasdiqlangan savdo → yetkazish → qaytarish bo‘yicha real yozuvchi va tasdiqlovchi manbalarni topish. Faqat isbotlangan uzilishlarga hodisa qo‘shish. Egaga tegishli yozish yo‘li ommaga ochilmasin.
- [x] 6.4 `analytics/events.ts` va `reports/experiments.ts` hisobini bitta tekshirilgan misollar to‘plamida solishtirish. Mahalliy, agentlik, qaytgan asosiy pul, qisman qaytgan xizmat haqi, kechikish, dublikat, yo‘q xarajat va manfiy marjani tekshirish.
- [x] 6.5 AI mavjud SHOP xizmatidan reviziya, so‘rov, savdo, qaytarish, xarajat va marjani olib qisqa xulosa chiqarsin. Mijoz va admin sahifalari o‘zgarmasin. Nashr oldidan qoldiq, narx, media huquqi, kanal va ruxsatlarni qayta tekshirish.
- [x] 6.6 [E7](evidence.md) dagi 19 ta sinov qamrovini hamda yangi integratsiya va parallel ish sinovlarini bajarish. Operator ishni olgach eskirgan agent natijasi qayta yuborilmasin. Ruxsatli haqiqiy dalil bo‘lmasa jonli savdo tasdiqlanmagan deb yozish.

**HSK AI SHOP `b1bb40b2f976` · `54969cd557de` asosida** · `hsk-ai-shop-discovery` 16.1–16.4, 16.7–16.8, 17.1–17.2 bilan solishtirildi. `creative_key`, til, tasdiqlangan versiya va alohida havola orqali A va B ajratildi. Bitta savdo, agentlik haqi, qisman va kech qaytish, noma’lum xarajat, manfiy marja hamda parallel ish sinovlari o‘tdi. Shared 29, frontend 296, backend 803, ssenariy 2. Birinchi to‘liq urinishda `bundles` vaqtdan oshdi. Shu fayl 10/10, so‘ng uch ishchi bilan backend 803/803. Lint, turlar va maxfiy ma’lumot tekshiruvi o‘tdi. Hozirgi yozuvchi `analytics/routes.ts` bilan chegaralangan. 6.3 va 6.5 uchun haqiqiy xaridor yo‘li va vakolatli jamlanma tasdiqlanmagan. Katalog MCP savdo hisobotini bermaydi. Alohida lokal commit, jonli savdo bo‘yicha xulosa yo‘q.

**HSK AI SHOP `8cc0a1653be7`** · Haqiqiy qisqa havola va QR resolveri manba hodisasi bilan kanonik tashrifni bitta D1 tranzaksiyasida yozadi. Parallel qayta bosish bittadan hisoblandi. Narx, huquq yoki savdoga yangi ommaviy yozish huquqi berilmadi. Mavjud owner autentifikatsiyasi bilan `reports/campaign-outcomes/{id}` va `analytics/funnel-sources` faqat shaxssiz hisob qaytaradi. So‘rov, taklif, rozilik, tushgan pul, moliyaviy savdo, to‘liq qabul va haqiqiy qaytarish manbalari hujjatlandi va lokal D1’da o‘qildi. Mahsulot ko‘rigi hamda tashrif–buyurtma bog‘lanishi isbotsiz bo‘lsa null. Tushgan pul savdoga aylanmaydi. O‘zgargan havola, kech qaytarish, yetishmagan xarajat va qayta hisoblash sinaldi. Do‘kon va admin sahifalari o‘zgarmadi. Jonli mahsulot eksporti chiqarish ruxsatidan keyin tekshiriladi.

**Chiqish sharti.** Nazorat buyurtmasi bir marta va faqat to‘g‘ri reviziyada hisoblangan. Summa, agentlik haqi, qaytarish va xarajat bo‘yicha mustaqil hisob mos. Buyurtmaga yoki pulga yangi huquq berilmagan.

## 7. HSK AI ta’lim yo‘li

**HSK AI · P1 · [Ta’lim talablari](specs/learning-outcomes/spec.md) · [E5](evidence.md)**

- [x] 7.1 [D6](design.md) dagi sayt, PWA, Android, qaytish va obuna OpenSpec ishlarining qaysi qismi joriy kodda borligini tekshirish. Eski sayt sanog‘i, yangi kampaniya jamlanmasi va haqiqiy foydalanuvchini ajratish.
- [x] 7.2 24 qisqa manzilni GET va HEAD bilan, shuningdek takror, yaroqsiz va tashqi manzilga burish urinishlari bilan sinash. Til, profil guruhi, xavfsiz kampaniya va material belgisi saqlansin. Profil almashinuvi alohida chiqarish qarori bo‘lib qolsin.
- [ ] 7.3 HSK AI ichida yo‘lni PWA, Telegram va Android bo‘yicha sinov hisoblarida tekshirish. Login bekor qilinganida, hisob almashganida yoki ilovaga o‘tishda aloqa yo‘qolganda ishonchsiz natija aniq postga yozilmasin.
- [x] 7.4 Mavjud birinchi dars, test, qaytish va Pro hodisalarini manba darajasi bilan jamlash. Trial, chek surati, rad etish, takror tasdiq, yangilash va turli qurilmalar uchun alohida tekshirish.
- [x] 7.5 SHOP bilan mavjud ko‘prikdagi yopiq holat, TJ hududi, eskirgan katalog, takror tavsiya cheklovi va faqat SHOP orqali kirishni tekshirish. Ta’lim huquqi va mijoz hisobi mustaqil qolsin.
- [x] 7.6 [E7](evidence.md) dagi 96 ta sinov qamrovini, yangi hodisalarni va vaqtinchalik PostgreSQL’da parallel so‘rovlarni tekshirish. Real qurilma, server va haqiqiy to‘lov uchun dalil bo‘lmasa ularni ochiq qoldirish.

**HSK AI dastlab `cbbb38d8837d`, keyin joriy asosda `a9d151e10333`** · 96 ta dastlabki, 86 ta xarid va ilova almashinuvi, 4 ta kampaniya, 5 ta Android va SHOP shartnomasi testi o‘tdi. 191/191. SQLite va vaqtinchalik PostgreSQL 15 ishlatildi. 24 ta havola, GET va HEAD, takror va tashqi yo‘naltirish sinovlari o‘tdi. Analytics Impact — ichki o‘quv va to‘lov manbalaridan foydalanadigan faqat o‘qish hisobi. Qamrov reyestri 127 ko‘rsatkich va 24 oqimni tekshirdi. Tasdiqlangan kirishsiz aniq postga natija yozilmaydi. 7.3 da haqiqiy kirishni kampaniya bilan bog‘lovchi manba, qurilma, server va jonli xarid tasdiqlanmagan.

**28-dekabr qo‘shimcha tekshiruvi** · Joriy `dcf271b055cf` asosidagi `a9d151e10333` da 92 test va 79 ichki holat o‘tdi. Yangi vaqtinchalik PostgreSQL’da kampaniya va Learning Loop 9 testdan o‘tdi. PWA handoff sinovi PostgreSQL’da 33 test va 13 ichki holatdan o‘tdi. Bular haqiqiy brauzer dvigateli, ASGI va lokal SQL bilan ishlaydi. JSON tashqi javoblar uchun sinov o‘rnini bosuvchi ishlatilgan joylar haqiqiy OAuth yoki jismoniy Android sinovi sifatida berilmaydi.

**Chiqish sharti.** Bitta mos kirishdan birinchi darsgacha nazorat yo‘li isbotlangan. Takror to‘lov hisoblanmaydi. To‘liq kuzatilmagan davr, noma’lum manba va sinov obunasi o‘z holatida ko‘rinadi.

## 8. O‘sish sinovlari va haftalik qaror

**Kantent + mahsulotlar · P2 · [O‘sish talablari](specs/growth-experiments/spec.md) · [B–E sinovlari](measurement.md)**

- [x] 8.1 To‘rtta formatning asosiy o‘lchovini joriy sozlamadan olish. Ayniqsa serial obunasi va reklama qamrovining nima sababdan yetishmasligini har tarmoqda tekshirish. Mavjud bo‘lmagan qiymatni nol bilan almashtirmaslik.
- [ ] 8.2 Mavjud Feedback va support jamlanmasidan bitta tilga tegishli takror savolni tanlash. Ssenariy taklifi bilan bog‘lash. Xom xabarlar, yangi DM va takror javob qo‘shmaslik.
- [ ] 8.3 Birinchi sinovga bitta akkauntdagi Expert mavzusini tanlash. Keyin dars, serial, reklama va SHOP sinovlarini alohida guruhda o‘tkazish. Har birida bitta o‘zgaruvchi, o‘lchov, muddat va to‘xtash sababini oldindan yozish.
- [x] 8.4 Mavjud hafta taqsimotini saqlash. Haqiqiy 24 soat, 7 kun, umumiy jamlanma va Discovery signallarini alohida ko‘rsatish. Kam namuna, turli akkaunt, serial qismi yoki davrda g‘olibni rad etish.
- [x] 8.5 Mavjud dushanba hisobotiga uzilishlar, format natijasi, birinchi dars, qaytish, Pro, SHOP marjasi, vaqt, token va keyingi bitta tavsiyani qo‘shish. Majburiy dalil yetishmagan joyda faol variant almashmasin.

**Kantent `589730747384`** · `content:feedback -- --weekly --json` format, til, tarmoq, davr, noma’lum maydon, maxraj va mahsulot ma’lumotlarini ajratdi. Toza muhitda 1 021/1 021. Bir akkaunt uchun Expert g‘oyasi faqat taklif. Aniq 7 kunlik dalil va tasdiqlangan Support jamlanmasi yetarli emas. 8.2–8.3 ochiq. G‘olib, yangi post, DM yoki taqvim o‘zgarishi yo‘q.

**Yangi autentik Support eksporti** · 27 va 28-dekabr UTC 03:00 eksportlari haqiqiy yopiq R2 obyektidan olindi. `ai-support-readback` to‘liq sxema, hisob yig‘indisi va aynan kutilgan yetti kunni tekshiradi. `general` guruhidan aniq savol matni chiqarilmadi. 8.2 uchun haqiqiy tasniflangan mavzu yetishmaydi. Birinchi Expert nomzodi `expert-active-vocabulary`, RU Instagram `hskai.app`. Bitta o‘zgaruvchi, bir xil akkaunt, til, davomiylik guruhi, 24 soatlik signal, haqiqiy 7 kunlik qaror va amaldagi eng kam namuna yozilgan. 8.3 dagi haqiqiy sinov chiqarish vakolati va yangi kuzatuvlar kelmaguncha ochiq.

**Chiqish sharti.** Egasi qaysi omilni sinash, davom ettirish yoki to‘xtatishni dalili bilan ko‘radi. Noaniq auditoriya va daromad o‘sishi va’da qilinmaydi.

## 9. Fondagi ishlar va yakuniy qabul

**Kantent · P2 · [Tejamkorlik](specs/production-efficiency/spec.md) · [D7](design.md)**

- [x] 9.1 AI mavjud ishga tushiruvchi va kompyuter o‘chiq paytdagi uzilishlarni tahlil qilsin. Bulutda faqat yengil tekshiruv foyda berishini o‘lchasin. Hisobning amaldagi bepul limiti va boshqa loyihalar sarfini hisobga olsin.
- [x] 9.2 Bulut foydali bo‘lsa ruxsatli kichik sinovda faqat o‘zgargan holatni tekshirish. Aks holda mavjud mahalliy jarayonda ortiqcha chaqiruvlar yo‘qligini isbotlash. Tanlangan usulni dalil bilan qayd etish.
- [x] 9.3 Aloqa uzilishi, takroriy signal, ruxsatsiz so‘rov va limit tugashini sinash. Asl media va shaxsiy ma’lumotlar chiqmasin. Hisoblash va nashr takrorlanmasin.
- [x] 9.4 “Haftani tayyorla”, “Nima foyda berdi?”, “To‘xtat” va “Davom et” bo‘yicha yakuniy sinov. Egadan ortiqcha harakat, bir xil xabar yoki tashqi xizmatga ikkinchi yozish talab qilinmasin.
- [ ] 9.5 Uch loyiha bo‘yicha commit, test, sifat, egasining vaqti, token va biznes dalillarini AI jamlasin. Egaga uch satrgacha xulosa, ichki dalillarda to‘liq natija qolsin. Zarur dalil kelmaguncha band yopilmasin.

**Kantent `2572a8be728d` va `b8608a59adf9`** · Mavjud mahalliy Feedback natijasidan foydalanildi. Bir xil holat qayta o‘qilganda xabar 0 bayt, ikkinchi tashqi yozish 0. Aloqa, limit, eskirgan va ziddiyatli dalil, tiklanish va begona buyruq sinovlari o‘tdi. 28-dekabr haftasida 21 ta til paketining holati tekshirildi. To‘xtatishdan keyin 21 ta pauza, davomdan so‘ng avvalgi natija, yangi ish 0. Bu jadval va tayyorlik tekshiruvi. Yangi ishlab chiqarish yoki nashr ishga tushirilmagan. Bulut foydasi va umumiy bepul budjet isbotlanmagani uchun yangi xizmat yoqilmadi. 9.5 uchun haqiqiy vaqt, token va biznes dalili yetishmaydi.

**Qaror `5663f54f` va mahalliy tizim sinovi** · Mavjud kompyuter ishga tushirgichi hamda uch Cloudflare ulanishi faqat o‘qildi. Support bulutda UTC 03:00 da jamlanma chiqarmoqda. 26-dekabr hisobida shu Worker uchun 294 so‘rov va 0 xato ko‘rildi. Hisob obunalari va to‘liq budjet qoldig‘i uchun ruxsat yetishmadi, ular noma’lum qoldi. SHOP’ning alohida hisobida Worker yo‘q. [Rasmiy limitlar](https://developers.cloudflare.com/workers/platform/limits/) tekshirildi. Remotion va saqlangan ovoz mahalliy qoladi. Mavjud Support eksporti ishlatiladi. O‘zgarmagan tekshiruvda xabar va yangi AI chaqiruvi yo‘q. Qo‘shimcha bulut xizmati bu dalillar bilan yoqilmadi. Bepul resurs qoldig‘i yoki kompyuter o‘chiqligida mahalliy video ishlashi va’da qilinmaydi.

**Chiqish sharti.** Mavjud suhbatning o‘zi yetarli. Mahalliy tiklanish ishlaydi. Bulut faqat foyda, kirish nazorati va budjet tasdiqlanganda yoqiladi.
