# Ўзбек тили интеграция плани

**Ҳолат (2026-12-10, PR #115):** 1 ва 3-босқичлар учун умумий тил/формат инфратузилмаси кодда тайёр. 2-босқичда Anvarjon оддий форматлар учун танланган ва қисқа бепул аудио синови қайд этилган; янги Expert Confident Uzbek танланган, лекин унинг API синови ҳали очиқ; тўлиқ MP3/VTT, реал preview ва эгасининг эшитиб тасдиқлаши очиқ. 4-босқичда Instagram ва TikTok уланиши тасдиқланган ва мавжуд нашр йўлларига қўшилган; ҳақиқий тасдиқланган нашр ва HSK хабар/изоҳ далили очиқ. 5-босқичдаги default production ва автоматик нашр ҳали фаол эмас. 6-босқич — ҳужжатлар ва CI мувофиқлиги; якуний merge тасдиқланмаган.

**2026-12-10 янгиланиши:** 4-босқичда Instagram ва TikTok аккаунтлари учун GitHub Actions API уланиши ҳақиқий read-only [48495210606](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/48495210606) орқали тасдиқланди; PR #115 да мавжуд нашр йўллари, аниқ аккаунт ва алоҳида credential routing мослаштирилди. Ҳақиқий тасдиқланган видео нашри, тўлиқ овоз/VTT синови, HSK изоҳ/хабар етказилиши ва 5-босқич ҳали очиқ. Бошқа UZ аккаунтларига ёки ҳафталик автоматик нашрга рухсат берилмади.
**Мақсад:** HSK AI контент тизимига ўзбек тилини рус ва тожик тиллари билан тенг имкониятларга эга учинчи контент тили сифатида қўшиш. Мавжуд ишлайдиган жараёнлардан фойдаланиб, харажат, вақт ва мураккабликни минималлаштириш.

## 1. Режанинг амал қилиш тартиби

Бу ҳужжат нимага эришиш кераклигини белгилайди; техник реализация ёки жорий конфигурациянинг нусхаси эмас. Иш бошланганда агент энг сўнгги main, репозиторий қоидалари, амалдаги платформалар, аккаунтлар, моделлар, агент ваколатлари ва тугалланмаган ишларни текширсин. Аллақачон амалга оширилган қисм қайта қилинмасин. Бу режа ўз-ўзидан production ёки нашр қилиш рухсатини бермайди.

## 2. Контент тизимига интеграция

- Ўзбек тили учун алоҳида мустақил контент лойиҳаси яратилмасин. У мавжуд умумий тиллар тизимига қўшилсин.
- Биринчи учта формат — таълимий видео, маҳсулот рекламаси ва давомли сериялар — ҳамда тўртинчи Expert формати ўзбек тилида ҳам тайёрлансин. Ҳар бир форматнинг жорий мақсади, услуби, сценарий ва якунлаш қоидалари сақлансин.
- Мавжуд умумий контент календари ва сценарий манбаларидан фойдаланилсин. Бир хил мавзу учун янги параллел календарь ёки мустақил сценарий тизими яратилмасин. Ўзбекча локализация мазмунга боғланган, табиий ва аудиторияга мос бўлсин; сўзма-сўз таржима билан чекланмасин.
- Ўзбекча контентнинг асосий ёзуви — эгаси тасдиқлаган лотин алифбоси; жорий тил конфигурацияси canonical манба. Иероглифлар, тўғри pinyin, маъно, грамматика ва мисоллар сақлансин.
- Ҳар бир тилнинг Hook, CTA, овоз, субтитр, платформа матни ва натижалари алоҳида юритилсин, аммо уларнинг ишлаш механизми умумий бўлсин. Expert форматига рухсатсиз сотув ёки обуна CTA қўшилмасин.
- Тайёр визуаллар, HSK AI персонажлари, дизайн, монтаж, муқова, анимация ва бошқа умумий ресурслар имкони борича қайта ишлатилсин. Тилга боғлиқ кадр ва вақтларгина мослаштирилсин. Маҳсулот интерфейси фақат ҳақиқий манбадан олинсин.

## 3. Овоз ва субтитр

- Оддий форматлар ва Expert учун эгаси танлаган Fish Audio овозлари тегишли алоҳида voice-profile файлларида сақланган. Anvarjon учун қисқа API аудио синови ва локал Whisper далили қайд этилган. Confident Uzbek учун аниқ OpenRouter Free синови, тил/талаффуз ва тижорий ҳуқуқ текшируви ҳали керак; овозни қайта танлаш шарт эмас. Тўлиқ намуна тайёрланиб, VTT ва MP3 хешлари текширилиб, эгаси эшитиб тасдиқламагунча профилни approved деб белгиламанг. Тижорий лицензия бўйича эгасининг қайд этилган қарори сақланади; уни мустақил ҳуқуқий тасдиқ деб кўрсатманг.
- Мақсад — ўзбекча TTS ва STT учун $0 API харажати. OpenRouter Free орқали Anvarjon қисқа синови ўтган; янги Expert Confident Uzbek қисқа API синови ва иккала тўлиқ сценарий синови қолган. Провайдер ёки модель ўзгариши мумкин; сифат, бепуллик ва тасдиқланган овоз идентичлиги талаблари ўзгармасин.
- Хитойча иероглифлар, тонлар, ўзбекча интонация ва тиллар ўртасидаги ўтиш тўғри бўлиши шарт. Иероглифларни ўтказиб юборадиган ёки Pinyin'ни нотўғри ўқийдиган вариант таълимий контент учун қабул қилинмасин.
- Оддий форматлар учун Anvarjon №2 сақланди, Expert учун 2026-12-10 да Confident Uzbek №1 танланди (аввалги Uz 2 танловини алмаштиради); тўлиқ намуна тасдиғи алоҳида талаб қилинади. Аниқ жорий идентификаторлар voice-profile файлларида. Агар аввал танланган овоз шу форматга мос бўлса, эгасининг қарорини қайта сўраш шарт эмас; бошқа овозга автоматик ўтилмасин.
- Агар TTS сўзларнинг ҳақиқий ва аниқ вақтларини қайтарса, мавжуд субтитр ва монтаж текширувларидан ўтган ҳолда улардан фойдаланилсин. Амалдаги UZ йўли локал Whisper билан ишлайди: Whisper йўқ бўлса, TTS'дан олдин тўхтатиш керак. Рухсатсиз cloud STT ёки пуллик fallback йўқ. Аниқ вақтлар исботланмасдан тахмин қилинмасин.
- Аввал синовлар: ўзбекча-хитойча аралаш нутқ, тўлиқ видео давомида табиийлик, сўзлар ва вақтлар мослиги. Тасдиқланган аудио сақлансин; STT хатоси учун қайта TTS қилинмасин. Бепул лимит ёки сифат муаммосида фақат шу тил/видео блоклансин; рус ва тожик иши давом этсин. Рухсатсиз пуллик модел ёки бошқа овозга ўтилмасин.
- Рус ва тожик тилларининг амалдаги тасдиқланган овозлари, моделлари ва ишлаш йўли ўзгармасин. Ўзбек тилини қўшиш олдинги аудио ёки видеоларни қайта генерация қилишга сабаб бўлмасин.

## 4. Аккаунтлар ва платформалар

- Мавжуд HSK AI ижтимоий аккаунтлар тизими ва нашр қилиш интеграцияси кенгайтирилсин; янги нашр сервиси ёки параллел аккаунт бошқарув механизми яратилмасин.
- Instagram ва TikTok учун @hskai.uz аккаунтлари ва API йўли текширилган; аниқ жорий маршрут canonical publication map'да. YouTube, Facebook ва Threads ҳали фаол эмас. Ҳар бирида мавжуд ўзбек аккаунти бўлса, аввал шу аккаунт ишлатилсин. Йўқ бўлса, эгасига қайси аккаунт очиш ёки улаш кераклиги аниқ кўрсатилсин. Мавжуд RU/TJ аккаунтига ўзбекча видео автоматик юборилмасин; умумий аккаунтдан фойдаланиш фақат эгасининг аниқ қарори билан.
- Аккаунтларни мавжуд Zernio уланишлари ва стандарт нашр жараёнига қўшиш устувор; аниқ аккаунт, эгаси рухсати, тил, платформа имкониятлари, уланиш ҳолати ва нашр ҳуқуқи ҳақиқий маълумот билан текширилсин. Токенлар ёки махфий маълумотлар режага ёзилмасин. Янги аккаунт очиш, пуллик тариф ёки қўшимча сервис учун рухсат олинсин.
- Ҳар бир платформага мос ўзбекча сарлавҳа, тавсиф, субтитр, муқова, теглар ва CTA ишлатилсин. Бир хил видео мос платформаларда қайта рендер қилинмасдан ишлатилиши мумкин; зарур бўлган ҳақиқий платформа фарқларигина сақлансин.
- Изоҳда HSK калит сўзи орқали шахсий хабар ва изоҳга жавоб бериш функцияси мавжуд бўлган платформаларда ҳозирги механизм қайта ишлатилсин. Ўзбекча хабар ва жавоб табиий бўлсин, ҳақиқий етказилиш синовдан ўтсин. Бундай имконият тасдиқланмаган жойда ваъда қилинмасин; амалдаги платформага мос хавола усули ишлатилсин.
- Telegram ва фото-янгиликлар йўналишининг мавжуд ваколатлари ўзгармасин. Ўзбекча янгилик канали ёки янги автоматик фото-нашр йўналиши зарур бўлса, бу алоҳида эгаси тасдиғи билан мавжуд агент доирасида ҳал қилинсин.
- Ҳар бир янги ўзбекча нашр йўналиши аввал аниқ якуний preview ва эгасининг тасдиғи орқали синовдан ўтсин. Ҳақиқий нашр ва аккаунтга етказилиш текширилсин. Мавжуд ҳафталик автоматик нашр рухсати ўзбекча аккаунтларга ўз-ўзидан кўчмасин. Expert учун амалдаги алоҳида нашр ва тасдиқ қоидалари сақлансин.

## 5. Мавжуд агентлар ва видео ишлаб чиқариш йўли

- Янги агент, алоҳида автоматизация, мустақил календарь ёки алоҳида видео ишлаб чиқариш тизими яратилмасин. Мавжуд агентлар ва уларнинг вазифалари кенгайтирилсин, лекин фақат жорий ваколатлар ва эгаси тасдиғи доирасида.
- UZ default production'га қабул қилингандан кейин Calendar Reserve ўзбекча сценарийларни мавжуд ҳафталик режа ва умумий сценарий манбаларидан тайёрласин; ҳозир фақат аниқ синов учун source-bound UZ материал тайёрланади. Синовдан кейин тил одатий ишлаб чиқаришга қабул қилинса, стандарт режада уч тил биргаликда қамраб олинсин.
- Видео ишлаб чиқарувчи агент ўзбекча вариантни мавжуд сценарий → овоз → сўз вақтлари → визуаллар/монтаж → сифат назорати → preview жараёни орқали тайёрласин; репозиторийдаги амалдаги босқичлар тартиби сақлансин. Битта буйруқ билан одатий танланган тиллар, ёки алоҳида фақат ўзбекча видео тайёрлаш мумкин бўлсин.
- Hafta Rejachisi ўзбек тилини фақат тўлиқ синов ва эгасининг автоматик нашрга алоҳида рухсатидан сўнг мавжуд ҳафталик ишга қўшсин. Бир тилдаги носозлик бошқа тилларнинг тайёрланиши ёки рухсат берилган нашрини тўхтатмасин.
- Feedback агент ўзбекча аккаунтлар ва контент натижаларини мавжуд таҳлил тизимида алоҳида тил/платформа/формат кесимида баҳоласин. Кўришлар автоматик равишда конверсия деб ҳисобланмасин. Ҳар бир формат ўз мақсадига мос метрикалар билан баҳолансин. Янги мустақил ҳисобот ёки агент яратилмасин.

## 6. Амалга ошириш кетма-кетлиги

1. Жорий main ва очиқ ишларни текшириш; мавжуд тиллар, платформалар, провайдерлар ва умумий ресурсларни қайта ишлатиш мумкин бўлган жойларни аниқлаш. Ишлаб турган қисмга тегмаслик.
2. Ўзбекча овоз ва субтитрларни синовдан ўтказиш; оддий таълимий видео ва Expert видеоси учун алоҳида намуналар тайёрлаб, овозларни эгасига тасдиқлатиш. Бепул ишлаш ва лицензия далилини қайд этиш.
3. Ўзбек тилини мавжуд контент ва видео ишлаб чиқариш механизмига синов режимида интеграция қилиш. Барча тўрт форматда сценарийдан якуний preview'гача ишлашини текшириш; RU/TJ натижалари бузилмаганини тасдиқлаш.
4. Ўзбекча аккаунтларни аниқлаш ва мавжуд нашр тизимига улаш. Аккаунт, контент, CTA ва ҳуқуқлар текширувидан кейин ҳар бир йўналишда эгаси тасдиқлаган синов нашри ва ҳақиқий натижа далилини олиш.
5. Мавжуд календарь, агентлар ва статистикага ўзбек тилини босқичма-босқич қўшиш. Синов ва эгаси қароридан кейин одатий тиллар қаторида фаоллаштириш. Автоматик нашр алоҳида тасдиқдан кейин.
6. Амалдаги canonical қоидалар ва ҳужжатларда фақат зарур ўзгаришларни киритиш, эски зиддиятларни бартараф қилиш, тегишли тестлар ва мажбурий CI'ни ўтказиш. Натижани main'да текшириш. Очиқ қолган хавфлар ва аниқ блокерларни мавжуд иш кузатувига ёзиш.

## 7. Қабул қилиш мезонлари

Қуйидагилар якуний талаблар, бажарилган ишлар рўйхати эмас. PR #115 да 5 та source-bound UZ сценарий тўрт форматни қамраб олади. Live-event track/cover, янги Expert овозининг API/лицензия текшируви, designated sample ва локал Whisper MP3/VTT, эгаси тасдиғи, preview ва аниқ нашр далили керак. Охирги CI натижасини PR checks'дан олинг; эски RU/TJ архив артефактлари оддий CI дан ажратилган, тарихий ручной review учун ҳали мавжуд эмас.

- Ўзбек тили мавжуд тизимда учинчи тил сифатида ишлайди; алоҳида сўровда ҳам, тасдиқланган умумий иш жараёнида ҳам тайёрланади.
- Тўрт форматда ҳақиқий видеолар тайёрланади; ўзбекча нутқ ва хитойча талаффуз тўғри, овоз эгаси томонидан тасдиқланган, субтитр ва визуаллар ҳақиқий сўз вақтларига мос.
- Овоз ва субтитр учун API харажати нол экани ҳақиқий синов билан тасдиқланган ёки блокер аниқ кўрсатилган; яширин пуллик захира йўқ.
- Фақат тасдиқланган ўзбек аккаунтларига тўғри платформа йўналишлари орқали видео юборилади; ҳақиқий нашр далили ва аккаунт кесимида натижалар мавжуд.
- Рус ва тожик контенти, аккаунтлари, тасдиқланган овозлари, календарь ва тарихий материаллари бузилмаган. Бир тилдаги хатолик бошқасига тарқалмайди.
- Ортиқча дубликат код, параллел тизим, мустақил агент, календарь ёки кераксиз сервис йўқ. Амалдаги умумий ресурслар максимал қайта ишлатилган.
- Барча тегишли текширувлар ва мажбурий CI ўтган; реал видео ва нашр синовлари алоҳида далил билан тасдиқланган. Синовдан ўтмаган қисм бажарилган деб ҳисобланмайди.

**Асосий принцип:** Ўзбек тилини янги лойиҳа сифатида эмас, мавжуд HSK AI контент тизимининг табиий кенгайтмаси сифатида қўшиш. Ушбу режани амалга оширишда жорий main асосий ҳақиқат манбаи; техник ечимлар эскириб қолмаслиги учун бу ҳужжатда код, аниқ конфигурация, аккаунт идентификаторлари ёки қатъий модель версиялари белгиланмайди.

## 8. Local sinovga topshirish (2026-12-10)

**Branch:** `integrate_uzbek_language` / PR #115. Avval `git status --short`, `git fetch origin`, branchning eng yangi commitini tekshiring. `requireFreshGitMain` main va joriy remote branch ancestor bo‘lishini talab qiladi; uni chetlab o‘tmang. Lokal testlar egasiga qoldirilgan; yangi API xarajati yoki nashr yo‘q.

| Format | Source ID | Holat |
|---|---|---|
| 1 — lesson | `xiang-vs-yao-order-20261211` | UZ source + live-event track + cover; designated Anvarjon sample |
| 2 — ad | `dictionary-search-menu-20261210` | UZ source + track + cover; real UZ dictionary capture REQUIRED |
| 3 — series | `na-choice-platform-20261212` / `na-answer-platform-20261213` | Both UZ source + track + covers; no CTA; UZ scene gate required |
| 4 — Expert | `expert-real-conversation` | UZ source + track + cover; designated Confident Uzbek candidate |

**Lokal tartib:**

1. `cd hsk-tu-vous`; dependency lock bo‘yicha `npm ci`; `command -v whisper-cli`, `ffmpeg -version`, `ffprobe -version`. Existing local Whisper model `whisper-large-v3-turbo` and OpenRouter Free credential setup bo‘yicha project runbook'ni o‘qing. Hech qachon key/tokenni logga chiqarmang. `npm run check:consistency`, `npm run lint`, `node --test scripts/uzbek-integration.test.mjs scripts/live-event-scenes.test.mjs scripts/live-event-plan.test.mjs` — local validation (not executed in preparation).
2. Primary sample: `HSK_CONTENT_LANGUAGE=uz npm run content:draft -- xiang-vs-yao-order-20261211`. `node scripts/live-event-check.mjs xiang-vs-yao-order-20261211 --lang uz`. Use existing `approve_voice_model_for_sample` with `language:uz`, `confirmation:Tasdiqlayman`, `ttsModel:fish-audio/s3-pro:free`, `episodeId:xiang-vs-yao-order-20261211`, actual owner wording from this chat (owner retained Anvarjon and explicitly said local testing). Do not approve the full voice yet. Run `HSK_CONTENT_LANGUAGE=uz npm run content:voice -- xiang-vs-yao-order-20261211`; inspect preserved MP3/VTT, exact word alignment and Chinese pronunciation. Use existing `approve_voice_profile` only after exact MP3/VTT listening and hashes.
3. Expert: keep `44ad146afad04e4e99a7b98b8f97106f` (Confident Uzbek); catalog language label mismatch requires capability and commercial rights verification for this exact voice, no paid fallback. Use `authorize_expert_voice_sample` only with actual exact capability evidence, computed config hash and owner wording, `language:uz`, `episodeId:expert-real-conversation`. `npm run content:make -- expert-real-conversation --language uz` prepares only the designated audition while pending; use `get_expert_voice_sample`, then exact `approve_expert_voice_sample` after owner listening and audio/caption hashes. Do not regenerate existing verified takes. Voice choice alone is not sample approval.
4. Capture the genuine current Uzbek dictionary search/results from the real app (no Russian translation, fake UI, account secrets or private information). Old image and crop are explicitly blocked; update the two promo source capture records and the two live-event `screen` assets/crops together using actual image dimensions. Clear `limitations` only after inspection. Verify real @hskai.uz Instagram profile link and browser route; replace any old @hskai.app screenshots in the UZ CTA visual template with exact UZ captures where needed. UZ lesson live-event CTA uses neutral pointer guidance, not fake screens. No HSK DM claim.
5. After exact primary/Expert approvals and capture verification, run `npm run content:make -- 2026-12-11 --language uz`, `npm run content:make -- 2026-12-10 --language uz`, `npm run content:make -- 2026-12-12 --language uz`, `npm run content:make -- 2026-12-13 --language uz`, `npm run content:make -- expert-real-conversation --language uz`. Inspect actual MP4/cover, safe band, cue timing, scene gate, pronunciation and export metadata. Use `node scripts/live-event-check.mjs <id> --lang uz --stills` after cue timeline exists. No upload or scheduling without separate exact preview approval; use existing `content:publish` and verified account receipt only. UZ Instagram/TikTok routes ready, other platforms disabled, default production remains RU/TJ.

### 8.1. Remote va lokal ishlar chegarasi (2026-12-10)

Remote: locale-aware authored-track CI, source/track hash validation, scene-gate validation, existing branding paths, exact Instagram/TikTok routing, conservative inbox draft logic. No media claims based on static CI.

Local: genuine UZ dictionary screens under `public/promo-captures/uz/` and exact UZ platform-route screenshots under `public/cta/` (matching templates); verify current crops; Anvarjon and Confident Uzbek exact free capability/licensing and authorized full samples; local Whisper alignment; five real previews/cover files; exact owner approval before any actual post. Verify publication readback and comment/DM delivery separately. Default UZ/standing publication activation requires separate real acceptance and owner authorization. No paid fallback or fake UI. Official logos stay under `public/branding/`.
