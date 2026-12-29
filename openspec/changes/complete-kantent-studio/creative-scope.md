# Ijodiy ish · format, hook, ssenariy va montaj

[Ijro navbati](tasks.md) · [Texnik agentga topshiriq](handoff.md) · [Sinov dalillari](evidence.md)

**Ijodiy guruh 2.3 dagi sinovlardan 2.2 va 2.4 ni davom ettiradi.** 2.1 dan tekshirilgan faktlar, 4.4 dan biznes natijasi, 4.7 dan tegishli auditoriya uchun qaror keladi. 3.4 ga sahna va ovoz bilan bog‘langan ish, 4.2 ga tekshirilgan aniq video, 4.5 ga bitta farqli variant beriladi. Texnik agent ushbu materialni ulaydi. Matn, rakurs, ovoz yoki montajni o‘zi almashtirmaydi.

Quyidagi misollar yangi qoralama uchun. Ular tayyor matn, o‘lchangan vaqt yoki nashr ruxsati hisoblanmaydi. Amaldagi [formatlar](../../../hsk-tu-vous/content/creative-formats.json), [Hook Lab](../../../hsk-tu-vous/content/HOOK_LAB.md), [ish jarayoni](../../../hsk-tu-vous/content/WORKFLOW.md) va [montaj qoidalari](../../../hsk-tu-vous/content/EDITING_SPEC.md) ustun.

## HSK AI · dars

Maqsad — o‘quvchi vaziyatni hal qilib, o‘rganishni HSK AI ichida davom ettirishi. Yangi darsni birinchi ikki soniyada qahramonning muammosidan boshlang. Xitoycha gap voqea ichida yangrashi mumkin. Xato nimaga olib kelganini ko‘rsating, tekshirilgan ibora, pinyin va ma’noni bering, qahramon yana urinib ko‘rsin. Oxirida o‘quvchi xitoycha javob beradigan savol qolsin. Platforma CTA’si alohida qo‘shiladi.

| Discovery formati | Hook va birinchi kadr | Ssenariy va yechim | Montaj |
|---|---|---|---|
| `real-life-conflict` | Panda hisob so‘raydi, ofitsiant unga pul uzatadi. | Xato talqin ochiladi, Panda hisobni to‘g‘ri so‘raydi. | Ikki qahramon → ofitsiant reaksiyasi → stolga qo‘yilgan hisob. |
| `common-mistake` | Panda bitta ichimlik kutadi, sotuvchi ikkita qo‘yadi. | Buyurtmadagi sonni tuzatadi va qayta aytadi. | Og‘iz harakati → ikki stakan → ortiqchasi olinadi. |
| `textbook-vs-reality` | Panda do‘stini rasmiy kutib oladi, do‘sti hayron. | Bir ma’noning ikki vaziyatdagi ohangini tushuntiring. To‘g‘ri iborani xato demang. | Bir xil joy va rakursda suhbatdosh almashsin. |
| `visual-contrast` | Ikki qutidan qaysi biri eshik oldida? | Panda joyni aniqlab to‘g‘ri qutini topadi. | Umumiy plan → joylashuv o‘zgarishi → kerakli quti. |
| `quick-challenge` | Panda ikki chiqish oldida. Qaysi biri bekatga olib boradi? | Belgilardan birini tanlashga imkon bering, javobni asoslang. | Ikkala variant birga ko‘rinsin, tanlovdan keyin yo‘l yoritilsin. |
| `unexpected-fact` | «Nega bitta so‘z butun buyurtmani o‘zgartirdi?» | Tasdiqlangan til farqini yangi buyurtmada isbotlang. | Detal → o‘zgargan so‘z aytilganda buyum almashadi → natija. |
| `micro-drama` | Metro eshigi yopilmoqda, Panda qaysi tomonga ketishni bilmaydi. | Yo‘lovchidan so‘raydi, xatoni anglaydi va yo‘nalishni topadi. | Harakat → qisqa to‘xtash → javob → yo‘nalish bo‘ylab harakat. |
| `survival-phrase` | Panda adashdi, telefonda quvvat qolmadi. | Yo‘l so‘rash iborasini darhol qo‘llaydi va javobni tushunadi. | O‘chgan ekran → suhbat → yo‘l ko‘rsatuvchi imo. |
| `listen-and-guess` | Haydovchi gapiradi. Panda tushishi kerakmi? | Avval tinglatib, keyin ma’noni oching va javobni mashq qildiring. | Ovoz → yuz reaksiyasi → tanlovdan keyin ma’no va harakat. |

Hook turi tegishli tilning `hook-lab.json` faylidagi `scenario`, `contrast` yoki `question` ga bog‘lanadi. `direct` bitta savolni yopadi. `single-rehook` va `layered` faqat yangi amaliy muammo paydo bo‘lsa ishlatiladi. Eski `street-situation`, `speed-quiz`, `micro-series` va `problem-fix` mavjud storyboardlar uchun saqlanadi. Ular uchun ikkinchi navbat ochilmaydi.

## HSK AI · ikki qismli serial

Maqsad — tomoshabin voqeaning davomini ko‘rishni xohlashi. Uch xil syujet taklifidan yakuni ma’lum bittasini tanlang. Ikkala qismni birga yozing. Har biri o‘z xitoycha savolini to‘liq yechadi. Birinchi qismdan qolgan aniq voqeani ikkinchisining boshida davom ettiring. Yangi qismlarda ekranda ham, ovozda ham CTA yo‘q. Qism raqami post tavsifining birinchi qatorida beriladi.

| Serial turi | Birinchi kadr | 1-qism → 2-qism | Montajdagi bog‘lanish |
|---|---|---|---|
| `mystery-clue` | Chamadondagi yorliq Pandaniki emas. | Egasini so‘raydi, bir xil belgi topadi → raqamni tekshirib almashtiradi. | Bir xil yorliq, rang va raqamdan keyingi qismga o‘ting. |
| `choice-consequence` | Oxirgi ikkita avtobus birga keladi. | Manzilni so‘rab birini tanlaydi → boshqa bekatga tushib yo‘lni aniqlaydi. | Eshik yopilishi → o‘sha avtobus oynasidan yangi joy. |
| `misunderstanding-reversal` | Pandaga begona buyurtma berildi. | Taomni tuzatadi, chekda boshqa stol ko‘rinadi → stolni topadi. | Chekdagi belgi keyingi kadrda stol belgisiga ulanadi. |
| `mission-obstacle` | Poyezd jo‘nashiga oz qoldi. | Platformani topadi, kirish yopiq → boshqa kirishni so‘rab yetib boradi. | Bir xil chipta, vaqt va yo‘nalishni saqlang. |
| `social-comedy` | Ikki do‘st bir paytda hisobni oladi. | Ikkovi ham mehmon qilmoqchi → kim qanday to‘lashini kelishadi. | Qo‘llar to‘qnashuvi → ko‘z qarashi → bitta umumiy yechim. |

## HSK AI · reklama

[Reklama tartibi](../../../hsk-tu-vous/content/PROMO_WORKFLOW.md) bo‘yicha maqsad — zarur vaziyatda brendni eslash. Bitta amaldagi imkoniyatni haqiqiy ekran yozuvida ko‘rsating. Yakun tanlangan til va platformadagi reklama qoidasidan olinadi.

| Format | Hook | Ssenariy | Montaj |
|---|---|---|---|
| `life-friction-demo` | Panda menyuni o‘qiy olmayapti, navbat kutmoqda. | Kerakli so‘zni tekshiradi va buyurtma beradi. | Menyu → tasdiqlangan qidiruv ekrani → suhbatga qaytish. |
| `small-mistake` | Panda o‘xshash ikki belgini adashtirdi. | Farqni topadi, o‘sha vazifada qayta tanlaydi. | Xato detal → haqiqiy misol → to‘g‘rilangan harakat. |
| `unfinished-task` | Eshik ochildi, Panda gapni tugata olmay qoldi. | Kerakli iborani mashq qilib, suhbatni davom ettiradi. | Tugallanmagan imo → mashq → o‘sha rakursda tugallangan imo. |

## PROFESSIONAL FORMAT · Expert

[Expert mavzulari](../../../hsk-tu-vous/content/expert-videos-20261202.json) ichidagi dastlabki o‘nta brief va keyingi yuz kunlik rejaning tartibini saqlang. Quyidagi besh usul mavzuni bayon qiladi. Ularning barchasi bitta Expert navbati, mahalliy Expert ovozi va amaldagi vizual qoidalarga bo‘ysunadi. Ishonch va qamrov uchun bitta muammo, ishonchli asos, bajariladigan mashq va amaliy xulosa bering. Savdo, obuna, izoh yoki Direct chaqirig‘ini qo‘shmang.

| Manbadagi usul | Hook | Ssenariy | Montaj |
|---|---|---|---|
| Камерага гапириш | «Bir oyda nimani qila olishni xohlaysiz?» | Aniq vazifa tanlang, mashqni ko‘rsating va o‘zini tekshirish mezonini bering. | Tasdiqlangan personaj murojaati → dalil → qisqa namoyish. |
| Рўйхат | «O‘rgangan so‘zingizni uch joyda tekshirib ko‘rdingizmi?» | Tanish, eslash va gapda ishlatishni bitta misolda ajrating. | Har band alohida harakat. Yakunda uch natija yonma-yon. |
| Олдин / кейин | «Menyuni o‘qiydi. Nega buyurtma bera olmaydi?» | Bir misolni avval yordam bilan, so‘ng yordamsiz sinang. | Bir xil sharoit va rakurs, faqat yordam yo‘qoladi. To‘qima natija yo‘q. |
| Жараён + овоз | «Kitobni yoping. Qaysi so‘z yodingizda qoldi?» | So‘zlarni tanlang, manbani yoping, eslang, qayta tekshiring. | Har fe’l o‘z harakatiga to‘g‘ri keladi. Tekshiruvgacha javob yopiq. |
| Саҳнача | Panda gap boshlaydi va jim qoladi. | Suhbatdosh kutadi, Panda boshqa iborani sinaydi, sabab izohlanadi. | Ikki qahramon → pauza → reaksiya → ibora → tabiiy davom. |

Yangi Expert matnida dastlabki uch soniya va tabiiy 45–55 soniyalik maqsadni tekshiring. `speech.ru` sinovi 29,17 s. Uni qabul jadvalida qisqa namuna sifatida ko‘rsating. Tasdiqlangan ovozni cho‘zmang.

## HSK AI SHOP · mahsulot videosi

[24 format](../../../hsk-tu-vous/content/shop/formats-24.json) ovoz turi, davomiylik, sahna, ko‘rsatkich va yakunni belgilaydi. [Kanallar](../../../hsk-tu-vous/content/shop/channel-pacing.json) qaysi joylashuvga ruxsat borligini belgilaydi. [RU va TG ssenariylari](../../../hsk-tu-vous/content/shop/notebook-scripts.json) va [48 ta muqobil kirish](../../../hsk-tu-vous/content/shop/notebook-openings.json) daftar uchun yozilgan. Boshqa SKU uchun yangi fakt va syujet kerak. Narx ovozga va kadrga yozilmaydi. Haqiqiy mahsulot rasmi, o‘lcham, to‘plam va foydalanish huquqi tasdiqlansin. Ovozsiz formatda harakat va o‘qishga yetarli vaqt saqlanadi.

| ID | Birinchi vaziyat yoki savol | Ssenariy va foyda | Montaj |
|---|---|---|---|
| F01 | Ikki belgi bir-biriga tegdi. | Har biriga alohida katak ajratib, bo‘shliqni tekshirish. | Qalam to‘xtaydi → varaq → ikki aniq belgi. |
| F02 | Belgining ikkinchi yarmi sig‘madi. | Bir tomonni juda katta boshladi, markazni topib takrorlaydi. | Chekka detal → markaz nuqtasi → yangi urinish. |
| F03 | «Sahifani to‘ldirding. Yoddan yoza olasanmi?» | Namunani berkitib yozadi va o‘zi tekshiradi. | Panja satrni yopadi, javob keyin ochiladi. |
| F04 | «Qaysi katakka ikkala qism ham sig‘adi?» | Ikkita tanlovdan keyin farqni ko‘rsating. | A va B bir kadrda → o‘ylash vaqti → belgi tugallanadi. |
| F05 | Oxirgi chiziq chegaradan chiqdi. | Bir xil belgining ikki urinishini solishtirish. | Bir xil miqyosda aniq kesim, chiziqlar ustma-ust tushadi. |
| F06 | Biri baland, biri past. | Oddiy chiziq va katakda bir vazifa, aynan ko‘ringan farq. | Yonma-yon sahifa → teng o‘lchov → detal. |
| F07 | Panda chiziqni sig‘dira olmadi. | Markazni topadi, uch chiziqni yozadi, yonida qayta mashq qiladi. | Reaksiya → qalam uchi → yozilgan 三 → bo‘sh katak. |
| F08 | Ikki o‘xshash belgi yana almashdi. | Farqli chiziqni topadi. Keyingi gal yordamsiz taniydimi? | Aylana → varaq yopiladi → ikkinchi qism o‘sha varaqdan. |
| F09 | Darsdan so‘ng daftarga navbat. | Takrorlash, yozish va tekshirish marosimi. | Bir xil rakursda vaqt va sahifa o‘zgaradi. |
| F10 | Birinchi darsdan faqat surat qoldi. | Talaba misolni ko‘chiradi, ertaga tekshirishga joy qoldiradi. | Talaba nigohidan telefon → qalam → sana. |
| F11 | «Buncha daftar kimga kerak?» | Guruh yoki oila o‘rtasida taqsimlash, qolganini hisoblash. | Ikki personaj reaksiyasi → haqiqiy miqdor bilan bo‘lish. |
| F12 | «Sumkadagi narsani xitoycha ayta olasizmi?» | Buyumni chiqaradi, so‘zni tekshiradi, yoddan aytadi. | Predmet → ierogliflar → javob yopiladi. |
| F13 | «Ichidagi katak qanday?» | Tasdiqlangan detalni amalda ko‘rsatish. | Haqiqiy muqova → sahifa → mavjud makrodetal. |
| F14 | «Namunasiz takrorlay olasizmi?» | Markaz, namuna, mustaqil urinish. | Bir xil katakda uch aniq qadam. |
| F15 | «Bu daftar kimga kerak?» | Og‘zaki va yozma topshiriqqa ehtiyojni alohida baholash. | Ikki vaziyat → mos holatda ochilgan daftar. |
| F16 | «To‘plamda jami nechta varaq bor?» | Tasdiqlangan dona va varaq miqdorini ko‘paytirish. | Daftarlar sanaladi → amal → natija. Narx yo‘q. |
| F17 | «Papkamga sig‘adimi?» | Uchta aniq savolga katalog dalili bilan javob. | Har savolga o‘z detalini ko‘rsating. |
| F18 | «Ekranda tanigan belgini yoza olasizmi?» | Haqiqiy HSK AI misolini yopadi, yozadi va solishtiradi. | Ilova yozuvi → qog‘oz → o‘sha misol. |
| F19 | Panda yozganini yana o‘chirmoqchi. | Birinchi urinishni saqlab yoniga yangisini yozadi. | O‘chirg‘ich to‘xtaydi → ikki urinish → haqiqiy mahsulot. |
| F20 | Muqova ochiladi. | Bitta mahsulotning shakli va eng muhim detali. | Tez o‘tish, aniq detal, o‘qiladigan yakun. |
| F21 | «Birinchi darsga nima sovg‘a qilamiz?» | Do‘stiga birinchi katakda tanish belgi qoldiradi. | O‘rash → ochish → yozuvga reaksiya. |
| F22 | «Kecha qayerda to‘xtagandingiz?» | Avvalgi mashqqa qaytish. Soxta tanqisliksiz eslatma. | Xatcho‘p → aynan o‘sha sahifa → yangi urinish. |
| F23 | Dars orasida bitta yozma mashq. | Faqat mos o‘quv mavzusi va haqiqiy ilova oynasiga ulash. | Amal → detal → mahsulot. Tirik narx ilovada qoladi. |
| F24 | «Guruhga qanday daftar olamiz?» | Telegram uchun tasdiqlangan muqova, ichki sahifa va miqdor. | Tik kadrda uch ko‘rinish. Havola va narx postda. |

## Til, sahna va qabul

- **Til.** HSK AI va Expert uchun RU, TG, lotin UZ. SHOP uchun RU va TG. [Mustaqil brief](../../../hsk-tu-vous/content/studio/briefs.json) misolida hisobni so‘rash RU da taksi kutayotganda, TG da choy tugaganda, UZ da do‘stlar bir paytda hamyon ochganda boshlanadi. Har bir tilning gaplari, pauzalari, so‘z vaqti, subtitri va yakuni o‘ziga tegishli. Ruxsati yopiq ovoz uchun qoralama saqlanadi.
- **Ssenariy.** Har fikrga qahramonning maqsadi, to‘siq, urinish, oqibat, o‘zgarish va ko‘rinadigan yakunni yozing. «So‘z esidan chiqdi» uchun Panda buyurtmani boshlaydi, to‘xtaydi, menyuga ko‘z tashlaydi. Mashqdan so‘ng menyuni yopadi, o‘zi aytadi va buyurtma keladi. Ovozsiz ko‘rilganda ham muammo va yechim tushunarli bo‘lsin.
- **Kadr.** 9:16 manzara ekran chetlarigacha davom etadi. Yuz, panja tegadigan buyum, xitoycha matn, brend va subtitr [xavfsiz maydon](../../../hsk-tu-vous/content/visual-system.json) ichida. Ruxsatli personajning bosh, nigoh, og‘iz, panja, imo va predmet harakatini replikaga bog‘lang. Fon harakati asosiy voqeani to‘smasin. Rasmiy interfeys faqat haqiqiy yozuvdan olinadi.
- **Qabul.** O‘lchangan har bir muhim so‘z oldi, ayni vaqt va keyingi holatni ko‘ring. Muqobil rakursda farq mazmunni ochsin. Kadrlardagi xato alohida tuzatiladi. Nutq, talaffuz, ko‘rish va eslab qolish sinovi alohida qayd qilinadi. F07 sinovi 18,30 s bo‘lib, 22–34 s maqsadiga yetmagan. Yangilangan montaj yangi tasdiq kutadi.
- **Topshirish.** Har bir versiya uchun yo‘nalish, format, til, platforma, fakt va matn versiyasi, ovoz xeshi, so‘z vaqti, harakatlar, rakurs, media huquqi, subtitr, MP4 xeshi, sifat natijasi va ochiq sababni qayd qiling. Hozirgi [texnik namunalar](cloud-delivery.md) va ko‘rikdan o‘tgan formatlarni alohida qayd qiling.
