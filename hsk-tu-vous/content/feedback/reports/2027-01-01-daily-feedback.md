# 2027-01-01 Content Feedback

## Манба ва чегара
- Текширув: 08:00–08:10 Asia/Shanghai. Pinned main: `fa71d3e1e4a948019e1ca9ba41da2d7dad7a7ce5`. Analyst ва мустақил QA: ҳақиқий Astra High ишга тушиши рад этилганидан кейин рухсат берилган GPT-6.1 Sol xhigh.
- Root/project AGENTS, AI_RULES, PROJECT_MEMORY, feedback playbook/README/tracking, Hook Lab, creative goals, calendar, languages, destinations ва skill catalog жорий main’дан ўқилди. Жума: Monday-only A/B/history review қилинмади. Professional Jan4–10 тайёрлаш бўйича owner HOLD ўзгармаган.
- Dec31 11:30Z ва 21:30Z сервер account-feedback файллари аввал ўқилди. 140 та тарихий файлда 2191 observation бор; янги snapshot’лар шу базага қарши deduplicate қилинди. Scheduled workflow мустақил agent ўлчовини алмаштирмайди, уни тўлдиради.

## Уланишда янги ўзгариш
- 13 аниқ видео аккаунтдан 12 таси connected. Facebook TJ қайта уланган; Dec28–31 кечиккан тўрт постнинг provider status’и published, жорий ledger ҳам аллақачон published — янги patch ёки retry керак эмас.
- Facebook RU саҳифаси 1 январь 05:30:41 Хитой вақтидан error: token invalid, page inaccessible. Permission рўйхатида canPost=true қолгани соғлом уланиш исботи эмас. Provider айнан шу саҳифага рухсат билан қайта улашни тавсия қилади. Ҳеч қандай қайта улаш ёки retry қилинмади.
- Энг яқин олдиндан тасдиқланган FB RU постлар: Expert `6b2983ee04f1b3be7f5d081c` 1 январь 16:00 ва lesson `6b296a68b1c61d5afb3d4f26` 21:00 (Хитой). Exact GET ҳали scheduled/pending: бу ҳозирча нашр муваффақиятсизлиги эмас, лекин уланиш тўсиғи. Яна Jan2–3 тўртта pending бор. Бу натижа 03:24 даги соғлом уланиш текширувидан кейинги янги ҳолат.

## Ўлчовлар ва ledger
- RU native аналитика тўлиқ саҳифаланди: Instagram 46, YouTube 30 ёзув. Уларнинг ҳақиқий native account feeds’и ҳам тўлиқ саҳифаланди (78 ва 51 platform posts). 30 кунлик чегара, video type, native/Zernio/account/permalink, publishedAt ва provider lastUpdated текширилди.
- 76 raw’дан 9 таси media/time/provenance шартларига мос эмас; 20 та айнан аввалги metric snapshot такрори сақланмади. 47 та янги lifetime observation: Instagram 25, YouTube 22. Янгилар билан 2238/2238 canonical validator PASS, normalized duplicate ва бир хил snapshot метрикаларида зиддият йўқ.
- Файллар: `instagram-2027-01-01-ru.json` ва `youtube-2027-01-01-ru.json`. Provider-post sync вақти observedAt сифатида сақланган, collection вақти унинг ўрнини босмаган. YouTube тасдиқланмаган reach/watch/skip/saves/shares/follows ноллари null қолдирилди. 24h ёки 7d деб номланмади.
- Уланган аккаунтлардаги 183 eligible published video учун exact generic analytics ўқилди. Бу endpoint metric timestamp бермайди; шунинг учун бу қамров далили, янги timestamped snapshot эмас. List endpoint 50 та билан чекланган scopes бор; тўлиқ тарихий generic қамров деб айтилмайди. RU native cohort алоҳида тўлиқ саҳифаланди. Уланиши узилган FB RU’даги қўшимча ўлчовга уринмадик.
- 277 та ledger mapping canonical valid. Қайта солиштириш керак бўлган уланган 49 та exact GET: 48 scheduled no-op, 1 тарихий Facebook TJ failed. Exact `reconcileProviderReadbacks` 48 тасида нол ўзгариш; registry JSON тенг. Эски failed’ни scheduled устидан ёзмадик ёки қайта юборишга уринмадик. FB RU’нинг ўқилмаган ledger қисми connection-blocked. Ledger patch йўқ.

## Creative attribution истисноси
Dec30 тузатилган бешта RU видео учун current ledger’да аввалги approved media hash қолган. Old approval/history’ни ўзгартириш бу Feedback ваколати эмас. Қуйидаги exact post identities raw метрикалари ҳақиқий бўлса ҳам creative/Discovery/serial input’дан чиқарилди:
`6b295fad12b67f7afc95e9c5`, `6b29601a8c8febf0b84dce43`, `6b2960924cf23466b9f55af2`, `6b2961008432133a297dfa22`, `6b29619a00196e118dba2199`.
Жами 15 та тарихий/янги raw row шу хавфдан ҳимоя учун analysis’дан чиқарилди. Mapping’ни қайта қўллаб эски creative’ни беихтиёр тикламадик. Қайта рендер/пост ёки source/approval hash тузатиш қилинмади; алоҳида аниқ receipt reconciliation керак.

## Изоҳлар: фақат ўқиш
- 12 connected video account catalog саҳифаланди; 170 та unique account/platform/post ўқилди. Бу барча қайтган тарихий catalog қамрови, фақат бугунги изоҳлар эмас. 3 та reply thread алоҳида олинди; ҳеч қандай қолган pagination йўқ.
- 675 root, 578 reply. 520 root’да owner жавоби бор, 26 owner root, 129 тасида owner жавоби олинмади. Бу тасдиқланган Support backlog ёки етказилмаган DM дегани эмас; эски жавобсиз emoji/изоҳлар ҳам бор.
- TikTok: 31 пост / 53 root / 70 reply / 40 owner-answered / 1 owner root / 12 no-owner-reply retrieved.
- Instagram: 118 / 583 / 480 / 453 / 21 / 109.
- Facebook TJ: 3 / 6 / 0 / 0 / 4 / 2. Facebook RU connection-blocked, нол изоҳ деган хулоса йўқ.
- YouTube: 18 / 33 / 28 / 27 / 0 / 6. Threads catalog бўш. Permission error қайтмади. Instagram’да catalog-positive/root-empty битта қамров тафовути бор; уни нол изоҳ деб ҳисобламаймиз.
- Автоматик матн фильтрида шошилинч payment/refund/fraud белгиси топилмади; бу барча матннинг инсон модерацияси билан текширилганини англатмайди. Public ҳисоботга customer матни/исми киритилмади. Reply/send/reaction/moderation: 0. Support Worker ягона автоматик sender бўлиб қолади.

## Таҳлил ва кейинги қадам
- Canonical `content:feedback`, `content:viral-plan`, `content:buffer`, `content:variety -- --results` ажратилган exact-main нусхада ҳақиқатан ишлатилди. Янги 47 snapshot ва attribution истисноси билан safe canonical analysis: 177 recent post/window, 0 comparable fixed-window group, no-automatic-winner.
- Discovery: 10 nonlegacy tracked family; 0 eligible threshold hit, 12 unbound threshold snapshot. Мос келмаган platform/account/language/type/window’ларни қўшиб winner чиқарилмади. Янги script, Hook/CTA, experiment ёки calendar ёзилмади.
- Serial: 21 account/language/story group, 0 exact-7d pair, 4 separately labelled lifetime-72–96h directional pair. Follows/profile visits йўқлиги null; individual returning viewers ёки causal lift исботланмаган.
- Exact baseline due CLI’да 11 та third-day post. Янги provider timestamp’лар 60–96h талабини RU primary Instagram ва YouTube’да 2 таси учун қоплади; қолган 9 тасида вақтли metric далил етишмайди. Generic GET борлиги етарли эмас; collectedAt proxy ишлатилмади.
- **Jan4–10 structural source-buffer ҳозир 5/7**, аввалги 7/7 хулоса жорий stricter promo-plan gate’га тўғри келмайди. Jan5 `beef-noodles-voice` ва Jan7 `xiexie-dictionary-lookup` учун default language’ларда complete source-bound promo plan талаб қилинади. Source JSON йўқолгани ёки media бузилгани исботланмаган. Бу existing Calendar/Growth’га handoff, Feedback’нинг муаллифлик ёки нашр рухсати эмас; Professional owner HOLD’ни қайта бошламаймиз.
- Visual-variety A/B qualifying sample 0/0 — insufficient evidence. S6 authenticated Support export/cache олинмади: unknown/unattempted; Zernio изоҳлари унинг ўрнини босмайди.
- Current pinned bot main’да push CI йўқ; scheduled Studio review queue `53057503314` SUCCESS. Олдинги parent `feb2d649` push consistency `53027778956` ва account-feedback schedule `53041353615` SUCCESS. Бу ҳали янги candidate commit/CI натижаси эмас. Очиқ feedback draft PR’лар кузатилди; candidate snapshot билан дубликат эмас.
- Фақат мустақил QA тасдиқлаган exact 47 append-only observation ва шу dated report root’нинг fresh-main/path/blob preflight’идан кейин сақланиши мумкин. Янги account блокини owner’га айтиш ва source-buffer handoff — амалий натижа. Ҳеч қандай production, paid provider, media, calendar, social ёки code ўзгариши қилинмади.
