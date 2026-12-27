# Контент натижалари — 2026-12-27

## OBSERVATION — кузатилгани
- Манба: Kantent `c0c061dbf274edd80e547e518c4fb2a2462ec517`, #129 main’да. Якшанба кунлик цикл; душанбалик тарихий A/B бажарилмади. Actual GPT-6.3 Astra launch ChatGPT account’да unsupported; Analyst ва мустақил QA рухсат берилган GPT-6.1 Sol xhigh билан ишлади. Predecessor paused; shared journal, 128 тарихий observation файл ва очиқ PR’лар текширилди. Шу кунги observation/report target path’лар йўқ; шу кунги duplicate топилмади.
- Давр: 2026-11-27 — 2026-12-27 нашр cohort’и; analysis asOf `2026-12-27T00:06:07.794Z`. 7 credential group, 13 canonical video scope. 9 scope connected; 4 scope needs_reconnection аввалгидек: Instagram UZ @hskai.uz, Instagram TJ @hskai.tj, Facebook RU HSK AI ва Facebook TJ Akbarholturaev. Иккала агент тасдиқлади. Уларнинг live analytics/comments endpoint’лари синаб кўрилмади; coverage номаълум, нол эмас.
- 9 connected account authenticated native feed тўлиқ қайтди, pagination hasMore false. Telegram/static image/carousel video таҳлилидан чиқарилди. 142 алоҳида generic video analytics GET, provider хато 0. Бу endpoint per-post metric-update вақтини бермайди; янги dated snapshot сифатида сақланмади.

| Connected канал | Generic video GET |
| --- | ---: |
| threads / hskai.app | 20 |
| tiktok / hskai.tj | 10 |
| youtube / hskai-tj | 10 |
| instagram / kh.akbarjonn | 5 |
| tiktok / kh.akbarjonn | 5 |
| tiktok / hskai.app | 26 |
| tiktok / hskai.uz | 8 |
| instagram / hskai.app | 32 |
| youtube / hskai-app | 26 |

- Native RU analytics: 2 page-1 response, 63 қатор: 5 static чиқарилди, 58 video. 58 genuine янги immutable lifetime snapshot: Instagram 32, YouTube 26; timestamp+metrics такрори 0, same-timestamp conflict 0, unavailable/pending 0. Ҳар бир snapshot’да provider per-post lastUpdated сақланди. IG update 2026-12-26 03:27:41 — 22:43:26 UTC; YT 00:00:30 — 20:36:49 UTC. Ordinary YT read syncTriggered:true қайтарди; force-refresh йўқ. Кейинги cumulative ўқишлар immutable snapshot’ни алмаштирмайди.
- 33 snapshot exact approved account/post/media registry’га боғланди, 25 таси номаълум. Сарлавҳа, сана ёки расмдан attribution қилинмади. **31 analytics publication timestamp canonical approved ledger/native feed publishedAt’дан фарқ қилади**: canonical publishedAt ишлатилди, providerAnalyticsPublishedAt source’да алоҳида сақланди.
- Ҳаммаси lifetime, сохта 24h/7d йўқ. YouTube reach/saves/shares/avgWatch/skip/follows null; generic default zero далил деб олинмади. Hook/HSK/format/storytelling исботланмаган жойда null. 1396 тарихий +58 янги =1454 observation exact current-main validateDataset PASS; 277 mapping validatePublicationMapping PASS. Exact canonical applyPublicationMappings PASS; normalized timestamp duplicate 0. Мустақил QA 4 native analytics spot’ни ва 1 ledger transition’ни алоҳида тасдиқлади.
- [Expert қўлёзув Instagram](https://www.instagram.com/reel/DguUi9NqK--/): generic cumulative 33335 views, 1143 saves, 623 shares. Алоҳида secondary Expert TikTok 4363 views; secondary IG Pinyin 4775; RU primary TikTok Pinyin 9319. Бу турли ёшдаги cumulative snapshot, update timestamp йўқ; каналлар қўшилмади. Боғланмаган RU TikTok 16682/9009, YT 4680 views source/media далилисиз Discovery ғалабаси эмас. Views → install/revenue attribution йўқ.

## COMMENTS — фақат ўқилди
- Мустақил QA: 9 connected scope catalog; 53 root GET ва 2 қўшимча TikTok reply GET, хато 0, returned pagination тугаган. 120 root/115 reply: 96 root’да owner reply, 1 эганики, 23 тасида owner reply олинмади. Бу 23 verified жавобсиз backlog эмас. 1 hidden root ва 1 Instagram catalog coverage gap бор: catalog 5 vs 1 root+1 reply, cursor йўқ.
- UZ TikTok/Threads натижаси бўш; activity нол деб айтилмади. Ўтган кун билан aggregate root/reply disposition ўзгармаган, лекин rolling cutoff ва catalog cohort бир хил эмас; янги/ўчган изоҳларни айириш орқали ҳисобланмади.
- Янги critical feedback тасдиқланмади. Индивидуал comment/user ID, хом матн ёки private payload бу report’да йўқ. Reply/DM/реакция/модерация 0; Support Worker ягона автоматик юборувчи. Private Social Inbox cutover/export freshness тасдиқланмаган; private Support cohort ўрнига Zernio қўйилмади.

## EXPERIMENT — кунлик таҳлил
- Exact inspected pure canonical analyzer ва dependencies V8’да ишлатилди: 1454 observations, 277 mappings; recent post/windows 102, comparable fixed-window group 0; insufficient-evidence, no-automatic-winner. Local checkout/full CLI, audio/render ва real-device QA Mac offline сабаб бажарилмади; бу локал implementation эмас.
- Exact Discovery: actionable verified hit 0. RU quick-challenge retry-new-topic; RU real-life-conflict await-existing-attempt; RU visual-contrast retry-new-topic; TG quick-challenge await-data; TG real-life-conflict retry-new-topic. 8 unattributed threshold diagnostic attribution ўрнини босмайди. Canonical ≥3000 views/≥72h, IG skip ≥65% hit эмас. Reconnect scope missing data miss деб олинмади.
- Exact serialReadbacks: 21 group, exact 7d pair 0; 1 тарихий 72–96h lifetime pair descriptive. Post-follows, profile visits, returning viewers, causal continuation ёки narrative-policy lift исботланмади. Якшанба сюжет review’и учун янги тенг cohort йўқ; сценарий, calendar ёки policy ўзгармади.
- Мустақил QA exact readVarietyResults ва 34 blob-matched lesson-art manifest: vv-setting-group-v1 A=0, B=0, insufficient-evidence. Янги visual experiment натижаси йўқ.
- Exact validateScheduledContent errors 0; next full week 2026-12-28 — 2027-01-03 учун 7 typed item бор. Бу source structure натижаси, full content:buffer/voice/render/publication readiness эмас.

## DECISION — янги тасдиқланган натижа ва очиқ жойлар
- 134 incomplete approved ledger row’дан 94 connected-account exact get_post: **93 scheduled/no-op, 1 actual published**. Янги натижа: UZ TikTok `expert-textbook-vs-life` 2026-12-26 16:01:42.916 Shanghai’да published, [native post](https://www.tiktok.com/@hskai.uz/video/7723519810247593249), generic 70 views/1 like. Provider post actual publishedAt 08:01:42.916Z; authenticated native feed createdTime 08:01:24Z алоҳида provenance, бири иккинчисини алмаштирмади. Native ID provider feed’да аниқ қайтди; фақат tracking query’ни олиб URL/account/platform cross-check қилинди, ID URL’дан ҳисобланмади.
- Exact reconcileProviderReadbacks candidate: updated 1, unchanged 93, replay updated 0. Фақат approved existing record’нинг status/publishedAt/native ID/URL ва source.lastReadback; content/source/media/approval/hash/CTA/assignment ўзгармади. Қолган reconnect scope 40 row skipped/blocked. Mismatch 0, provider error 0. Бу Feedback нашр қилгани эмас: олдинги режалаштирилган роликнинг ҳақиқий readback’и.
- Source main push CI: [Canonical 52003879609](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52003879609) SUCCESS; [MotionKit 52003879660](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52003879660) SUCCESS. Аввалги TG fixture fault #129 орқали тузатилган, эски қизил натижа бугунга кўчирилмади.
- 2 append-only observation candidate, 1 report ва 1 narrow ledger candidate мустақил QA учун тайёр. Root сақласа fresh main/path/blob lease, exact byte readback ва post-write CI керак; бу report remote save ёки кейинги CI success далили эмас.
- Янги actionable Discovery ғалабаси йўқ; 4 reconnect blocker аввалгидек, янги деб хабар қилинмайди. Кунлик янги verified outcome фақат юқоридаги existing UZ TikTok published receipt. Кейинги қадам: эга 4 connection’ни тиклагач одатий циклда янги coverage. Calendar, editorial, source, CTA, queue, schedules, publication/retry/reupload ёки social send ўзгармади.
