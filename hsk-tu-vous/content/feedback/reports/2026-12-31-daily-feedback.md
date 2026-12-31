# 2026-12-31 Content Feedback

## Кузатув
- Текширув: 08:00–08:12 Asia/Shanghai. Манба main: `75e31fd2c6c463f980e1a83c4ee52c8131a2499b`; охирги қайта ўқишда ўзгармаган. Analyst ва мустақил QA: GPT-6.1 Sol xhigh, ҳақиқий Astra High ишга тушиши аккаунт томонидан рад этилгандан кейин.
- 13 аниқ видео аккаунтдан 12 таси уланган. Facebook RU қайта улангани тасдиқланди; Facebook TJ ҳали қайта улашни кутмоқда. Уланиш тиклангани тарихий муваффақиятсиз пост нашр қилинганини англатмайди.
- Instagram RU 45 ва YouTube RU 29 native аналитика ёзуви тўлиқ саҳифаланди. 9 та ёзув видео/вақт/манба текширувидан ўтмагани учун ўтказилди; 21 та аввалги аниқ snapshot такрори сақланмади. 44 та янги native ўлчов ва 30 декабрда QA ўтган, лекин сақланмаган 37 та ўлчов тикланди.
- Иккита номзод файл: `instagram-2026-12-31-ru.json` 40 та, `youtube-2026-12-31-ru.json` 41 та. Жами 81 та; мавжуд 1901 билан бирга 1982 та аниқ canonical validator PASS. Барчаси lifetime, provider-post sync вақти сақланган; 24h ёки 7d деб аталмаган. YouTube reach/watch/skip/saves/shares/follows каби тасдиқланмаган ноллар null қолдирилди.
- 12 аккаунтда 208 та eligible видео учун аниқ пост аналитикаси ўқилди. Generic endpoint алоҳида metric timestamp қайтармайди; бу 208 жавоб қамров далили, янги вақтли raw snapshot эмас. RU native далил юқорида алоҳида сақланди. Рўйхат endpoint’ида лимит бор: RU жуфтлик 50/118, TJ жуфтлик 50/51, FB/Threads 50/51; RU native тўлиқ саҳифаланди, бошқаларда тарихий қамров тўлиқ деб айтилмайди.
- Ledger: 277 ёзув текширилди. Қайта солиштириш керак бўлган уланган 69 та exact GET: 68 scheduled no-op, 1 эски Facebook RU failed. Ўша тарихий failed’ни scheduled устидан ёзмадик, қайта юборишга уринмадик. Facebook TJ 8 та readback уланиш сабаб тўсилган. Ledger patch йўқ.

## Манба тенглиги бўйича муҳим чеклов
30 декабрда тузатилиб, ўша post ID’ларда нашр қилинган бешта RU видео учун жорий ledger’да аввалги тасдиқланган video hash қолган. Мустақил QA маҳаллий тузатилган master файлларни солиштириб, бешала hash фарқини тасдиқлади. Шунинг учун қуйидаги post ID’лар бўйича raw метрикалар сақланади, аммо creative/Discovery/serial баҳосидан чиқарилди:
`6b295fad12b67f7afc95e9c5`, `6b29601a8c8febf0b84dce43`, `6b2960924cf23466b9f55af2`, `6b2961008432133a297dfa22`, `6b29619a00196e118dba2199`.
Фақат raw.content=null етарли эмас: canonical mapping эски манбани қайта боғлайди. Шу боис analysis input’дан ушбу 5 ID ва уларга тегишли 5 raw snapshot алоҳида чиқарилди. Feedback овоз, видео, source/approval hash ёки тарихни ўзгартирмайди; оператор аниқ тузатиш receipt’ини алоҳида reconciliation қилиши керак.

## Изоҳлар (фақат ўқиш)
- 81 пост каталоги, 171 root, 155 жавоб ўқилди; етишмаган 2 та reply thread алоҳида тўлиқ саҳифаланди.
- 133 root’да аккаунт эгасининг жавоби бор, 3 таси эгасининг ўз root изоҳи, 35 тасида эга жавоби олинмади. Бу тасдиқланган Support backlog ёки етказилмаган DM дегани эмас.
- Instagram: 46 пост / 103 root / 83 reply / 79 owner-answered / 22 no-owner-reply / 2 owner-root.
- YouTube: 11 / 26 / 24 / 23 / 3 / 0.
- TikTok: 21 / 42 / 48 / 31 / 10 / 1.
- Facebook RU: 3 пост каталогда изоҳ бор деб кўрсатилган, лекин root endpoint бўш қайтди: 3 қамров тафовути, нол изоҳ бор деган хулоса эмас. Threads ва UZ TikTok изоҳ каталоги бўш. Уланган сўровларда permission error йўқ, pagination тугаган.
- Шошилинч тўлов/хавф шикояти топилмади. Регуляр ифодадаги битта “ошибка” мослиги оддий ўқиш ҳақидаги изоҳ эди ва унга жавоб берилган. Customer матни/исми ҳисоботга киритилмади. Send/reply/reaction/moderation амаллари: 0.

## Таҳлил
- Каноник `content:feedback`, `content:viral-plan`, `content:buffer`, `content:variety -- --results` ҳақиқатан exact-main ажратилган нусхада бажарилди. Янги snapshot’лар ва манба истисноси билан аниқ pure canonical analyzer қайта ишлатилди: 169 recent post/window, 0 comparable fixed-window гуруҳ, no-automatic-winner.
- Discovery’да 10 та nonlegacy family tracking eligible, лекин уларнинг бирортасида тасдиқланган threshold hit йўқ: 0 eligible hits; family ҳолатлари retry ёки pending. 12 та unbound threshold snapshot бор, лекин уларни lesson натижаси деб боғлаш мумкин эмас. 3000 view ва Instagram skip<=65 gate сақланди; lifetime fixed-window ўрнига ишлатилмади.
- Serial: 21 account/language/story гуруҳи, 0 exact-7d pair, 3 lifetime-72–96h directional pair. Viewer-level қайтиш ёки causal winner исботланмаган.
- Янги учинчи кунлик 60–96h талабида 13 та due post бор эди. Янги native snapshot’лар RU primary Instagram ва YouTube’нинг 2 тасини ёпади; қолган 11 тасида generic GET бор, лекин metric timestamp етарли эмас. Келаси одатий циклгача 31–34 соатлик ойна бор; collection вақти provider observation вақти ўрнини босмади.
- Jan4–10 source buffer 7/7 структур тайёр, media ёки owner publication approval тайёр дегани эмас. Visual-variety A/B 0/0 qualifying sample: insufficient-evidence.
- S6 Support: маҳаллий тасдиқланган readback cache йўқ; expected authenticated export олинмаган. R2 private object бевосита ўқилмади; натижа unknown/unattempted, Zernio билан алмаштирилмади. Private customer cohort ёки маҳсулот конверсияси баҳоланмади.
- Очиқ feedback-related PR #116 ва #124 draft’лари observation dataset эмас; ушбу snapshot’ларни такрорламайди. #110 creative policy таклифига тегилмади.
- Exact main учун push workflow йўқ: overnight bot commit. Олдинги parent push ва overnight scheduled workflow ҳолатларини QA алоҳида текширди; бу номзодларнинг ҳали commit/CI натижаси йўқ.

## Гипотеза, тажриба ва қарор
- Кўришлардан янги мижоз, харид, эслаб қолиш ёки шахсий қайтишни хулоса қилмаймиз. Ёзувлар ўрганиш учун етарли comparable evidence эмас.
- Янги сценарий/календарь/Hook/CTA/эксперимент ёки social ўзгариш: йўқ. Professional кейинги ҳафтаси бўйича owner HOLD сақланади.
- Фақат 81 та текширилган append-only observation ва ушбу ҳисоботни root/QA тасдиғидан кейин сақлаш мумкин. Бешта тузатилган RU media/source receipt боғланиши алоҳида оператор вазифаси. Кейинги цикл 11 та қолган third-day ўлчовни аниқ provider timestamp билан қайта текширади.

