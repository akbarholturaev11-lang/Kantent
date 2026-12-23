# Контент натижалари — 2026-12-23

## OBSERVATION — кузатилгани
- Манба: Kantent `478a55d80779d747b3474f6596c99347703d6d38`. Ҳамон шу main; янги report/observation файллари ҳали GitHub’га ёзилмаган. Жорий main push CI `50931832268`да consistency қизил, semantic-foundation яшил. Мустақил QA тасдиқлаган аввалги сабаб: test 9, йўқ `content/locales/tg/episodes/expert-100day-001.json`. Бу аналитика маълумоти сабаб чиққан янги хато эмас; мазкур йўналиш уни тузатмади.
- Давр: 2026-11-23 дан 2026-12-23 гача нашр қилинган видеолар. 7 credential group орқали 13 аниқ аккаунтнинг жонли уланиши ва account/platform LIST натижалари текширилди. Telegram ва статик image/carousel аналитикадан чиқарилди.
- 179 видео учун алоҳида generic analytics GET: provider хато 0. Бу 179 га қўшимча 56 та алоҳида видео дегани эмас: RU native analytics 2 саҳифада 61 қатор қайтарди, 5 та image/carousel чиқарилди. Ўша 56 видео учун янгиланиш вақти бор cumulative snapshot олинди: Instagram 29, YouTube 27; 41 аниқ тасдиқланган account/post/media реестрига боғланган, 15 номаълум. Сана ёки сарлавҳадан identity тузилмади.
- 123 generic натижа учун алоҳида post metric-update timestamp йўқ; улар қамров/йўналишли натижа, янги вақтли snapshot сифатида сақланмади. Native overview `syncTriggered:false`; мажбурий refresh ишлатилмади. Provider update вақтлари Instagram 2026-12-22 03:56:19 — 2026-12-23 00:00:18 UTC; YouTube 04:01:25 — 00:02:05 UTC. Бу бир вақтдаги кунлик ўсиш эмас.
- Янги 56 та snapshot exact current-main `validateDataset` ва `applyPublicationMappings`дан ўтди. Мустақил QA барча 1195 тарихий + 56 янги = 1251 кузатувни текширди: duplicate 0, provenance/identity/metric mismatch 0. 277 реестр қатори canonical `validatePublicationMapping`дан ўтди. YouTube reach/save/share/watch/follow йўқ қийматлари null қолди, generic zero билан тўлдирилмади.
- 46 native analytics publication timestamp’и canonical ledger ёки authenticated Posts LIST вақтидан фарқ қилади. Canonical publishedAt сақланди; analytics вақти source’да алоҳида. Барча янги кузатувлар lifetime, сохта 24h/7d йўқ.

| Канал | Видео |
| --- | ---: |
| instagram / hskai.app | 29 |
| youtube / hskai-app | 27 |
| tiktok / hskai.app | 27 |
| threads / hskai.app | 17 |
| facebook / HSK AI | 15 |
| instagram / hskai.tj | 14 |
| youtube / hskai-tj | 11 |
| tiktok / hskai.tj | 10 |
| facebook / Akbarholturaev | 11 |
| instagram / kh.akbarjonn | 5 |
| tiktok / kh.akbarjonn | 5 |
| tiktok / hskai.uz | 4 |
| instagram / hskai.uz | 4 |

- [Expert қўлёзув Instagram](https://www.instagram.com/reel/DguUi9NqK--/): generic cumulative 32 518 кўриш. Бу endpointда post-update вақти йўқ ва кечаги generic қиймат билан бир хил; янги dated snapshot ёки кунлик ўсиш эмас.
- [Боғланмаган RU TikTok](https://www.tiktok.com/@hskai.app/video/7716621466917178644): 15 198 кўриш. [Бошқа боғланмаган RU TikTok](https://www.tiktok.com/@hskai.app/video/7721293258923461889): 7553 кўриш; [RU YouTube](https://www.youtube.com/watch?v=j2RXM-kTCxs): 4243. Улар exact media/source attributionсиз; мақсадли Discovery дарси ғалабаси ёки янги сценарий тизими натижаси эмас. Аккаунт, ёш ва форматларни аралаштириб рейтинг/сабаб яратилмади.

## COMMENTS — фақат ўқилди
- 13 account-scope индекс, 77 root GET ва 3 қўшимча TikTok reply GET; барча pagination тугаган, provider хато 0. Қайтган 166 root ва 153 reply: 122 rootда owner reply топилди, 7 root эганики, 37 rootда owner reply олинмади. Охирги сон ҳақиқатан жавобсиз дегани эмас.
- Instagram’да индекс мусбат comment count кўрсатган бир пост root қайтармади; қамров номаълум. UZ TikTok ва RU Threads индекси бўш; бу бутун платформада нол фаоллик дегани эмас.
- Тўлов/бепул тариф, ўрнатиш, интернетсиз ишлаш ва кириш мавзулари агрегат кўринишида учради. Янги шошилинч хавфли ҳолат тасдиқланмади. Индивидуал матн, профил ёки comment ID ҳисоботга киритилмади.
- Жавоб, DM, реакция ва модерация амаллари: 0. Support Worker ягона автоматик юборувчи бўлиб қолади.

| Канал | Root | Reply | Owner reply | Эганики | Owner reply олинмади |
| --- | ---: | ---: | ---: | ---: | ---: |
| instagram:hskai.app | 44 | 41 | 40 | 0 | 4 |
| youtube:hskai-app | 19 | 16 | 15 | 0 | 4 |
| tiktok:hskai.app | 28 | 48 | 21 | 1 | 6 |
| facebook:HSK AI | 6 | 1 | 1 | 0 | 5 |
| instagram:hskai.tj | 29 | 22 | 22 | 2 | 5 |
| youtube:hskai-tj | 7 | 5 | 5 | 0 | 2 |
| tiktok:hskai.tj | 3 | 3 | 3 | 0 | 0 |
| facebook:Akbarholturaev | 6 | 0 | 0 | 4 | 2 |
| instagram:kh.akbarjonn | 13 | 7 | 5 | 0 | 8 |
| tiktok:kh.akbarjonn | 6 | 5 | 5 | 0 | 1 |
| instagram:hskai.uz | 5 | 5 | 5 | 0 | 0 |

## HYPOTHESIS — фараз
- Аниқ ўқиш муаммоси/мисолни кўрсатадиган Expert роликлари йўналишли қизиқишни сақлаяпти. Тенг вақтли, бир хил аккаунт/форматдаги назоратли маълумот етарли эмас. Бу causal lift, download, фойдаланувчи ёки даромад атрибуцияси эмас.

## EXPERIMENT — кунлик таҳлил
- Чоршанба: душанбалик тарихий A/B кўриги бажарилмади. Ўша exact canonical validation/analyzer декларациялари hosted JS’да текширилди; filesystem/import/CLI side effect ишлатилмади. Mac офлайн бўлгани учун маҳаллий CLI ёки тест suite бажарилди деб айтилмайди.
- Мустақил exact pure analyzer: барча 1251 кузатувда eligible recent post/windows 112, comparable fixed-window groups 0; `insufficient-evidence`, `no-automatic-winner`.
- Exact pure `evaluateDiscovery` натижаси ўзгармади: RU quick-challenge/visual-contrast — retry-new-topic; RU real-life-conflict — await-existing-attempt; TJ quick-challenge — await-data; TJ real-life-conflict — retry-new-topic. Тасдиқланган actionable hit 0. Меъёр canonical policy: views ≥3000, age ≥72 соат; Instagram skip rate ≥65% hit эмас. Unmapped кўришлар threshold’дан ўтиши мослик далилини алмаштирмайди.
- Exact pure `serialReadbacks`: 21 гуруҳ ўзгармаган, exact 7d pair 0, бир тарихий 72–96h lifetime pair диагностик; янги serial follows/retention далили йўқ. Continuation returning viewers эмас.
- `content:variety -- --results` CLI бугун бажарилмади; canonical vv-setting-group-v1 paused, янги fixed 7d observation йўқ. Янгиланган visual-variety winner ёки 7d lift ҳақида хулоса йўқ.

## DECISION — қарор ва очиқ жойлар
- 277 реестр қатори текширилди; барча 134 та нотўлиқ approved қатор exact authenticated GET орқали ўқилди: 132 scheduled, 2 historical failed, account/platform mismatch 0. Икки Facebook хато аввалгидай page access ва password-change: уларнинг error timestamp’и йўқ, янги outage деб кўрсатилмади. Ҳозирги account connection connected; бу historical post’ни қайта юборишга рухсат эмас. Реестрга ўзгариш керак эмас; қайта нашр/янги пост йўқ.
- Бугун `content:buffer`нинг тўлиқ CLI readiness натижаси олинмади; кечаги 5/7 ни янги текширув деб такрорламаймиз. 29 декабрь `cafe-order-voice-20261229` ва 31 декабрь `dictionary-pinyin-lookup-20261231` учун барча RU/TG/UZ plan файллари, exact pure `validatePromoPlan`, localized source binding ва 6 referenced capture/evidence PNG GitHub файллари қайта текширилди: мавжуд, структура ва binding ўтди. Бу барча 7 source readiness, ҳақиқий screenshot мазмуни ёки render gate тўлиқ ўтди дегани эмас. Аввалги 5/7 сабабини қайта ишлаб чиқармагунча шу икки кунни йўқ сценарий/янги blocker деб кўрсатмаймиз; Calendar/production source’лари ўзгармади.
- Support S6 private aggregate: authenticated object reader/cutover export receipt бу циклда мавжуд эмас, cohort unknown. Zernio унинг ўрнига қўйилмади; raw private payload ўқилмади/нашр қилинмади.
- Янги 2 immutable observation JSON ва ушбу report мустақил QA учун тайёр. Root сақласа, fresh main/blob ва exact byte readback, кейин янги main CI алоҳида текширилиши шарт. Ҳозирча repo writes, calendar/скрипт/queue/provider mutation ва ижтимоий юборишлар 0. Маъноли янги performance қарор ёки янги тасдиқланган outage топилмади; оддий кунлик натижа учун алоҳида хабар керак эмас.
