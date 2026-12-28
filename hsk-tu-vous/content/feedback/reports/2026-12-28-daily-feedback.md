# Контент натижалари — 2026-12-28

## OBSERVATION — текширилган ҳолат
- Каноник манба: Kantent `c90d62cb7d9daf240854dbc88389e3feacda5555`. Душанба кунлик цикл ва алоҳида тарихий эксперимент review. GPT-6.3 Astra ишга тушиши ChatGPT account учун рад этилди; Analyst ва мустақил QA амалда рухсат берилган GPT-6.1 Sol xhigh билан ишлади. Predecessor paused; журнал ва олдинги 1454 observation ўқилди. Шу кунги observation/report файл йўқ; очиқ #124/#116/#110 бугунги data snapshot эмас, улар ўзгартирилмади.
- 7 credential group, 13 каноник VIDEO scope текширилди. **Instagram UZ @hskai.uz яна connected**: мустақил QA ҳам тасдиқлади. Ҳозир 10 connected, 3 needs_reconnection: Instagram TJ @hskai.tj, Facebook RU HSK AI, Facebook TJ Akbarholturaev. Уларнинг endpoint’лари қайта синаб кўрилмади; coverage номаълум, нол эмас.
- Provider cohort: 2026-11-28 — 2026-12-28. Қайтиш вақти 2026-12-27 23:57–23:59 UTC, яъни 28 декабрь Шанхай тонги. Exact analyzer asOf `2026-12-27T23:59:44.885Z`; API cohort сана чегараси билан аниқ rolling секунд чегараси алоҳида. Барча 10 native account feed pagination hasMore:false. Telegram, static ва Stories асосий VIDEO cohort’га киритилмади.

| Connected канал | Generic VIDEO analytics GET |
| --- | ---: |
| Threads / hskai.app | 20 |
| TikTok / hskai.tj | 10 |
| YouTube / hskai-tj | 9 |
| Instagram / kh.akbarjonn | 5 |
| TikTok / kh.akbarjonn | 5 |
| TikTok / hskai.app | 25 |
| TikTok / hskai.uz | 9 |
| Instagram / hskai.uz | 9 |
| Instagram / hskai.app | 32 |
| YouTube / hskai-app | 25 |
| **Жами** | **149** |

- Generic 149 GET хато 0, лекин per-post metric-update timestamp йўқ: янги immutable observation деб сақланмади. Бу views → install/revenue далили эмас.
- Native RU: 2 page-1 response, Instagram 40 ва YouTube 25 қатор; provider pagination 1/1. Instagram’да 3 VIDEO Story ва 5 image/carousel чиқарилди. Қолган 57 video snapshot’дан 1 YouTube timestamp+metrics айнан такрор, no-op. **56 янги genuine lifetime observation: Instagram 32, YouTube 24**. Same-timestamp conflict 0; normalized timestamp duplicate 0.
- Provider `analytics.lastUpdated` кузатиш вақти сифатида сақланди; platform-level lastSync ёки ҳозирги collection вақти ўрнига қўйилмади. Ordinary read syncTriggered:true қайтарган, force refresh қилинмади. Ҳаммаси lifetime, сохта 24h/7d йўқ. YouTube’да unsupported reach/saves/shares/watch/skip/follows null. Duration 0 бўлса unknown null. IG follows қайтмаган жойда null.
- 30 янги observation exact approved account/post/media registry’га боғланди, 26 unknown. Санадан, сарлавҳадан ёки thumbnail’дан attribution қилинмади; текширилмаган hook/HSK/format/storytelling null. **31 publishedAt фарқи** provenance’да алоҳида сақланди: approved canonical ledger ёки authenticated native feed вақти асосий, analytics вақти `source.providerAnalyticsPublishedAt`да.
- Exact current-main `validateDataset`: 1454 тарихи +56 янги = **1510 PASS**. 277 mapping `validatePublicationMapping` ва `applyPublicationMappings` PASS. Мустақил QA 4 native metric spot’ни текширди.
- [Expert қўлёзув Instagram](https://www.instagram.com/reel/DguUi9NqK--/): generic lifetime 33525 views, 1149 saves, 625 shares; [алоҳида Expert TikTok](https://www.tiktok.com/@kh.akbarjonn/video/7717242911284383015) 4389 views. Expert IG Pinyin 4780 views. Бу тенг ёшдаги fixed-window тест эмас, каналлар қўшилмади; даромад/активация таъсири ўлчанмаган.

## COMMENTS — фақат ўқилди
- Мустақил QA 10 connected scope catalog’ини, 58 post’нинг root comments’ини ва 2 TikTok тўлиқ reply саҳифасини ўқиди. Returned pagination тугаган; catalog/root count gap 0. Бу барча platform inbox тўлиқлигининг кафолати эмас.
- 128 root /122 reply: 103 root’да owner reply, 1 эганинг ўзи ёзган, 24 тасида owner reply қайтмади. **24 — confirmed жавобсиз backlog эмас.** Янги connected UZ IG: 7 post, 10 root /9 reply, 9 owner-answered, 1 no owner reply retrieved. Ундаги 1 static post фақат comments coverage’да, video analytics’да эмас.
- Threads RU ва TikTok UZ commented-post catalog бўш; бу platform фаоллиги нол дегани эмас. Horizon/cohort ўзгаргани учун кечаги aggregate’дан айириб янги/ўчган comment саналмади.
- Янги critical incident тасдиқланмади. Reply/DM/реакция/модерация **0**. Support Worker ягона автоматик юборувчи. Private Support S6 экспорт бу циклда текширилмади, натижаси номаълум; Zernio comment count private Support cohort ўрнига қўйилмади. Public report’да raw comment/user IDs, матн ва private payload йўқ.

## HYPOTHESIS — ҳали исботланмаган
- UZ Instagram connection тикланиши coverage’ни яхшилади ва олдинги approved Expert’ларнинг ҳақиқий publication’ини текширишга имкон берди. Бу connection’ни Feedback тиклагани ёки янги видео нашр қилгани эмас.
- Expert қўлёзувнинг cumulative saves/shares сигнали бор, лекин бошқа ёш/канал/format билан солиштириб causal winner ёки lesson conversion деб айтилмайди. Янги сценарий, CTA ёки policy ўзгариши учун тенг fixed-window далил етарли эмас.

## EXPERIMENT — душанбалик review
- Exact CLI sandbox archive’да ишлатилди; production repository ўзгартирилмади. `content:feedback`: 95 recent post/window, comparable fixed-window group **0**, no-automatic-winner. `content:variety -- --results`: vv-setting-group-v1 A0/B0, insufficient-evidence.
- Exact `content:viral-plan`: actionable Discovery verified hit **0**; RU quick-challenge retry-new-topic, RU real-life-conflict await-existing-attempt, RU visual-contrast retry-new-topic, TG quick-challenge await-data, TG real-life-conflict retry-new-topic. ≥3000 views, ≥72h ва IG skip gate сақланди. Missing/reconnect далил miss деб олинмади; unattributed hit diagnostic ғолиб эмас.
- Serial readbacks 21 group; exact7d pair 0, 1 тарихий lifetime72–96h pair фақат descriptive. Post-follows/profile-visits/returning-viewers ёки narrative lift исботланмади.
- Exact `experiments.mjs --review --as-of 2026-12-28T00:00:00.000Z --write` **фақат isolated archive’да** canonical Monday report яратди. lesson-opening-v1 stopped/archived: 5 assigned video,17 published post, барча fixed-window eligible arm sample 0; queued ad/serial/visual тестлар фаоллаштирилмади. `2026-12-28-experiment-review.md` алоҳида candidate. Policy/experiment registry ўзгармади.
- Exact `content:buffer --json`: 2027-01-04 —10 primary source7/7, missing[]; бу structural source readiness, audio/render/semantic QA ёки publication далили эмас. Professional secondary reservation coverage бу command’дан келиб чиқмайди. Олдинги Dec30 semantic HOLD алоҳида owner task, бу lane уни ўзгартирмади.
- Exact local relevant tests **81/81 PASS**, skips0. Source base push CI [52085321499](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52085321499) SUCCESS. Candidate сақланиши ёки янги main CI бу далил билан тасдиқланмайди.

## DECISION — ҳақиқий натижа ва кейинги қадам
- 133 incomplete approved ledger row: **103 exact connected readback** =100 scheduled/no-op +3 verified published;30 reconnect-blocked. Mismatch/error0. Independent QA ҳар 3 provider post ва explicit native-feed ID’ни текширди.
- UZ IG [expert-textbook-vs-life](https://www.instagram.com/reel/DhcMSA5x1MS/) provider publishedAt `2026-12-27T05:37:15.834Z`, native feed ID18004759200103761 ва createdTime05:37:07Z алоҳида; UZ IG [expert-conversation-fear](https://www.instagram.com/reel/Dhcc3O1heNf/) provider08:02:35.369Z, native ID18104014049428699/createdTime08:02:19Z; UZ TikTok [expert-conversation-fear](https://www.tiktok.com/@hskai.uz/video/7723890932772326689) provider08:01:59.999Z, native createdTime08:01:37Z. Native ID URL’дан ҳисобланмади.
- Exact `reconcileProviderReadbacks`: updated3, unchanged100, replay updated0. Candidate фақат status/publishedAt/native ID/URL/source.lastReadback’ни ўзгартиради; content/media/approval/hash/CTA/assignment аввалгидек. Feedback scheduling/publishing/retry қилмади.
- 2 immutable observation,1 narrow ledger,1 daily report ва1 Monday report candidate root + мустақил QA учун тайёр. Root fresh-ref/path/blob lease, exact bytes readback ва actual post-write CI текширмасдан remote saved ёки CI passed деб айтилмайди.
- Фойдали янгилик: UZ IG қайта connected ва3 янги verified publication receipt. Қолган3 connection блокери эски. Янги editorial winner йўқ; шу сабаб source, calendar, creative policy, schedule, media, Support KB, social sends ва production ўзгармади.
