# Контент натижалари — 2026-12-26

## OBSERVATION — кузатилгани
- Манба: Kantent `79b2420f0613453386ef09f4d2bd12ebcaa938b8`. Шу кунги 3 target path мавжуд эмаслиги текширилди; тўхтатилган predecessor paused. Шанба кунлик цикл, душанбалик тарихий A/B бажарилмади. Analyst ва мустақил QA: actual Astra launch account’да unsupported; рухсат берилган GPT-6.1 Sol xhigh ишлатилди.
- Давр: 2026-11-26 — 2026-12-26 нашр cohort’и, analysis asOf `2026-12-26T00:00:49.437Z`. 7 credential group ва 13 canonical video scope текширилди. 9 scope connected; **4 scope needs_reconnection**: Instagram UZ @hskai.uz, Instagram TJ @hskai.tj, Facebook TJ Akbarholturaev, Facebook RU HSK AI. Мустақил QA худди шу ҳолатларни қайта тасдиқлади. Уларнинг live analytics/comments endpoint’лари синаб кўрилмади ва қайта уланишга уринилмади. Бу нашрлар албатта йиқилди деган далил эмас; уларнинг янги coverage’и номаълум.
- 9 connected scope authenticated native feed’и ўқилди; 30 кунлик cohort учун барча returned pagination тугаган. Telegram ва static image/carousel video таҳлилидан чиқарилди.
- 143 алоҳида generic video analytics GET: provider хато 0. Generic endpoint post metric-update вақтини бермайди, шунинг учун бу ўқишлар янги dated observation сифатида сақлашга ишлатилмади.

| Connected канал | Generic video GET |
| --- | ---: |
| tiktok / hskai.uz | 7 |
| instagram / kh.akbarjonn | 5 |
| tiktok / kh.akbarjonn | 5 |
| tiktok / hskai.tj | 10 |
| threads / hskai.app | 20 |
| youtube / hskai-tj | 10 |
| instagram / hskai.app | 32 |
| youtube / hskai-app | 27 |
| tiktok / hskai.app | 27 |

- Native RU analytics 2 саҳифа, 64 қатор: 5 static чиқарилди, 59 video. 12 exact post/window/normalized metric timestamp ва metrics такрори no-op; 47 янги genuine lifetime snapshot: Instagram 32, YouTube 15. Same-timestamp conflicting metrics 0; unavailable/pending native snapshot 0.
- Янги snapshot collection `2026-12-26T00:00:49.437Z`. IG per-post metric-update 2026-12-25 00:29:01 — 23:58:29 UTC; YT 08:01:46 — 19:55:18 UTC. Native overview биринчи ordinary read’да `syncTriggered:true` деди; force-refresh йўқ. Кечроқ generic/QA қийматлари cumulative ўсиши мумкин, immutable source snapshot алмаштирилмади.
- 24 observation exact approved account/post/media registry’га боғланди, 23 номаълум. Сарлавҳа, сана ёки ўхшаш расмдан attribution тузилмади. 22 candidate’да analytics publication вақти canonical verified ledger/native feed вақтидан фарқ қилади; canonical publishedAt сақланди, analytics вақти source provenance’да алоҳида.
- 126 тарихиёт файлидаги 1349 +47 янги =1396 observation exact current-main validateDataset’дан ўтди, normalized timestamp duplicate 0. 277 mapping exact validatePublicationMapping PASS. Мустақил QA ҳаммасини алоҳида қайта ҳисоблади. Ҳаммаси lifetime; сохта 24h/7d йўқ. YouTube reach/saves/shares/avgWatch/skip/follows null, generic default zero далил деб олинмади. Hook/HSK/format/storytelling исботланмаган жойларда null қолди.
- [Expert қўлёзув Instagram](https://www.instagram.com/reel/DguUi9NqK--/): generic cumulative 33202 views, 25309 reach, 1141 saves, 621 shares. Update timestamp йўқ; бу янги dated observation ёки назоратли самара эмас. Алоҳида secondary Expert TikTok 4310 views; secondary Expert Instagram Pinyin 4769 views. RU primary TikTok exact mapped expert-pinyin-independence 8717 views. Аккаунтлар қўшилмади.
- Боғланмаган RU TikTok 16682 /8996 views, RU YouTube 4671 views йўналишли. Exact source/media receiptсиз Discovery ғалабаси ёки сценарий тизими самараси деб ҳисобланмади. Views → install/revenue attribution йўқ.

## COMMENTS — фақат ўқилди
- 9 connected scope index, 54 root GET ва 2 тўлиқ TikTok reply GET: хато 0, returned pagination тугаган. 4 reconnect scope ўқилмаган; нол деб ҳисобланмади.
- 120 root ва 115 reply: 96 root’да owner reply топилди, 1 root эганики, 23 root’да owner reply олинмади. Бу 23 тасдиқланган жавобсиз backlog эмас. Instagram’да count мусбат бўлган 1 пост root қайтармади; coverage unknown. UZ TikTok ва Threads root натижаси бўш, барча фаоллик нол дегани эмас.
- Аввалги кун 13 scope, бугун 9 scope ва rolling cutoff бошқа; aggregate’ларни айириб янги/йўқолган изоҳ сони чиқарилмади. Ўрнатиш, нарх, бепуллик, offline ва ўқиш методига оид саволлар бор; янги шошилинч хавф тасдиқланмади. Индивидуал comment/user ID, матн ёки профил ҳисоботга киритилмади. Social reply/DM/реакция/модерация 0, Support Worker ягона автоматик юборувчи.
- Support S6’нинг actual cutover ва authenticated private export freshness бу циклда тасдиқланмаган; Zernio results private Support cohort ўрнига қўйилмади, S6 recommendations йўқ.

| Connected канал | Root | Reply | Owner reply | Эганики | Owner reply олинмади |
| --- | ---: | ---: | ---: | ---: | ---: |
| tiktok:hskai.uz | 0 | 0 | 0 | 0 | 0 |
| instagram:kh.akbarjonn | 13 | 7 | 5 | 0 | 8 |
| tiktok:kh.akbarjonn | 6 | 5 | 5 | 0 | 1 |
| tiktok:hskai.tj | 3 | 3 | 3 | 0 | 0 |
| threads:hskai.app | 0 | 0 | 0 | 0 | 0 |
| youtube:hskai-tj | 7 | 5 | 5 | 0 | 2 |
| instagram:hskai.app | 46 | 43 | 42 | 0 | 4 |
| youtube:hskai-app | 19 | 19 | 18 | 0 | 1 |
| tiktok:hskai.app | 26 | 33 | 18 | 1 | 7 |

## HYPOTHESIS — фараз
- Аниқ ўқиш муаммоси ва кўринадиган ечимли Expert роликларида йўналишли қизиқиш сақланмоқда. Бу турли ёшдаги cumulative маълумот, тенг вақтли эксперимент ёки download/даромад таъсири эмас. Бугунги coverage камайиши аудитория пасайганини кўрсатмайди: 4 connection янгиланиши керак.

## EXPERIMENT — кунлик таҳлил
- Exact main pure analyzer/dependencies танаси ўзгартирилмасдан V8’да ишлатилди. 1396 observations, 277 mappings; recent post/windows 105, comparable fixed-window group 0, insufficient-evidence, no-automatic-winner.
- Exact Discovery қайта ҳисоб: RU quick-challenge retry-new-topic; RU real-life-conflict await-existing-attempt; RU visual-contrast retry-new-topic; TG quick-challenge await-data; TG real-life-conflict retry-new-topic. Actionable verified hit 0; 8 unattributed threshold diagnostic attribution ўрнини босмайди. Canonical ≥3000 views/≥72h, IG skip ≥65% hit эмас. Missing reconnect data miss деб олинмади; assignment/policy ўзгармади.
- Exact serialReadbacks: 21 group, exact 7d pair 0; 1 тарихий 72–96h lifetime pair descriptive. Returning viewers, causal continuation ёки post-follows lift исботланмади; тарихий YT follows default zero янги metric далили эмас.
- Мустақил QA 34 blob-verified lesson-art manifest ва exact readVarietyResults билан vv-setting-group-v1 A=0, B=0, insufficient-evidence натижасини тасдиқлади.
- Exact validateScheduledContent errors 0; next full week 2026-12-28 — 2027-01-03, 7 typed slot. Dec24 full 7/7 source-readiness receipt’дан кейин buffer source input’лари ўзгармаган, горизонт бир хил. Бу бугунги янги full content:buffer CLI синови эмас.
- Mac offline: local implementation, full checkout CLI, audio/render/device QA бажарилмади. Рухсат этилган connected-source reads ва exact pure code execution давом этди; код/production мутацияси йўқ.

## DECISION — қарор ва очиқ жойлар
- 134 approved incomplete ledger row’дан 94 connected-account exact Zernio GET: ҳаммаси scheduled/no-op; mismatch 0, provider хато 0. Reconnect scope’лардаги 40 row blocked/skipped, эски status’лар live қайта тасдиқланди деб айтилмади. Exact reconcileProviderReadbacks 94 unchanged, updated 0; registry JSON-equivalent, ҳеч нарса сақланмади.
- Базавий main push CI [51696473577](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/51696473577): semantic-foundation SUCCESS; consistency Check validator tests inherited test #9 ENOENT `content/locales/tg/episodes/expert-100day-001.json` сабабли failure (48 tests, 47 pass, 1 fail). Кейинги feedback CI step skipped. Янгидан green CI деб айтилмади, бу lane source’ни тузатмади.
- 2 immutable observation candidate ва шу report тайёр; independent QA exact bytes/provenance ва validators’ни текширди. Root remote save қилса fresh main/path ва byte readback, кейин exact post-write CI талаб қилинади. Бу ҳисобот remote save ёки кейинги CI success далили эмас.
- Кейинги қадам: 4 connection’ни эгаси орқали қайта улаш; сўнг одатий кейинги циклда янги coverage’ни текшириш. Calendar, source, CTA, creative registry, queue, schedules, publishing/reupload ёки social send ўзгармади. Янги verified Discovery winner йўқ; янги material blocker — 4 account needs_reconnection.
