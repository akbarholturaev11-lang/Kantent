# Контент натижалари — 2026-12-22

## OBSERVATION — кузатилгани
- Манба: Kantent `18da91ed44b2306dd4ded8c93ce54c3d143345ba`. Жорий main push CI `50895111301` қизил; аввалги Expert fixture зиддияти мустақил QA томонидан текшириляпти. Ушбу кузатувлар main’га ҳали ёзилмаган, бу янги маълумот regression’и дегани эмас.
- Давр: 2026-11-22 дан 2026-12-22 гача нашр қилинган видео; 13 аниқ аккаунтнинг жонли уланиши ва аккаунтга тегишли LIST натижаси текширилди. Telegram ва статик постлар киритилмади.
- 171 видео учун алоҳида analytics GET қилинди, provider хато 0. RU native analytics икки саҳифада 58 натижа қайтарди, 5 таси image/carousel бўлгани учун чиқарилди. Қолган 53 lifetime ўлчов: Instagram 27, YouTube 26; 41 аниқ тасдиқланган account/post/media реестрига боғланган, 12 номаълум. Сана/сарлавҳа бўйича боғланмади.
- 118 generic analytics натижасида пост метрикаси янгиланиш вақти йўқ: бу қамров, янги вақтли snapshot эмас. Мажбурий refresh параметри ишлатилмади; RU GET overview `syncTriggered:true` деб хабар берди, қайтган ўлчовлар учун фақат ўзининг ҳақиқий post-update вақти олинди.
- Provider update вақтлари: Instagram 2026-12-21 07:08:10–22:19:14 UTC; YouTube 03:19:56–22:19:36 UTC. Ҳар бири алоҳида cumulative snapshot, бир вақтдаги кунлик ўсиш эмас.
- Аввалги 1142 + янги 53 = 1195 кузатув аниқ current-main `validateDataset`дан ўтди; такрор 0. Барча 277 реестр қатори `validatePublicationMapping`дан ўтди. Янги мосликлар `applyPublicationMappings` билан текширилди. YouTube reach/save/share/watch/follow йўқ қийматлари null қолди.
- Analytics нашр вақти 43 натижада реестр ёки аниқ Posts LIST вақтидан фарқ қилади (IG 22, YT 21). Каноник publication вақти сақланди, analytics вақти source’да алоҳида қолди; ҳеч қандай 24h/7d ўлчов ўйлаб топилмади.

| Канал | Видео |
| --- | ---: |
| instagram / hskai.app | 27 |
| youtube / hskai-app | 26 |
| instagram / hskai.tj | 14 |
| youtube / hskai-tj | 11 |
| tiktok / hskai.app | 26 |
| threads / hskai.app | 16 |
| facebook / HSK AI | 14 |
| tiktok / hskai.tj | 10 |
| facebook / Akbarholturaev | 11 |
| instagram / kh.akbarjonn | 5 |
| tiktok / kh.akbarjonn | 5 |
| tiktok / hskai.uz | 3 |
| instagram / hskai.uz | 3 |

- [Expert қўлёзув Instagram](https://www.instagram.com/reel/DguUi9NqK--/): generic cumulative 32 518 кўриш, 1111 сақлаш, 606 улашиш. Бу endpointда алоҳида post-update вақти йўқ; натижа йўналишли, кунлик ўсиш эмас.
- [Боғланмаган RU TikTok](https://www.tiktok.com/@hskai.app/video/7716621466917178644): generic cumulative 14 673 кўриш, 1042 сақлаш, 181 улашиш; exact media/source mapping йўқ, Discovery дарси ғалабасига кирмайди.
- [Боғланмаган RU YouTube](https://www.youtube.com/watch?v=j2RXM-kTCxs): 3806 кўриш; манбага боғланмаган, кузатув пайтида 72 соатга етмаган. View threshold’дан ўтиши тасдиқланган Discovery hit эмас.

## COMMENTS — фақат ўқилди
- 13 scope индекс, 73 root GET ва 3 қўшимча reply GET; барчасида pagination тугаган, provider хато 0. Қайтган 156 root ва 145 reply: 114 rootда owner reply топилди, 7 root эганики, 35 rootда owner reply олинмади. Охирги сон ҳақиқатан жавобсиз дегани эмас.
- Instagram’да индекс 2 комментарий деб кўрсатган бир пост root қайтармади; бу қамров номаълум. UZ TikTok/RU Threadsда мусбат комментарийли пост индекси бўш; бутун платформада нол фаоллик дегани эмас.
- Тўлов/бепул тариф, iPhone ўрнатиш ва интернетсиз ишлаш мавзулари агрегат кўринишида бор. Янги шошилинч хавфли мурожаат тасдиқланмади; шахсий матн ёки мижоз идентификатори сақланмади.
- Жавоб, DM, реакция, модерация амаллари: 0. Support Worker ягона автоматик юборувчи бўлиб қолади.

| Канал | Root | Reply | Owner reply | Эганики | Owner reply олинмади |
| --- | ---: | ---: | ---: | ---: | ---: |
| instagram:hskai.app | 41 | 38 | 37 | 0 | 4 |
| youtube:hskai-app | 14 | 13 | 12 | 0 | 2 |
| instagram:hskai.tj | 29 | 22 | 22 | 2 | 5 |
| youtube:hskai-tj | 7 | 5 | 5 | 0 | 2 |
| tiktok:hskai.app | 26 | 46 | 19 | 1 | 6 |
| facebook:HSK AI | 6 | 1 | 1 | 0 | 5 |
| tiktok:hskai.tj | 3 | 3 | 3 | 0 | 0 |
| facebook:Akbarholturaev | 6 | 0 | 0 | 4 | 2 |
| instagram:kh.akbarjonn | 13 | 7 | 5 | 0 | 8 |
| tiktok:kh.akbarjonn | 6 | 5 | 5 | 0 | 1 |
| instagram:hskai.uz | 5 | 5 | 5 | 0 | 0 |

## HYPOTHESIS — фараз
- Аниқ ўқиш муаммосига ечим кўрсатган Expert мисоллари йўналишли қизиқиш кўрсатмоқда. Аккаунт, формат, ёш ва вақтлар тенг эмас; бу causal lift, янги тизим ғалабаси ёки иловага ўтиш далили эмас.

## EXPERIMENT — кунлик таҳлил
- Current-main кодида read-only `content:feedback`, `content:viral-plan`, `content:buffer` ва `content:variety -- --results` бажарилди; feedback ва viral ҳисоблари 53 янги snapshot билан ҳам қайта ўқилди. Тестлар 47/47, skip 0. Архив фақат /tmp’да, ишчи repo ўзгармади.
- Сешанба: душанбалик тарихий A/B кўриги бажарилмади. Аниқ 7d visual-variety A=0/B=0; қарор insufficient-evidence. Фойдаланувчи/даромад атрибуцияси ўлчанмаган.
- Discovery сиёсати: 3000 views, камида 72 соат; Instagram skip rate 65% ёки юқори бўлса hit эмас. Меъёр current-main owner қоидасидан олинди.
- RU quick-challenge ва visual-contrast: retry-new-topic; RU real-life-conflict: await-existing-attempt; TJ quick-challenge: await-data; TJ real-life-conflict: retry-new-topic. Тасдиқланган actionable Discovery hit йўқ; маълумот етишмаслиги мағлубият эмас.
- Serial қисмлари учун янги post-attributed follows ёки exact 7d далил олинмади. Аввалги 72–96h lifetime диагностикалари returning viewers ёки causal winner эмас.

## DECISION — қарор ва очиқ жойлар
- 277 реестр қатори текширилди; барча 134 та scheduled/processing қатор exact account/platform GET билан ўқилди: 132 scheduled, 2 failed, хато 0. Нашр вақти ўтган икки Facebook пост ҳам қайта текширилди. Иккаласи ҳали failed: RU page access ва TJ password-change сабаблари аввалгидай. Сана/хато вақти йўқ, янги узилиш деб кўрсатилмади. Қайта юбориш, янги пост ёки реестр таҳрири қилинмади.
- Реестрнинг 132 та келажак қатори live GET’да ҳам scheduled, аниқ account/platform мослиги тасдиқланди. Нашр вақти ҳали келмагани учун ўзгартирилмади, published деб қабул қилинмади.
- 2026-12-28 — 2027-01-03 buffer: 5/7 манба тайёр. 29 декабрь `cafe-order-voice-20261229` ва 31 декабрь `dictionary-pinyin-lookup-20261231`: RU/TJ/UZ файллари бор, лекин барча тил учун тўлиқ source-bound promo plan талабидан ўтмаган. Buffer CLI exit 2 = below-minimum; бошқа мустақил босқичлар давом этди. Бу Calendar йўналишига handoff; Feedback календар/сценарийни тузатмади.
- Support S6 private aggregate: ушбу циклда authenticated object reader/cutover export receipt мавжуд эмас, cohort unknown; Zernio ўрнига қўйилмади. Private payload ўқилмади ёки нашр қилинмади.
- Тайёр candidate’лар: `observations/instagram-2026-12-22-ru.json`, `observations/youtube-2026-12-22-ru.json`, ушбу daily report. Root ва мустақил QA учун тайёр; ҳали GitHub write йўқ. Main’га сақлаш ва кейинги CI натижаси алоҳида текширилади.
