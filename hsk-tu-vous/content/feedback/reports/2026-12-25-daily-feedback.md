# Контент натижалари — 2026-12-25

## OBSERVATION — кузатилгани
- Манба: Kantent `a61fc5e5835f0d4ccfb0f282d2ff9dc3e37205d1`. Шу кунги ҳисобот йўқлиги текширилди; predecessor paused, successor active. Friday кунлик цикл; душанбалик тарихий A/B бажарилмади.
- Давр: 2026-11-25 — 2026-12-25 нашр cohort’и. 7 credential group, 13 аниқ video account/platform connected. Ҳар аккаунтнинг authenticated native feed’и ўқилди; 30 кунлик cohort доирасида pagination тугаган. Telegram ва статик image/carousel видео таҳлилидан чиқарилди.
- 187 алоҳида generic video analytics GET, provider хато 0. Generic endpoint post metric-update вақтини бермайди; бу натижалар янги dated observation сифатида сақланмади. Native RU analytics икки саҳифада 63 қатор: 5 static чиқарилди, 58 video. 3 аниқ post/window/update timestamp ва metrics такрори no-op; 55 янги lifetime snapshot: Instagram 28, YouTube 27.
- Янги snapshot’лар 2026-12-25 00:37:15.954 UTC’да йиғилди. IG metric-update 2026-12-24 00:10:27 — 20:08:01 UTC; YT 03:59:15 — 23:58:49 UTC. Кейинги generic GET ва QA GET янгироқ cumulative қиймат қайтариши мумкин; аввалги immutable snapshot алмаштирилмади. Native overview `syncTriggered:true` деди; force-refresh йўқ.
- 35 exact approved account/post/media registry’га боғланди, 20 номаълум. Сарлавҳа/санадан attribution тузилмади. 31 candidate’да analytics publication вақти verified ledger/authenticated feed вақтидан фарқ қилади: canonical publishedAt сақланди, analytics вақти алоҳида provenance’да. Ҳаммаси lifetime, сохта 24h/7d йўқ.
- 1294 тарихий +55 янги =1349 observation exact current-main validateDataset’дан ўтди; duplicate 0. 277 mapping validatePublicationMapping’дан ўтди; applyPublicationMappings exact registry’дангина фойдаланди. YouTube reach/saves/shares/watch/skip/follows null. QA unsupported follows zero’ни топди; 27 YT candidate follows null қилиб қайта валидациядан ўтказилди. Бошқа қийматлар ўзгармади.

| Канал | Generic video GET |
| --- | ---: |
| tiktok / hskai.uz | 6 |
| instagram / hskai.uz | 6 |
| instagram / kh.akbarjonn | 5 |
| tiktok / kh.akbarjonn | 5 |
| tiktok / hskai.tj | 10 |
| facebook / Akbarholturaev | 10 |
| threads / hskai.app | 19 |
| facebook / HSK AI | 17 |
| instagram / hskai.tj | 14 |
| youtube / hskai-tj | 10 |
| instagram / hskai.app | 31 |
| youtube / hskai-app | 27 |
| tiktok / hskai.app | 27 |

- [Expert қўлёзув Instagram](https://www.instagram.com/reel/DguUi9NqK--/): generic cumulative 32998 views, 25173 reach, 1127 saves, 619 shares. Post metric-update вақти йўқ; янги dated observation ёки назоратли самара эмас. Алоҳида secondary Expert TikTok 4310 views; бошқа secondary Expert Instagram Pinyin 4767 views. RU primary TikTok’даги exact ledger-matched `expert-pinyin-independence` алоҳида 8458 views. Аккаунтлар аралаштирилмади.
- Боғланмаган RU TikTok роликлари 16089 /8555 views, RU YouTube 4632 views. Exact source/media attributionсиз Discovery ғалабаси ёки сценарий тизимининг самараси деб ҳисобланмади. Views/install/revenue attribution йўқ.

## COMMENTS — фақат ўқилди
- 13 scope индекс, 77 root GET, 3 тўлиқ TikTok reply GET: provider хато 0, pagination тугаган. 169 root ва 155 reply: 126 root’да owner reply топилди, 7 root эганики, 36 root’да owner reply олинмади. Бу 36 тасдиқланган жавобсиз backlog эмас.
- Instagram’да индекс comment count мусбат бўлган бир пост root қайтармади; coverage unknown. UZ TikTok ва RU Threads индекси бўш; бу барча фаоллик нол дегани эмас. Cutoff ўзгаргани учун кечаги aggregate’дан айириш орқали янги изоҳ сони чиқарилмади.
- Ўрнатиш, тўлов ва бепул тарифга оид мавзулар бор; янги шошилинч хавф тасдиқланмади. Индивидуал comment/user ID, матн ва профиллар ҳисоботга киритилмади. Public reply, DM, реакция ва модерация: 0. Support Worker ягона автоматик юборувчи.

| Канал | Root | Reply | Owner reply | Эганики | Owner reply олинмади |
| --- | ---: | ---: | ---: | ---: | ---: |
| instagram:hskai.uz | 6 | 5 | 5 | 0 | 1 |
| instagram:kh.akbarjonn | 13 | 7 | 5 | 0 | 8 |
| tiktok:kh.akbarjonn | 6 | 5 | 5 | 0 | 1 |
| tiktok:hskai.tj | 3 | 3 | 3 | 0 | 0 |
| facebook:Akbarholturaev | 6 | 0 | 0 | 4 | 2 |
| facebook:HSK AI | 6 | 1 | 1 | 0 | 5 |
| instagram:hskai.tj | 29 | 22 | 22 | 2 | 5 |
| youtube:hskai-tj | 7 | 5 | 5 | 0 | 2 |
| instagram:hskai.app | 46 | 43 | 42 | 0 | 4 |
| youtube:hskai-app | 19 | 19 | 18 | 0 | 1 |
| tiktok:hskai.app | 28 | 45 | 20 | 1 | 7 |

## HYPOTHESIS — фараз
- Аниқ ўқиш муаммоси ва кўринадиган ечимли Expert роликларида йўналишли қизиқиш сақланмоқда. Бу турли ёшдаги cumulative натижалар, тенг вақтли эксперимент ёки download/даромад таъсири эмас. Янги production/editorial қарор йўқ.

## EXPERIMENT — кунлик таҳлил
- Аниқ main pure analyzer/dependencies текширилган функция танаcини ўзгартирмасдан ишлатилди; 1349 observations, 277 mappings. AsOf 00:37:15.954 UTC: recent post/windows 106, comparable fixed-window group 0, insufficient-evidence, no-automatic-winner. Бу автоматик adoption учун далил эмас.
- Мустақил QA exact pure Discovery/series функцияларини қайта ҳисоблади: RU quick-challenge retry-new-topic; RU real-life-conflict await-existing-attempt; RU visual-contrast retry-new-topic; TG quick-challenge await-data; TG real-life-conflict retry-new-topic. Тасдиқланган actionable hit 0; 8 unattributed threshold diagnostic attribution ўрнини босмайди. Canonical ≥3000 views/≥72h; IG skip ≥65% hit эмас.
- Serial groups 21, exact 7d pair 0, бир тарихий 72–96h lifetime pair йўналишли. Verified post-follows/1000 ёки returning viewers исботланмади; legacy тарихиётдаги YouTube follows zero’си янги metric далили эмас.
- Мустақил QA exact readVarietyResults’ни 34 blob-verified lesson-art manifest, canonical policy ва 1349 raw observation билан ишлатди: `vv-setting-group-v1` A=0, B=0, insufficient-evidence. Policy/registry ўзгармади.
- Мустақил QA calendar’нинг 2026-12-28 — 2027-01-03 горизонтида 7 typed slot’ни текширди, validateScheduledContent errors 0. 24 декабрдаги тўлиқ 7/7 source readiness’дан кейин buffer input’лари ўзгармаган, горизонт бир хил; бу бугунги янги full CLI execution эмас.
- Read-only CLI’лар тўлиқ Mac checkout’да бу циклда ишлатилмади; cloud’да текширилган exact pure validator/analyzer функциялари ишлатилди. 24 декабрдаги 7/7 source buffer натижаси бугунги fresh CLI синови деб кўрсатилмади. Audio/render/phone-size QA қилинмади; source/policy ўзгариши йўқ.

## DECISION — қарор ва очиқ жойлар
- 134 approved incomplete ledger row exact authenticated GET: 132 scheduled, 2 historical Facebook failed; account/platform mismatch 0, provider хато 0. Аниқ reconcileProviderReadbacks 132 scheduled’ни no-op қайтарди; updated 0, registry JSON-equivalent. Failed state runtime’да қабул қилинмайди: сохта status ёзилмади. Тарихий FB хатолар янги outage эмас.
- Базавий main push CI [51471931869](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/51471931869): semantic-foundation SUCCESS, consistency фақат inherited test9 `content/locales/tg/episodes/expert-100day-001.json` ENOENT (48 tests/1 fail). Мустақил QA қайта тасдиқлади; Feedback source’ни тузатмади. Янги commit бўлса root exact post-write CI’ни текшириши керак.
- 2 immutable observation candidate (Instagram 28, YouTube 27) ва шу ҳисобот тайёр. Root remote’га сақласа fresh main/path ва exact byte readback талаб қилинади. Бу ҳисоботнинг ўзи remote save/CI success далили эмас. Code/calendar/source/queue/provider mutations ва social sends: 0.
