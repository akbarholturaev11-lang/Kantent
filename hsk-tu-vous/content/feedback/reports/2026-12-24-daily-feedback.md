# Контент натижалари — 2026-12-24

## OBSERVATION — кузатилгани
- Аниқ манба: Kantent `40df49c8c3b79ddfe7aec536b558eac304f73913`. Жорий main’да кечаги учта feedback файли бор. Янги файллар ҳали фақат мустақил QA учун тайёр; GitHub’га ёзилмади. Очиқ PR’лар текширилди, шу кунга дубликат feedback иши топилмади.
- Давр: 2026-11-24 — 2026-12-24 нашр cohort’и. 7 credential group’да 13 аниқ video account/platform уланиши connected деб қайтди. Telegram ва статик image/carousel видео ҳисобидан чиқарилди.
- 182 алоҳида generic post analytics GET ўтди, provider хато 0. RU native analytics икки саҳифада 62 қатор: 5 static чиқарилди, 57 video қолди. 14 snapshot аввалги аниқ post/update вақт ва metrics билан бир хил: no-op. Қолган 43 та янги dated lifetime snapshot: Instagram 18, YouTube 25. 26 таси exact approved account/post/media реестрига боғланди, 17 таси номаълум; сарлавҳа/санадан identity тузилмади.
- Native overview оддий GET пайти `syncTriggered:true` деди; force-refresh чақирилмади. Бу ҳар бир метрикага янги timestamp ёки real-time кафолати эмас. Янги IG provider update вақти 2026-12-23 04:00:06 — 20:19:30 UTC, YT 04:02:02 — 23:58:09 UTC. 125 та generic-only видео натижасида provider post metric-update вақти йўқ; янги dated snapshot сифатида сақланмади. Generic 182 ва native 57 бир-бирига қўшиб ҳисобланмайди.
- Барча 43 янги ва 1251 тарихий = 1294 кузатув exact current-main `validateDataset`дан ўтди; duplicate 0. 277 existing mapping `validatePublicationMapping`дан ўтди. `applyPublicationMappings` аниқ реестрдангина фойдаланди. YouTube unsupported reach/saves/shares/watch/skip/follow null қолди; generic zero’лар билан тўлдирилмади.
- 57 native video’нинг 49 тасида analytics publication timestamp canonical ledger ёки authenticated Posts LIST вақтидан фарқ қилди. Canonical publishedAt сақланди, analytics вақти алоҳида provenance’да. Ҳаммаси lifetime; сохта 24h/7d йўқ. Янги кузатувлар бир вақтдаги кунлик ўсиш эмас.

| Канал | Generic video GET |
| --- | ---: |
| instagram / hskai.app | 30 |
| youtube / hskai-app | 27 |
| tiktok / hskai.app | 27 |
| threads / hskai.app | 18 |
| facebook / HSK AI | 16 |
| instagram / hskai.tj | 14 |
| youtube / hskai-tj | 10 |
| tiktok / hskai.tj | 10 |
| facebook / Akbarholturaev | 10 |
| instagram / kh.akbarjonn | 5 |
| tiktok / kh.akbarjonn | 5 |
| tiktok / hskai.uz | 5 |
| instagram / hskai.uz | 5 |

- [Expert қўлёзув Instagram](https://www.instagram.com/reel/DguUi9NqK--/) generic cumulative: 32 733 views, 24 888 reach, 1119 saves, 611 shares. Endpoint post-update вақти бермади; бу янги dated observation ёки causal lift эмас.
- Боғланмаган [RU TikTok](https://www.tiktok.com/@hskai.app/video/7716621466917178644) 15 624 views; бошқа [RU TikTok](https://www.tiktok.com/@hskai.app/video/7721293258923461889) 8179; [RU YouTube](https://www.youtube.com/watch?v=j2RXM-kTCxs) 4495. Exact media/source attributionсиз булар Discovery дарси ғалабаси ёки янги сценарий тизими самараси эмас. Аккаунт/формат/ёшлар аралаштирилмади.

## COMMENTS — фақат ўқилди
- 13 scope индекс, 77 root GET ва 3 тўлиқ TikTok reply GET. Pagination тугаган, accountsFailed 0, accountsSkipped бўш. Қайтган 168 root, 156 reply: 127 root’да owner reply топилди, 7 root эганики, 34 root’да owner reply олинмади. Бу охирги сон тасдиқланган жавобсиз backlog эмас.
- IG’да индексда comment count мусбат бўлган бир пост root қайтармади; coverage unknown. UZ TikTok ва RU Threads индекси бўш; бу платформа бўйича нол фаоллик дегани эмас. Кунлар cutoff’и ўзгарган; кечаги aggregate билан оддий айириш орқали янги изоҳлар сони чиқарилмади.
- Тўлов, бепул тариф, ўрнатиш ва киришга оид мавзулар агрегат кўрилди. Янги шошилинч хавфли ҳолат тасдиқланмади. Индивидуал изоҳ матни, comment/user ID ва профиллар ҳисоботга киритилмади.
- Public reply, DM, реакция, модерация: 0. Support Worker ягона автоматик юборувчи; бошқа йўналишда берилган учта аниқ жавоб рухсати бу умумий таҳлилга кенгайтирилмади.

| Канал | Root | Reply | Owner reply | Эганики | Owner reply олинмади |
| --- | ---: | ---: | ---: | ---: | ---: |
| instagram:hskai.app | 47 | 44 | 43 | 0 | 4 |
| youtube:hskai-app | 19 | 19 | 18 | 0 | 1 |
| tiktok:hskai.app | 27 | 45 | 20 | 1 | 6 |
| facebook:HSK AI | 6 | 1 | 1 | 0 | 5 |
| instagram:hskai.tj | 29 | 22 | 22 | 2 | 5 |
| youtube:hskai-tj | 7 | 5 | 5 | 0 | 2 |
| tiktok:hskai.tj | 3 | 3 | 3 | 0 | 0 |
| facebook:Akbarholturaev | 6 | 0 | 0 | 4 | 2 |
| instagram:kh.akbarjonn | 13 | 7 | 5 | 0 | 8 |
| tiktok:kh.akbarjonn | 6 | 5 | 5 | 0 | 1 |
| instagram:hskai.uz | 5 | 5 | 5 | 0 | 0 |

## HYPOTHESIS — фараз
- Аниқ ўқиш муаммоси ва битта кўринадиган ечимни берувчи Expert роликларида йўналишли қизиқиш бор. Бу тенг вақтли назоратли тажриба, download/user/revenue attribution ёки кафолатланган самара эмас. Фаразгина; source/policy ўзгариши қилинмади.

## EXPERIMENT — кунлик таҳлил
- Пайшанба: душанбалик тарихий A/B review бажарилмади. Mac’да exact main isolated snapshot’дан read-only `content:feedback`, `content:viral-plan -- --json`, `content:buffer`, `content:variety -- --results` ишлади. Қўшимча 43 candidate билан exact pure analyzer: recent post/windows 107, comparable fixed-window group 0, `insufficient-evidence`, `no-automatic-winner`.
- 75 feedback/attribution/Discovery/viral tests ва 14 publication-ledger tests ўтди: жами 89/89, fail/skip 0. Бу live publish, audio/render ёки ҳақиқий learner conversion синови эмас.
- Candidate-inclusive `evaluateDiscovery` actionable state’лари: ru quick-challenge: retry-new-topic; ru real-life-conflict: await-existing-attempt; ru visual-contrast: retry-new-topic; tg quick-challenge: await-data; tg real-life-conflict: retry-new-topic. Тасдиқланган actionable hit 0. Threshold canonical ≥3000 views, ≥72h; IG skip ≥65% hit эмас. Unmapped threshold hits mapping далили ўрнини босмайди.
- `serialReadbacks` 21 гуруҳ; exact 7d pair 0, бир тарихий 72–96h lifetime pair йўналишли. Follows/1000 ва returning-viewer conversion исботланмади. Visual-variety A/B n=0/0, decision insufficient-evidence; registry/policy ўзгармади.

## DECISION — қарор ва очиқ жойлар
- 277 existing ledger row валидациядан ўтди. 134 та нотўлиқ approved row exact authenticated GET: 132 scheduled, 2 historical Facebook failed; platform/account mismatch 0. Canonical `reconcileProviderReadbacks` 132 scheduled’ни no-op қайтарди, updated 0, реестр byte-equivalent. Failed state runtime’да supported эмас, сохта status ёзилмади. Тарихий FB хатолар янги outage деб талқин қилинмади. Ledger ўзгариши керак эмас.
- Exact `content:buffer` бугун 2026-12-28 — 2027-01-03 учун 7/7 source readiness, healthy қайтарди, missing 0. Бу аввалги 5/7 ҳолатнинг янги далил билан янгиланиши; медиа/audio/publish QA ёки барча тилларнинг native platform acceptance кафолати эмас. Манбалар тўлдирилгани учун Calendar’га етишмайдиган сценарий топширилмади; ҳеч нарса қайта ёзилмади.
- Main push CI [51240645763](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/51240645763) red: consistency test 9, `content/locales/tg/episodes/expert-100day-001.json` ENOENT; semantic-foundation green. Аниқ job 158275974792 логи қайта ўқилди: 48 tests, 1 fail, аввалги маълум сабаб. Кейинги schedule video-review [51250857061](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/51250857061) green, лекин бу push CI хатосини ёпмайди. Feedback йўналиши Expert source’ни тузатмади.
- Кечаги UZ IG 19:00 从/到 post’и `Trial Reels require ... 200+ followers` билан failed экани аввал root томонидан текширилган. Уни алмаштириш алоҳида owner қарори/матн тасдиғига боғлиқ; бу циклда retry/cancel/repost йўқ, кейинги даталарга тегилмади. Бу эски маълум очиқ ҳолат, янги outage эмас.
- Support private aggregate/export бу йўналишда мавжуд эмас; cohort unknown. Zernio унинг ўрнига қўйилмади. Raw private payload ўқилмади.
- 2 янги immutable observation JSON ва ушбу report мустақил QA учун тайёр. Root сақласа fresh main/path ва exact byte readback, кейин янги main CI текширилиши шарт. Ҳозирча remote repo writes, code/calendar/source/queue/provider mutations, social sends: 0. Янги натижа асосида production/editorial қарор қабул қилинмади; оддий кунлик хабар юбориш шарт эмас.
