# CTA laboratoriyasi

## Markaziy CTA manbasi va platforma variantlari

**CTA матни қўлда ҳар бир сценарийга такрор ёзилмайди.** Фақат `content/cta-lab.json` файлда битта CTA registry бор:

- `offer.canonicalRussian` — ҳар бир тилнинг умумий profile-link CTA манбаси (YouTube ва ички база). Янги Instagram/Facebook дарслари учун эгаси 2026-12-06 тасдиқлаган `platformVariants.instagram.reviewVariant` — ягона умумий private-message creative манбаси; пастдаги [shared private-message production migration](#shared-private-message-production-migration) бўлими амалдаги тартибни белгилайди.
- `platformVariants.instagram` ва `facebook` — янги дарсларда бир хил тилга мос active shared reviewVariant’ни ишлатади; CTA матни ва овозини дубликат қилманг. YouTube `copySource: "offer"` орқали умумий offer’ни ишлатади. Реклама якуни сақланади; 2026-12-07дан сериал қисмларида CTA йўқ (пастда).
- Russian `platformVariants.tiktok` — томошабин ўзи фойдаланадиган ИИ’дан HSK AI’ни `hskai.app` орқали қандай ўрнатишни сўрашга чақиради. Tajik `content/locales/tg/cta-lab.json#platformVariants.tiktok` шу чақирувнинг алоҳида тожикча матни. Эски HSK/DM/қўлда ҳавола юбориш йўналиши янги TikTok видеоларида ишлатилмайди. Cue-синхрон кинетик типографика ишлатилади; ҳақиқий ИИ жавоби ёки ўрнатиш саҳналаштирилмайди. Нашр учун тилга мос аккаунт ва аниқ preview тасдиғи керак.
- `platformVariants.youtube` — `copySource: "offer"` орқали айнан шу CTA матнини ишлатади. Эгаси 2026-12-07: профил йўналиши ўрнига учта «сюда» (TG «ин ҷо») айтилади — матн фақат `cta-lab.json#offer.canonicalRussian` ва TG лабидаги шу майдонда; қаерлиги кадрлардан маълум: биринчи «сюда»да Shorts интерфейсидаги канал номига катта стрелка (`point`), иккинчисида эгаси юборган канал саҳифаси скриншотида ҳавола ўралган ва кўрсатилган, учинчисида «Открыть с помощью» скриншотида браузер. Фақат эгаси юборган `public/cta/` скриншотлари; ҳавола манзили мустақил текширилмаган.
- `platformVariants.facebook` — янги дарсларда Instagram’нинг умумий reviewVariant creative’ига ҳавола қилади. RU видеолар HSK AI саҳифасига, TJ видеолар Akbarholturaev саҳифасига мосланади; алоҳида аккаунт, automation, CTA регистрация ва post hash текширилади. Тарихий постлар ўзгармайди. Facebook UI’сини тақлид қилманг.

**Платформага мос видео:** янги Instagram/Facebook дарслари бир хил тилдаги битта CTA овози, word-level cue, визуал ва аниқ MP4’ни қайта ишлатади; ҳар бир аккаунтнинг алоҳида CTA/post регистрацияси сақланади. YouTube’нинг амалдаги offer ending’и юқоридаги каноник қоидага мос, RU Threads’нинг дарс ending’и алоҳида. TikTok матни бошқача бўлгани учун унинг CTA овози ва cue’лари алоҳида яратилади. TikTok’нинг preview’и `review/<id>/tiktok/` папкасида сақланади; CTA’да скриншот, тақлид қилинган DM интерфейси ёки юборилган хабар тасвири бўлмайди. Ҳар бир CTA ўзининг версия регистрациясига эга; матн ўзгарса мос овоз/cue ҳам қайта тайёрланади. Фақат `publication-destinations.json`даги тил/account жуфтлиги ва `AI_RULES.md`даги тегишли эга тасдиғи билан нашр қилинади; фақат QA ўтган weekly primary scope учун standing approval истисноси бор. Telegram видео олмайди.

**Reuse across episodes:** every verified CTA recording is kept with its word timings and subtitles in the [verified CTA voice cache](WORKFLOW.md#reusable-cta-voice) (owner 2026-11-17) and reused for matching copy, language and approved voice settings, on either TTS route; a kept CTA is never voiced again. Platform CTA visuals and their registrations remain separate.

**Автоматик экспорт:** `content:make` ва MCP ҳар бир тилдаги амалдаги платформалар учун мавжуд экспорт йўлини ишлатади. Янги Instagram/Facebook дарсларига битта creative/voice/MP4 ва алоҳида post metadata; YouTube’га ўзгармаган profile-link ending; RU Threads дарсига алоҳида ending. Реклама амалдаги content-type ending’ни сақлайди; сериаллар `contentTypeEndings.seriesPart.effectiveFromDate` дан бошлаб барча платформаларда CTA’сиз, Expert ҳам CTA’сиз. TikTok’нинг ИИ орқали ўрнатиш бўйича CTA’си алоҳида овозланиб, худди шу иш жараёнида рендер қилинади. Ҳар бир пакет ўз папкасидаги MP4, SRT, post copy, hash ва CTA версиясини олади. Telegram фақат алоҳида тасдиқланган фото + матнли янгилик канали, видео олмайди. Оқим янги қоида тасдиғини тахмин қилмайди: база регистрациясидаги амалдаги, аниқ тан олинган тузатишларгина янги CTA регистрациясига ўтади. Аниқ мос эски регистрация қайта ишлатилади; бошқа ҳолда янги ўзгармас версия қўшилади.

**Tarixiy Instagram profile-link CTA (2026-12-06 shared private-message rollout’dan oldin):** viewer → Instagram profile → profile link → download HSK AI → learn Chinese every day. “Зайди” cue’da egasi bergan profil skrinshoti, “Открой” cue’da havolalar skrinshoti ko‘rsatiladi. Sayt skrinshoti va “с сайта” iborasi olib tashlangan. “Скачай”da HSK AI yuklab olish kartasi, “учи” yakuniy cue’ida faqat HSK AI logotipi ko‘rsatiladi; aytilgan foyda bitta vaqti mos subtitrda qoladi, ekranga alohida takroriy tagline qo‘yilmaydi. Bu sahnalashtirilgan ko‘rsatma; real bosish yoki yuklab olish tugaganini bildirmaydi.

**Янги TikTok CTA:** тилга мос `platformVariants.tiktok` томошабинга ўзи ишлатадиган ИИ’дан HSK AI’ни `hskai.app` орқали қандай ўрнатишни сўрашни айтади. Кадрларда аниқ `hskai.app` манзили, HSK AI ва cue’га мос типографика бўлсин. Сохта ИИ жавобини, ўрнатилган иловани, DM ёки калит сўз билан ҳавола юборилишини тасвирламанг. YouTube’даги ҳавола скриншоти ва ҳаволанинг ҳақиқий манзили мустақил текширилмаган; уларни текширилган ишлайдиган ҳавола деб айтманг.

## Тарихий Instagram CTA таклифи — HSK комментарий → Direct (2026-12-01; кейинги 2026-12-06 умумий private-message қарор билан алмаштирилган)

**Ҳолат: OPEN — бажарилиши керак.** Бу эгаси тасдиқлаган кейинги ишнинг қайди, ҳозирги production CTA registry'си ёки renderer ўзгарганини англатмайди. Фақат Instagram RU ва TJ учун; YouTube, TikTok ва Facebook CTA'лари ўзгармасин.

- RU овоз ва экран матни: «Напиши „HSK“ в комментариях, и мы отправим тебе ссылку на приложение в личные сообщения!»
- TJ овоз ва экран матни: «Дар комментария „HSK“ навис, мо пайванди барномаро ба Direct мефиристем!»
- Ҳар тил учун янги CTA аудиоси тасдиқланган voice profile билан бир марта тайёрлансин, ҳақиқий word-level cue ва субтитрлари билан мавжуд verified CTA voice cache'да сақлансин; матн ва voice profile ўзгармаса қайта генерация қилинмасин.
- CTA учун тайёр визуал кадрлар умумий қайта ишлатиладиган шаблон/ассет сифатида сақланмасин. Ҳар янги видео сценарийсига мос янги кадрлар тайёрлансин; тасдиқланган видео ва унинг provenance/review далиллари мавжуд сақлаш қоидалари бўйича қолсин.
- Мажбурий визуал битлар: томошабин комментарий майдонига `HSK` ёзаётгани, кейин Direct'га HSK AI'дан автоматик хабар келиши. Кадрлар тегишли овоз cue'ларига синхрон бўлсин; саҳналаштирилган кўрсатма реал етказилиш далили сифатида кўрсатилмасин. Сохта маҳсулот скриншоти ёки ўйлаб топилган хабар натижаси ишлатилмасин.
- Амалга оширишда Instagram учун алоҳида platform variant ва CTA audio/cue йўлини жорий қилинг; YouTube/Facebook'нинг амалдаги shared offer/audio'сини ўзгартирманг. Иккала тилнинг canonical `cta-lab.json` registry'си, assembly, voice cache, renderer, тестлар ва боғлиқ актив ҳужжатларни бир миграцияда мосланг. Янги CTA регистрацияси ва телефон ўлчамида cue-синхрон preview QA шарт. Тасдиқланган/нашр қилинган тарихга тегманг.

**Ҳозир фақат вазифа қайд этилди:** аудио ва кадрлар генерация қилинмаган, production матни, config, код ва нашрлар ўзгармаган. Амалда бажариш ва текширув алоҳида иш.

### 2026-12-06 — M1 authenticated provider readback (partial; not activation)

- TJ Instagram: the authenticated Zernio comment-to-DM list returned active automation `6b0da3fe88cf5417c34af38c` for account `6ae0f16205fd6f5357f8503d`, platform instagram, keyword `HSK`, exact matching, once per contact, no matching in incoming DMs. The account ID matches the existing TJ video destination. The current connected username is `hskai.tj`, while the authorized destination file names `@hskai.apptj`. Reconcile this mismatch against the account and owner authorization before changing the destination or enabling the new video CTA; do not silently substitute another account.
- The current button destination is `https://hskai.app/download?utm_source=instagram&utm_medium=social&utm_campaign=bio`. Provider aggregate readback: 1 trigger, 1 DM sent, 1 delivered, 1 read, 0 failed, 2 link clicks, 1 unique click, 1 unique contact. These counters establish that the rule has delivered a message and recorded a click, not that any particular video, install, signup or sale was caused by it. No independent new delivery test was sent, and current landing-page availability was not checked. Keep the existing UTM untouched (M4 DEFERRED).
- RU Instagram: authenticated RU account list returned `hskai.app`, ID `6a411e989d9472faae10a430`, matching the existing RU destination. The available RU connector does not expose comment-automation configuration or delivery readback; RU keyword/active status/link/delivery remain unverified. TJ evidence cannot authorize a Russian DM promise. Keep the current RU profile CTA until independent RU evidence exists.
- Integration boundary: current `platform-cta.mjs` requires Instagram to reference the shared offer; `cta-lab.mjs#validateCtaEpisode` rejects the old comment/DM path and `createCtaExperiment/createCtaReadback` currently derive offer/metric from the shared offer ID. `episode-cta-assembly.mjs`, existing CTA voice cache and shared Instagram/YouTube/Facebook export must migrate together for an independently verified, future-only Instagram lesson variant. Use the existing format/locale routing, immutable version snapshot and HSK-commenter metric for the verified DM route; never reinterpret historical profile-link readbacks. Do not copy Instagram's different narration to YouTube/Facebook, reuse mismatched voice/cues, regenerate saved approved takes, or change the ad/series endings, TikTok override or Expert no-CTA rule.
- Existing approved copy above remains the intended wording, not a production-ready registration. Visuals are new script-specific illustrative instructions, not proof of actual message delivery. The provider/account check is partial, migration and exact localized preview review are still OPEN. No provider settings, active CTA config, voice or publication destinations were changed in this readback.

## Келгуси TikTok CTA кадрлари — эгаси талаби (2026-11-19, фақат қайд)

**Ҳолат: ёзиб қўйилди; ҳали код, иконка ассетлари ёки кадрлар ўзгартирилмаган.** Кейинги TikTok CTA визуали тайёрланганда русча овозда «ИИ», тожикча овозда «зеҳни сунъӣ» дейилган **аниқ word-level cue** вақтида битта абстракт AI белгиси ўрнига **бир нечта ҳақиқий AI хизматининг иконкалари бирга пайдо бўлсин** (масалан, ChatGPT, Gemini, Claude, DeepSeek — якуний танлов ишлаш пайтида текширилади). Бу «ўзингиз ишлатадиган ИИ» маъносини кўрсатади; биргина хизматни тавсия қилиш ёки HSK AI билан расмий ҳамкорликни англатиш керак эмас. Иконкалар расмий/текширилган манбадан олинсин, ўйлаб топилган логотиплар бўлмасин. Уларнинг чиқиши cue’га синхрон, кичик экранда тоза ўқиладиган ва ягона марказий композицияда бўлсин; субтитрни тўсмасин, ортиқча матн ва панел қўшилмасин. Сохта чат, AI жавоби ёки муваффақиятли ўрнатиш кўрсатилмайди. Русча ва тожикча TikTok вариантлари учун бир хил визуал талаб.

Бу **кейин бажариладиган дизайн вазифаси**, ҳозирги CTA матнини, мавжуд renderer’ни, тасдиқланган ёки нашр қилинган кадрларни ўзгартирмайди. Кейин амалга оширилганда реал рендер кадрларини овоз cue’сида, телефон ўлчамида текшириш ва янги exact-preview тасдиғини олиш шарт.

**Янги сценарийларда CTA қандай сақланади?** 2026-10-09 ва кейинги режалаштирилган `content/episodes/*.json` файлида **CTA матни, CTA саҳнаси ва `ctaExperiment` бўлмайди**. `scripts/episode-cta-assembly.mjs` сўралган платформа CTA’сини ўша умумий дарсга бириктиради. Instagram, YouTube ва Facebook танланган тилнинг `offer.canonicalRussian` майдонидан фойдаланади; YouTube’да эгаси тасдиқлаган профиль/ҳавола кадрлари, Facebook’да эса UI’сиз cue-битлар ишлатилади. CTA матни ўзгармаган бўлса, овоз ва word-level субтитрлар қайта ишлатилади; ҳар бир платформа учун алоҳида review package яратилади. TikTok’нинг аудиоси алоҳида тайёрланади ва рендер қилинади. Telegram видео олмайди.

**Нима учун ишчи нусхада CTA учрайди?** `review/<id>/episode.json` — рендер, овоз, вақтлар ва версияланган CTA экспериментларига боғланган **тайёрлаш snapshot’и**, таҳрирланадиган иккинчи қоида эмас. CTA Lab’даги аввалги эксперимент билан ишчи нусха тўлиқ мос бўлса, эски регистрация ўзгартирилмасдан уланади; мос бўлмаса янги версияни рўйхатдан ўтказиш шарт. CTA марказда янгиланса, аввал тасдиқланган ёки нашр қилинган snapshot’лар ўзгармайди. 2026-10-08 гача бўлган сценарийлар тарихий версия сифатида сақланади; календар CTA матнини сақламайди.

**Хавфсизлик:** `get_platform_cta_status` орқали ҳар вариант тайёрлигини текширинг. YouTube’нинг Instagram offer’ини ишлатиши ва икки CTA кадрини алмаштириши эгасининг аниқ кўрсатмаси билан тасдиқланган; янги платформа матнини жимгина кўчирманг. Сохта авто-DM ёки ҳавола имкониятини тасвирламанг. YouTube’да ҳар бир видео учун title, visibility, audience ва synthetic-media disclosure аниқ preview’да кўрсатилади. Manual/Expert нашри олдидан аниқ final preview учун эга тасдиғи талаб қилинади; QA ўтган weekly primary scope учун `weekly-autopilot.json`даги мавжуд standing approval қоидаси амал қилади.

## Video turi bo‘yicha yakun (egasi qarori 2026-11-09)

Har video turining o‘z maqsadi bor (`creative-formats.json#contentGoals`), shuning uchun yakuni ham alohida:

- **Dars** — Instagram/YouTube/Facebook учун мавжуд `offer`; янги TikTok дарсида `platformVariants.tiktok` ИИ-ўрнатиш CTA’си.
- **Reklama** — Instagram/YouTube/Facebook учун `contentTypeEndings.endings.advertisement` бренд якуни. Янги TikTok рекламасида ҳам умумий ИИ-ўрнатиш CTA’си ишлатилади.
- **Qismli video** — эгаси 2026-12-07 (`contentTypeEndings.seriesPart`): шу санадан бошлаб ҳеч бир платформада CTA йўқ; видео ҳикоянинг очиқ саволи билан тугайди, пост тавсифи биринчи қатори «Конец 1-й части» / «Конец 2-й части» (TG «Охири қисми 1» / «Охири қисми 2»). Ундан олдинги қисмлар ўз `series-next-part` / `series-final-part` якуни билан қолади.

**CTA видеонинг бир қисми (эгаси 2026-12-07).** Дарс ва рекламада CTA алоҳида шаблон эмас: ҳар бир айтиладиган CTA матни шу видеонинг ўз қаҳрамонлари, буюмлари ва вазияти билан ноёб live-event кадрларда айтилади (`content/live-events/<id>.<lang>.json#cta`, `content/EDITING_SPEC.md#live-event-motion` 10-банд); кадрлар видео қоидаларига бўйсунади. `sceneTemplate.visualBeats` фақат регистрация метадатаси. Фақат текширилган CTA овози кэшда сақланиб қайта ишлатилади.

`effectiveFromDate` (2026-11-09) dan oldingi sanadagi videolar o‘zi tayyorlangan va ro‘yxatdan o‘tgan CTA bilan qoladi. Бренд/обуна якунлари Instagram/YouTube/Facebook учун тил бўйича умумий овоз/cue билан қолади. Янги TikTok учун алоҳида `tiktok-ai-install` регистрацияси, овози ва cue’лари ишлатилади; барча нашрларда аниқ preview тасдиғи талаб қилинади. `scripts/cta-endings.mjs` yakunni kalendar turidan tanlaydi va mos kelmasa (masalan, 3 qismli seriya) to‘xtaydi — yangi matnni egasi tasdiqlaydi. Yuqoridagi `corrections` dars CTA’siga tegishli; yakun formatlari shu bo‘limdagi tasdiqlangan matn bilan tekshiriladi.

## Har yangi chat va CTA tahriridan oldin

1. Ushbu fayl va `content/cta-lab.json`ni o‘qing. `get_cta_learning_status` orqali amaldagi qoidalar versiyasi va tuzatishlarni oling.
2. `corrections` ichidagi barcha faol umumiy, epizodga yoki formatga tegishli qoidalarni o‘qing. Har qoida original `ownerWording`, aniq `rule`, doira (`scope`), ID va versiyani saqlaydi.
3. CTA matni, ovoz, UI amali va vaqtlarini bitta reja sifatida yozing. Live-event davridagi videolarda CTA kadrlari shu videoning `cta` voqealari (yuqoridagi bo‘lim); YouTube offer’ida uchta «сюда» kanal nomi, profil havolasi va brauzerni ko‘rsatadi. Oldingi videolarda Instagram/YouTube uchun “Зайди” cue’da profil, “Открой” cue’da havolalar oynasi, “скачай”da yuklab olish kartasi, “учи”da HSK AI yakuniy logotipi. Yangi TikTok uchun `platformVariants.tiktok.sceneTemplate`: savol berish, o‘zi ishlatayotgan AI, HSK AI va `hskai.app`; sun’iy AI javobi yoki install yakuni yo‘q.
4. Matnni tekshirib, yangi CTA versiyasini ro‘yxatdan o‘tkazing. `acknowledgedCorrectionIds` ichiga o‘qilgan faol tuzatishlarning aniq IDlarini kiriting. Bu maydonni ko‘r-ko‘rona to‘ldirish tahririy tekshiruv hisoblanmaydi.
5. Narratsiya o‘zgarsa oldingi MP3, VTT/SRT, render va tasdiq yaroqsiz. Shu matnga mos yangi ovoz va so‘zma-so‘z vaqtlar kerak. Faqat yangi CTA yozib eski ovoz bilan paketni “tayyor” demang.

Har sana uchun versiya ro‘yxatga olinishi CTA varianti sinovdan o‘tkazilyapti degani emas. Yozuv ayni doimiy CTA nusxasi, vizual ketma-ketligi va shu dars bilan bog‘lanishini saqlaydi. Egasi o‘zgarish so‘ramaguncha barcha roliklar bir xil standartdan foydalanadi.

## Egasi tuzatish berganda

Masalan, bir hafta ichida beshta tuzatish bo‘lsa, beshalasi ham doimiy xotiraga tushadi. Keyingi chat ularni shu laboratoriyadan o‘qiydi.

- `record_cta_correction` yangi yozuv qo‘shadi: original gapni o‘zgartirmasdan `ownerWording`, bajariladigan qoida `rule`, qo‘llanish doirasi `scope`.
- Tuzatish darhol egasining majburiy qoidasi bo‘ladi. Bu statistik yutuq degani emas.
- Bir qoidaning o‘rniga boshqa qoida kelsa `supersedes`ga oldingi ID yoziladi; eski yozuv o‘chmaydi. Faqat bir xil doiradagi faol qoidani almashtirish mumkin.
- Egasi o‘zgartirishni so‘ramasa, CTA matni va montaj ketma-ketligini tajriba variantlariga ajratmang. Egasi yangi qoida bersa, uni kelgusi sanalarning barchasiga qo‘llang va bir xil doiradagi eski qoidani `supersedes` bilan almashtiring.
- Yangi qoida butun qoidalar versiyasini oshiradi. Amaldagi CTA yangi versiyani tan olmasa tayyorlash/render tekshiruvi to‘xtaydi. Oldingi nashr qilingan CTA va uning statistikasi eski versiyasida qoladi.
- Ovoz, markaziy fokus, subtitr yoki dizayn bo‘yicha yangi tuzatish prose ko‘rinishida saqlanadi. Matn tekshiruvchisi bunday vizual talabni to‘liq tekshira olmaydi: agent haqiqiy kadrlarni ko‘rib chiqadi.

## Versiya va tarix

`experiments` — nashrdan oldingi o‘zgarmas registr. Har yozuv: epizod, CTA nusxasi, ssenariy va vizual beatlar hashi, qoida versiyasi, tan olingan tuzatishlar, taklif IDsi, taxmin, o‘zgartirilayotgan bitta element va ro‘yxatga olingan vaqt. CTA matni yoki vizual rejasi o‘zgarsa yangi ID kerak. Eski CTA nomini yangi matnga ko‘chirib qo‘ymang.

`readbacks` — platformadan egasi kiritgan o‘lchovlar. Har o‘lchov o‘sha payt nashr qilingan aniq registr versiyasining nusxasiga biriktiriladi. Epizod keyin tahrirlangan bo‘lsa ham eski ko‘rsatkichlar eski matnga tegishli qoladi. Xato son tuzatilsa oldingi o‘lchov `supersedes` bilan yangi o‘lchovga almashtiriladi; tarix saqlanadi. Bitta platformadagi bitta postga boshqa CTA versiyasi bog‘lab bo‘lmaydi.

Yozish atomar, registrlar faqat kengaytiriladi. Bir vaqtda ikki chat yozsa eskirgan `revision` bilan yozish rad etiladi; yangi holatni o‘qib qayta qo‘shish kerak. Ishlayotgan yozuvning `.lock` faylini o‘chirmang.

## Ko‘rsatkichlar va yaxshilanish

Asosiy ko‘rsatkich: **profil havolasini ochgan noyob tomoshabinlar / ko‘rishlar × 1000**. Bu link bosish ko‘rsatkichi; sayt yuklab olishlarini alohida qayd eting. Oldingi HSK izoh/DM o‘lchovlari o‘z CTA versiyasiga biriktirilgan tarixiy ma’lumot bo‘lib qoladi.

- `views` va aniq platforma metrika ta’rifi yoziladi. `profileLinkClickers: 0` — tekshirilgan nol; `null` yoki berilmagan qiymat — ma’lumot yo‘q. Ko‘rishlar nol bo‘lsa nisbat `null`.
- `linkClicks` va `downloads` faqat egasi berganda qayd etiladi. Yuklab olish sonini havola bosishdan taxmin qilmang.
- Taqqoslashda mavjud qo‘shimcha `downloads` ko‘rsatkichi variantlar orasida 10% dan ko‘p tushsa, asosiy havola ko‘rsatkichi oshgan bo‘lsa ham `keep-testing` saqlanadi. Berilmagan ko‘rsatkich `unknown` bo‘lib qoladi.
- Har post uchun 24 soat va 7 kun oynasini saqlang. Taqqoslashda platforma, oyna, taklif, metrika ta’rifi, mavzu, HSK darajasi, davomiylik guruhi (`under-25s`, `25-29s`, `30-35s` yoki `over-35s`), hook formati, ovoz profili va oldindan belgilangan tajriba guruhi mos bo‘lsin. Davomiylik guruhlari faqat tahlil uchun; video uzunligiga yuqori limit qo‘ymaydi. Har CTA ro‘yxati aynan o‘sha video ssenariysi, hooki, ovozi va CTA joylashuviga bog‘lanadi; keyin ular o‘zgarsa yangi versiya talab qilinadi. Bir xil mavzudagi turli postlarda aynan bir xil matn bo‘lishi shart emas.
- Bir tajribada CTA so‘zlari **yoki** vizuali **yoki** joylashuvini o‘zgartiring. Mavzu va auditoriya farqi baribir natijaga ta’sir qilishi mumkin. Hook, ovoz va CTA birga o‘zgargan videoni bitta CTA o‘zgarishining isboti deb ko‘rsatmang.
- Boshlang‘ich ish chegarasi: har variantga kamida 3 ta mos post, har postga kamida 500 ko‘rish va median asosiy ko‘rsatkichda kamida 10% o‘sish. Bular statistik isbot emas; dastlabki ehtiyotkor ish qoidalari.
- Tizim faqat `eligible-for-owner-review` nomzodini ko‘rsatadi. `promote_cta_pattern` uchun mos dalil va egasining aniq qarori zarur. Ma’lumot kelmaganida holat `unmeasured`, yetmaganda `keep-testing`.

## Modul interfeysi

`scripts/cta-lab.mjs` tashqi API yoki hisob talab qilmaydi:

- `readCtaLab()` va `writeCtaLab(lab)` — doimiy xotira; yozish yangilangan revisionli obyekt qaytaradi.
- `createCtaCorrection({lab, ownerWording, rule, scope, supersedes})` — `lab.corrections`ga qo‘shiladigan yangi o‘zgarmas yozuv.
- `createCtaExperiment({lab, episode, id, formatId, hypothesis, changedVariable, comparisonGroupId, registeredAt, acknowledgedCorrectionIds, supersedes})` — `lab.experiments` yozuvi. `changedVariable`: `baseline`, `wording`, `visual`, `placement`. `ctaExperimentMetadata(record)` epizodda saqlanadigan qismini beradi.
- `validateCtaEpisode(episode, lab)` — qoida versiyasi, matn, kutilgan skrinshot manbalari va so‘z cue’lari, faol tuzatishlar hamda o‘zgarmas registr nusxasini tekshiradi. Haqiqiy kadrdagi halqa joylashuvi va o‘qiluvchanlikni renderdan keyin ko‘zdan kechiring.
- `createCtaReadback({lab, experimentId, platform, window, postReference, publishedAt, capturedAt, views, profileLinkClickers, videoDurationSeconds, metricDefinition, linkClicks, downloads, supersedes})` — `lab.readbacks` yozuvi. Eski nashrlar `hskCommenters` o‘lchovini tarixiy formatda saqlaydi. `postReference` egasi bergan mahalliy nom/ID bo‘lishi mumkin; shaxsiy havola yoki login kerak emas.
- `summarizeCtaLab(lab)` — faol qoidalar, holat va ehtiyotkor taqqoslashlar.
- `createCtaPromotion({lab, candidateFormatId, changedVariable, evidenceReadbackIds, ownerWording, ownerConfirmed:true})` — faqat dalil yetarli va egasi tanlaganda `lab.promotions` yozuvi.

Funksiyalar yozuv yaratadi, keyin chaqiruvchi uni tegishli massivga qo‘shib `writeCtaLab` bilan saqlaydi. Hech biri post yoki DM yubormaydi.

### RU Threads (owner 2026-12-06)
Lessons use `platformVariants.threads`: the actual post text contains its canonical download URL once and the spoken cue says the link is in the description. Reuse the existing separate-ending voice/cache path; no comment/DM or profile detour. Ads/series retain their existing ending; Expert stays CTA-free. Never apply the RU variant to TG. Exact post hash and platform limits apply.

Owner correction: Threads lesson post URL is exactly `https://hskai.app/download` without query parameters until source statistics are implemented; spoken/visual CTA remains unchanged. M4 remains deferred.

### 2026-12-06 — M1 independent RU/TJ readback (supersedes the earlier provider-access blocker)

Authenticated `list_social_accounts(platform=instagram)` and unfiltered, connection-scoped `comment_automations_list_comment_automations` returned the following exact account/rule pairs. Profile-filtered calls returned 404 for both connections; the unfiltered readback is valid because each rule's accountId matches the corresponding independently read connected account. No write/send request was made.

| Locale | Account / exact ID | Automation ID | Rule | Provider cumulative counters | Provider updatedAt |
|---|---|---|---|---|---|
| RU | hskai.app / 6a411e989d9472faae10a430 | 6b0da248947330ebfd5040b0 | active, comment, HSK exact, once, tracked button, no incoming DM matching | triggers 1, sent 1, delivered 1, read 1, failed 0, clicks 1, unique clicks 1 | 2026-12-05T19:41:57.413Z |
| TJ | hskai.tj / 6ae0f16205fd6f5357f8503d | 6b0da3fe88cf5417c34af38c | same rule | triggers 1, sent 1, delivered 1, read 1, failed 0, clicks 2, unique clicks 1 | 2026-12-05T19:41:58.131Z |

Both actual buttons point to the existing Instagram download URL with its unchanged bio UTM. Counters are cumulative provider evidence only; no causal install or payment claim. RU delivery evidence is now VERIFIED. TJ same-account rename reconciled on 2026-12-06 after exact ID, connection, account health and active rule readbacks. Canonical future username is now `@hskai.tj`; historical `@hskai.apptj` receipts remain immutable. Existing owner-approved Instagram-only wording above can be used for future migration after its isolated assembly/voice/render/metric version and exact preview checks. Do not flip the existing profile-link variant's automationVerified field: that would mislabel the current CTA. Preserve YouTube/Facebook profile route and current TikTok/Threads endings. M4 remains deferred.

M1 readback metric audit: Tajik profile-link registrations already record profile-link-clickers-per-1000-views, but the prior calculation selected the HSK-commenter metric for every offer ID except the Russian profile offer. The existing readback now selects the immutable registered metric and checks known historical offer IDs; missing counts remain null. No existing experiments or observations are rewritten. This is native CTA measurement correctness, not M4 attribution or Instagram CTA migration.

### M1 isolated candidate (code only)
The current production Instagram profile offer stays unchanged. The nested reviewVariant in each existing Instagram lab holds the owner-approved future copy and cue instructions, not reusable rendered CTA frames. Both RU and TJ can use the existing separate-ending scripts with `--platform instagram` for an explicit unposted lesson review; the TJ same-ID username discrepancy has been reconciled. Existing imported body and matching kept CTA speech are reused; the isolated candidate lives in review/<id>/instagram/ (TG under tg/) and is deliberately NOT added to root platformPackages or authorized for publication. Existing standard CLI/MCP output stays unchanged until real per-episode visual/voice QA and safe root/export migration. No generated audio or frame was produced in this code pass.

### M1 same-account reconciliation (2026-12-06)
Owner requests M1 resolution. Current authenticated Zernio list + exact-ID health + active automation confirm TJ Instagram account 6ae0f16205fd6f5357f8503d, username hskai.tj, healthy posting/analytics/comment/message permissions, active exact HSK once per contact, 1 sent/delivered/read, 0 failed, 2 link clicks (1 unique). RU account 6a411e989d9472faae10a430 likewise healthy, 1 sent/delivered/read, 0 failed, 1 unique click. Both existing links unchanged. Future routing names reconciled for the same TJ video and static-photo account, with identical IDs, permissions, group and agent scope. No historical receipt edits, no new auto-DM rule or provider mutation. Both candidates review-only; no active CTA promotion or new production evidence.

Explicit combined preview entry: `npm run content:make -- <eligible-lesson-ID> --language all --instagram-dm-review` or existing MCP `prepare_today_video` / `prepare_video_for_date` with `instagramKeywordReview: true`. Reuses the ordinary base and existing separate-ending stages, checks original voice before reuse/generation, returns isolated review files and hashes separately from the standard platform map. Default invocation adds no calls or extra render. Candidate is not publishable; actual RU/TJ visual and voice approval and explicit active migration remain required. On failure report the requested candidate as blocked/partial, never present an earlier candidate as a new successful review. No new automation.

### Owner 2026-12-06 — shared Instagram/Facebook private-message creative (supersedes Instagram-only candidate)
One neutral CTA per locale in the existing Instagram reviewVariant; Facebook's reviewVariant is a reference, never a second copy, voice or video. RU uses личные сообщения; the owner-approved conversational TJ copy uses комментария, ссылка and личка; no service names or fake UI. The existing explicit CLI/MCP option invokes the single Instagram media-owner pipeline and returns both review targets pointing to the same MP4 hash. The common CTA is enabled for future RU/TJ lesson production; real first preview QA remains open. Other platform endings, ad/series/Expert and historic registrations remain unchanged. New immutable shared offer IDs allow native HSK-commenter readbacks only on IG/FB, still separate by platform/post/window.
Independent authenticated configuration readback on 2026-12-06: RU IG 6a411e989d9472faae10a430 / rule 6b0da248947330ebfd5040b0, TJ IG 6ae0f16205fd6f5357f8503d / 6b0da3fe88cf5417c34af38c (exact, active, 1 delivered each, zero failed, tracked buttons); RU FB 6b145428ebb2edc0b5789da6 / 6b1465988539c6cd1fe19456, TJ FB 6ae161de384955d3b3ff194b / 6b146599db761b29f0f1fd08 (word-match, active, zero triggers/sends, direct URL in localized message, tracking off). Exact platform-specific URLs unchanged. Facebook delivery unverified, link clicks unknown; no send test or provider write. Both accounts must be independently verified before publication; configured rule is not delivery proof. No standing approval expansion or M4 change.

### Shared private-message production migration
The existing shared reviewVariant is the only creative source. Its productionEnabled is true in RU/TJ by the owner's latest 2026-12-06 rollout decision. Both exact accounts in that locale require accepted delivery evidence (provider observation or an explicit owner confirmation bound to the exact account, rule, keyword and URL). Facebook RU/TJ delivery was confirmed by the owner on 2026-12-06; provider counters remain zero, not fabricated. Normal CLI/MCP runs the existing shared review once and materializes Instagram/Facebook production metadata against that same MP4/captions/cover, with separate immutable CTA registration, account/rule and post hash per destination. The legacy root profile ending remains an internal source for unchanged YouTube; never an eligible Instagram export during rollout. No additional Facebook voice or render; exact approval for each target remains mandatory, the existing weekly standing owner authority may record the exact two-target intent only after all weekly QA gates pass (`shared-approval-intent` then existing `content:approve`); each destination retains its archived approval and hash. Never substitute an older profile-link package. Direct isolated candidate dispatch remains forbidden.


### Staged Uzbek CTA scope (2026-12-10, PR #115)

Read `locales/uz/cta-lab.json` and the canonical publication map. Uzbek Instagram/TikTok exact routes have been credential-verified; this does not verify the profile-link destination, comment replies or HSK private-message delivery. Use the active localized platform CTA only after its own gates; the shared IG/FB HSK-DM variant stays disabled for UZ. The RU/TJ shared-media decisions and historical measurements above are not Uzbek approval or evidence. No CTA source hashes or registrations are changed by this documentation update.

### Unified «HSK» comment CTA across IG/YT/TT/FB and no-CTA Threads (`effectiveFromDate: 2026-12-14`, owner 2026-12-13)

- Scope: applies to CTA-bearing formats (`lesson` and `advertisement`) dated from `2026-12-14` onward (`contentTypeEndings.unifiedCommentCta` in `cta-lab.json`, `locales/tg/cta-lab.json`, `locales/uz/cta-lab.json`). `series-part` (from `2026-12-07`) and `expert` remain CTA-free (`no-cta`); historical episodes dated before `2026-12-14` keep their original CTAs and artifacts unchanged.
- Spoken CTA copy (identical across Instagram, YouTube, TikTok, Facebook — even on platforms without auto-DM):
  - **RU:** «Напиши «HSK» в комментариях — отправлю ссылку.»
  - **TJ:** «Дар комментария «HSK» навис — ссылкаро мефиристам.» (must use `ссылка`, not `пайванд`)
  - **UZ:** «Kommentga «HSK» deb yoz — havolani tashlab beraman.» (must use `havola`)
- Shared voice & render optimization: because Instagram, YouTube, TikTok and Facebook speak the exact same CTA wording, they share the single episode voice take (`usesSeparateCtaVoice` is `false` for all platforms); only Threads changes the export cut.
- Comment-reply workflow:
  - **Instagram / Facebook:** reply to «HSK» comments with the app download link in DM.
  - **YouTube:** reply directing commenters to open the link in the channel profile.
  - **TikTok:** reply with the website address `hskai.app`.
- **Threads (`ru` only):** NO CTA inside the video (`threadsNoVideoCta: true`, `endingPolicy: "no-cta"`, audio and video trimmed at `ctaStart`). Post description includes the HSK AI download site sentence and URL (`https://hskai.app/download`); Threads auto-linkifies URLs in comments too (no auto-DM), so comment replies can include the clickable URL directly when appropriate.
