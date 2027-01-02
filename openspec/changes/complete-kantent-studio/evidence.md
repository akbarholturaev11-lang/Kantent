# 2026-12-28 · Qayta tekshirish dalillari

[Ijro navbati](tasks.md) · [Qamrov va bog‘lanishlar](design.md) · [Mahalliy sinov tartibi](../../../hsk-tu-vous/content/studio/README.md)

## Qaysi kod saqlandi

- Tekshirilgan `main` va `feat/shop-video-factory-20261228` bir xil `1cd60f3f` nuqtada edi. SHOP’ning mahalliy ishchi fayllaridan 24 format, RU va TG ssenariylari, sahna, dizayn, navbat, taklif va nashrdan oldingi tekshiruvlar olindi. Migratsiya raqami to‘qnashmasligi uchun `0014_shop_video_packs.sql` ishlatildi. Avtomatik o‘chirish yoqilmadi. Asl ishchi nusxa o‘z holida qoldi.
- `feat/kantent-studio-20261228` tarmog‘i [#156](https://github.com/akbarholturaev11-lang/Kantent/pull/156) dagi `9b4e09b3` hamda undan keyingi [#167](https://github.com/akbarholturaev11-lang/Kantent/pull/167) dagi `7ff2a341` ni o‘z ichiga oladi. Ikkinchisining to‘rtta CI tekshiruvi o‘tgan. Quyidagi mahalliy o‘zgarishlar uchun masofaviy CI hali tasdiqlanmagan.
- Avvalgi ikkita navbatning 13 ta bulut va 8 ta qabul bandi [bir marta bog‘landi](design.md#avvalgi-rejalar). Birinchi tahrirdagi reja tekshiruvi tiklashga, postdan taklifgacha namuna mahalliy qabulga qo‘shildi. Akkauntni tekshirish, mahalliy MCP va yozuvsiz nashr sinovidan keraksiz server bog‘liqliklari olib tashlandi.

## Serverda oxirgi ma’lum holat

Vaqt UTC bo‘yicha. Kantent Cloud qayta o‘qilganda `ok=true`, `executionEnabled=false`. Railway’da oxirgi ko‘rilgan xizmat uyquda, bitta nusxa, 2 CPU va 8 GB xotira. 13:49:22 dagi joylashtirishda commit ko‘rsatilmagan. Tayyorlangan tarixiy to‘plam 137 fayldan, alohida solishtirish namunasi olti fayldan iborat. Tayyorlash yozuvi yangi yuklashni tasdiqlamaydi.

| Vaqt | Dalil | Xulosa |
|---|---|---|
| 13:52–13:54 | Railway HTTP jurnalida start 200, stop 204 va status 200 | Oldingi xizmat sinovi tugagan. |
| 13:56–14:01 | Saqlangan holatda start bosqichida URLError, 66,44 s, renderRequested=false. Jurnalda 13:59:15 stop 204 va 13:59:38 status 200. Shu oraliqda start topilmadi. | Yangi render yuborilmagan. Uzilishning aniq sababi ochiq. |
| Mahalliy qayta sinov | Imzolangan Worker, Railway HTTP, D1/R2 va qayta ishga tushish sinovida 2 start, 2 stop va bitta yakuniy ish. Yopiq to‘plam tayyorlashning 5 sinovi o‘tdi. | Sintetik sinov. Haqiqiy Linux natijasi va Mac o‘chiq sinov qolgan. |

3.1 da [Railway tartibi](../../../hsk-tu-vous/cloud/private-runner-image/RAILWAY_PRIVATE_CONTEXT.md) bo‘yicha joylangan kod, haqiqiy hisob, qolgan urinish va xarajatni tasdiqlang. So‘ng ruxsat bo‘lsa ulanish va javob bosqichlarini vaqt bo‘yicha ajrating. Yangi haqiqiy start, xarajat, nashr yoki serverga o‘tish amalga oshirilmadi.

## Natijadan yangi ssenariygacha

Mahalliy yozuvlardan 45 tasdiqlangan post bo‘yicha 78 taklif hisoblandi. Birgina RU Expert Instagram taklifida kirish o‘zgardi. 15-dekabrdagi post uchun 27-dekabr kuzatuvida 267 ko‘rish, 81,8% o‘tkazib yuborish va o‘rtacha 13,44% tomosha ulushi qayd etilgan.

- Avvalgi kirish — «Знаешь тысячу слов, а говорить можешь?»
- Sinov taklifi — «Мне, пожалуйста…» Бариста ждёт, а слово «чай» осталось в меню.

Bu bitta postning jami kuzatuvi. Taqqoslash uchun teng muddatli guruhlar, ro‘yxatdan o‘tish va xarid ta’siri hali yo‘q. Boshqa tilga o‘zgartirish o‘tkazilmadi. Yangi videolar nashr qilinmadi.

## Nashr oldida ochiq masalalar

SHOP tasvirining xeshi va foydalanish huquqi tekshirildi. Narx va qoldiq eski suratdan olinmasin. HSK AI yuklash sahifasi 200 qaytardi, LakLak 403 qaytardi. HSK AI ichidagi kirish va SHOP xaridigacha sinov yakunlanmagan. Instagram’dagi SHOP, Facebook’dagi HSK AI va Akbarholturaev ulanishlari qayta tekshiruvni talab qiladi. Eski post, buyurtma, e’lon navbati va tasdiqlar o‘zgartirilmadi.

## Mahalliy qayta sinov · f615af5e

| Tekshiruv | O‘tdi | Xato | O‘tkazib yuborildi |
|---|---:|---:|---:|
| Asosiy Node, studiya va SHOP | 1112 | 0 | 0 |
| Ijrochi, integratsiya va server tasviri | 91 | 0 | 0 |
| Auth Worker va Workerd | 55 | 0 | 1 |
| Railway kontekstini tayyorlash, Python | 5 | 0 | 0 |

Linux uchun mahkamlangan HyperFrames muhiti Mac’da yo‘q. Shu sinov ochiq. Yetti alohida Railway va ovoz tekshiruvi umumiy testlarga kiradi va qayta sanalmadi. Lint, TypeScript, loyiha qoidalari va OpenSpec qat’iy tekshiruvlari o‘tdi. Ikki eski ovoz xatosi Mac’dagi ajratilgan ijrochi FFmpeg’ni topmagani bilan bog‘liq edi. Linux yo‘li saqlangan.

Qayta sinashda ikkala rakursning fayli bir xil chiqqani aniqlandi. Remotion avvalgi kompozitsiya parametrini qayta ishlatgan. Har suratning hisoblangan va uzatilgan parametrlari endi bir xil kadrga bog‘lanadi. Takror yoki yetishmagan rakurs rad etiladi. Xatoli urinish to‘xtatilib, dastlabki dalil saqlangan.

SHOP’da birinchi kadr rakursi o‘zgartirilganda 11/12 bo‘lak qayta ishlatildi. 15,565 soniyada boshqa fayl hosil bo‘ldi. Avvalgi rakursga qaytishda 12/12 bo‘lak qayta ishlatildi. 4,623 soniyada MP4 xeshi asl holatga qaytdi. Ovozning xeshi o‘zgarmadi. Kalendarni yozmasdan o‘qigan sinovda manba post va tavsiya etilgan kirish aynan RU Expert Instagram uchun mos keldi.

## Videolar

Vaqt faqat mahalliy renderga tegishli. Sinovlar qisman bir vaqtda bajarilgan. Tayanch suratlar alohida o‘lchandi. HSK AI va Expert uchun mavjud tasdiqlangan ovoz, SHOP uchun avval saqlangan bepul ovoz ishlatildi. Qayta sinovda yangi ovoz so‘rovi bo‘lmadi. Render provayderi uchun qo‘shimcha sarf 0 USD. Jami mehnat, elektr, oldingi generatsiya va server hisobining yakuniy narxi aniqlanmagan.

| Yo‘nalish · RU | Video | Rakurslar | Tayanch suratlar | Render | SRT | MP4 SHA-256 boshi |
|---|---:|---:|---:|---:|---:|---|
| hsk-ai | 26.07 s | 21 × 2 | 13.38 s | 138.34 s | 34 | `bdb400edc92b1d95` |
| shop | 18.30 s | 12 × 2 | 8.42 s | 102.03 s | 28 | `3fe216bd804002f7` |
| professional | 29.17 s | 23 × 2 | 22.21 s | 92.10 s | 54 | `14e159c85dde99e4` |

Barcha 56 bo‘lak bo‘sh keshdan tayyorlandi. 112 tayanch suratda har bir juftlikning xeshi farqli. 1080×1920, 30 fps fayllarning barchasi to‘liq dekodlandi. Video va ovoz xeshlari avvalgi tanlangan montajga mos. Ovoz bilan bir vaqtdagi korrelyatsiya 0,99988 dan yuqori. SRT matni va vaqti tekshirildi. Kadrlar jadvalida kafedagi tushunmovchilik, katak ichiga yozish va buyurtma paytida so‘zni eslay olmaslik ketma-ketligi ko‘rildi.

SHOP F07 maqsadi 22–34 s, amalda 18,30 s. Ovoz cho‘zilmadi. Telefon va quloqchinda tabiiy nutq, barcha tillarda mustaqil ko‘rik va egasining nashr tasdig‘i ochiq. Xususiy fayllar shu ishchi nusxada `hsk-tu-vous/review/studio/delivery/` ichida saqlangan. To‘liq xeshlar `technical.json` da, ssenariy `next-script.md` da. Git ichiga asl media qo‘shilmagan.
## 2026-12-29 · To‘liq ekranli sinov · a35c8b32

[Ijodiy xarita](creative-scope.md) va [texnik topshiriq](handoff.md) ishni bir-biriga aralashmay davom ettirish uchun ajratildi. OpenSpec’dagi ijro bandlari o‘z joyida. Asl ovoz va birinchi ko‘rik fayllari saqlandi. Ikkinchi ko‘rik materiallari mahalliy `hsk-tu-vous/review/studio/fullscreen/` ichida.

| Video | Soniyalar | Render vaqti | MP4 SHA-256 boshi |
|---|---:|---:|---|
| HSK AI | 26,07 | 132,61 s | `d8f54f3b56957612` |
| SHOP | 18,30 | 84,38 s | `637ccf6963c8b7e5` |
| PROFESSIONAL FORMAT | 29,17 | 94,05 s | `de1390d1dd7a8f51` |

To‘liq dekodlash, asl ovoz xeshi, subtitr vaqti, 56 kadrning ikki rakursi tekshirildi. 171 ta namunada sarlavha, replika va subtitrning brauzerdagi chegaralari xavfsiz maydon ichida qoldi. Bu hisobga mobil ilova ustidagi real ko‘rik kirmaydi. Kadrlar jadvali ko‘rildi. Avval Panda panjasi ko‘tarilgan holatda boshqa tayanch chizig‘i ishlatilgani uchun Expert sinovi to‘xtadi. To‘g‘ri tayanch tanlandi va qayta sinov o‘tdi.

[Liquid Glass](https://github.com/bilalgursen/liquid-glass) reyestrining 42 fayli mahalliy `review/studio/glass-check/` ga olindi. MIT litsenziyali prujina harakati replikaga ulandi. Personajlar loyiha manbasidan olingan. Og‘iz ochilishi asl ovoz kuchiga moslangan. Kamera yoki so‘z harakatini tasdiqlash uchun egasining ko‘rigi qolgan.

Asosiy 1 113 ta test, lint, TypeScript va sozlamalar tekshiruvi o‘tdi. 6 ta tilga xos qoralama va SHOP uchun 48 ta kirish varianti yangilandi. Kalendar taklifida avvalgi post bo‘yicha faqat RU Expert Instagram o‘zgardi. Videolarga avvalgi ovozlar ishlatildi. Yangi ssenariylar qoralama holida. Server holati bu bosqichda qayta sinovdan o‘tkazilmadi. Pulli xizmat va nashr bo‘lmadi.

## 2026-12-29 · Server, integratsiya, nashr va analitika · `feat/kantent-studio-infra-20261229`

Baza commit `cc40bc28` dan alohida worktree (`~/Projects/Kantent-studio-infra-20261229`) va `feat/kantent-studio-infra-20261229` tarmog‘ida bajarildi. Ijodiy guruh ishchi nusxasi (`Kantent-studio-20261228`), ijodiy fayllar (`content/studio/`, `content/shop/`, `src/studio/`, `director.mjs`, `renderer.mjs`, `creative-formats.json`, Hook/CTA/ovoz profillari), tasdiqlangan ovozlar, asl mahsulot rasmlari va tarixiy nashr kvitansiyalari o‘zgartirilmadi. Qo‘shimcha sarf: **0 USD** (yangi Railway start/deploy, TTS/rasm so‘rovi, Zernio post yoki SHOP buyurtmasi bo‘lmadi).

### Haqiqiy server va provayder faqat-o‘qish dalillari

| Manba | Tekshirilgan vaqt (UTC) | Haqiqiy dalil | Xulosa |
|---|---|---|---|
| Railway `kantent-private-runner` (`89314792-...`) · deploy `c249e22d-...` | 2026-12-28 16:08–16:12 | `SLEEPING`, `sfo`, 2 vCPU / 8 GB, 1 nusxa, `sleepApplication=true`, Dockerfile V3, 2 env var; 13:49:22Z da `7ff2a341` (`prep-evidence-final.json`) dan yuklangan (`cc40bc28` dan eski). `build_logs` RailQL so‘rovida 0 qator (saqlanmagan). VM 13:51:36Z da uyg‘onib 14:06Z gacha ochiq turgan; 13:54:04Z–13:59:15Z oralig‘ida 0 HTTP log, 0 TCP 8080 oqim, 0 DNS va bo‘sh CPU (`0.00001–0.000033`). Saqlangan `render-once-state.json` (`fence=1798466311893` = 13:58:31.893Z, `at=start`, `reason=URLError`, `renderRequested=false`, `exactStop=true`, 66,44 s) da mijoz (`Python-urllib/3.14`, `ProxyHandler({})`, `timeout=40`) Railway chetiga yetmay uzilgan; `finally` 13:59:15.749Z da `stop 204` (14 ms upstream) va 13:59:38.282Z da `status 200 running:false` (11 ms upstream) olgan (mijoz tomonda 22,53 s ulanish pauzasi). | **3.1 sababi isbotlandi:** yangi render boshlanmagan, mijoz-chet ulanish uzilishi `URLError` ni yashirgan. |
| Railway hisob-kitobi (`ffb17e21-...`) | 2026-12-28 16:10 | Hobby (`2026-12-02..2027-01-02`): amaldagi `$7.52` (`$5.00` kirish chegarasidan `+$2.52`), prognoz `$8.80`, bepul kredit **`$0.00`**, sarf limiti **`none`**. `kantent-private-runner` ulushi 34,47 s CPU / ~$0.0037 RAM. | Bepul kredit `$0.00` va limit `none` bo‘lgani uchun yangi jonli start/deploy bepul emas va yuborilmadi. |
| Kantent Cloud & Cloudflare MCP | 2026-12-28 16:12 | `https://kantent-cloud.hsk-ai-shop.workers.dev/.well-known/oauth-authorization-server` → HTTP 200, `scopes_supported: ["kantent.read","kantent.prepare"]` (`kantent.manage` yo‘q ⇒ `KANTENT_CURRENT_STAGE=0`, `KANTENT_PRIVATE_PREVIEW_STAGE=0`). Cloudflare MCP (`52007440...`) Workers/D1/R2 endpointlarida 403/401 (o‘qish ruxsati yetishmaydi). | 3.2 da Cloudflare o‘qish ruxsatlari va Railway budjet limiti ochiq. |
| Yopiq to‘plam va 6-fayl pariteti (faqat o‘qish) | 2026-12-28 16:13 | `prepare-railway-context.py --verify-only` (`/private/tmp/kantent-railway-source-7UMSPq/verified-upload-final`, 137 fayl, `receiptSha256: 3b0aa3f7...`) PASS; `/private/tmp/kantent-railway-deploy-0Q3Uy5/reference-manifest.json` 6/6 SHA-256 PASS. Docker daemon o‘chiq (`DOCKER_RUNNING=false`). | 3.3 jonli Linux solishtiruvi ochiq. |
| Zernio 8 server / 16 akkaunt | 2026-12-28 16:14–16:16 | **14/16 ulangan** (shu jumladan SHOP IG `@hskai.shop` `6b1ae4ee...` 15:07Z da qayta ulangan va TG `@hskaishop`), **2/16 uzilgan (`needsReconnection=true`)**: RU Facebook `HSK AI` (`6b145428...`, checkpoint) — **12 ta band post** (`2026-12-29..2027-01-03`) xavf ostida; TJ Facebook `Akbarholturaev` (`6ae161de...`, parol/token) — **6 ta band post** (`2026-12-29..2027-01-03`) xavf ostida. Jami 108 band post (90 sog‘lom, 18 xavf ostida, 0 SHOP). | 4.1 da ikki FB sahifasini qayta ulash shoshilinch; sog‘lom 14 yo‘l ta’sirlanmaydi. |
| Domen, yo‘naltirish va katalog | 2026-12-28 16:15–16:16 | HSK AI 24/24 qisqa havola (`hskai.app/{insta,tiktok,yt,fb,threads,tg}{"",/tj,/uz}` + `/pro`) → **302**; `hskai.app/`, `/download`, `/ru\|uz\|tj/news/` → **200**; `shop.hskai.app/`, `/api/v1/health`, `/p/erichkrause-large-square-notebooks-10` → **200**; `laklak.tj/ru/products/78901` → **403** (tashqi himoya). SHOP MCP: `prd_Z0VM7T8nvJS7GmyEc8qPBg` (`PUBLISHED`, rev 3), `ofr_E_BYknGr-LkdLeB8nO_cvA` (`3000` TJS minor, `in_stock`, qty `49`, `expires_at: 2026-12-31T07:13:07Z`, rev 3), `med_eA-SNIKMfz1X5CCtyHau4Q` (`APPROVED`, `VERIFIED_SUPPLIER_LICENSE`). Qo‘shni `main` commitlar: `HSK-AI-Bot` `e1cd1578`, `HSK-AI-SHOP` `5244c090`. | 2.1 bog‘lash dalili real SHOP rev 3 va haqiqiy lokal skrinshot bilan tasdiqlandi; 4.1 da ilova kirishi va SHOP sinov buyurtmasi ochiq. |

### Kod va mahalliy/sintetik tekshiruv natijalari

Qo‘shilgan texnik modullar:
- **3.1:** `cloud/private-executor/runner-diagnostics.mjs` + `runner-transport.mjs` (chegaralangan `KANTENT_RAILWAY_CONTROL_TIMEOUT_MS`, sir-redaksiyalangan faza tasnifi, ikkinchi start yubormasdan noaniq startni yarashish).
- **2.1:** `scripts/studio/freshness.mjs` (HSK AI/SHOP/Expert manba versiyasiga bog‘lash; SHOP’da `videoFactRevision` vs `offerCopyRevision` ajratilgan — narx o‘zgarishi narxsiz videoni buzmaydi, faqat post matni/tasdig‘ini yangilaydi; qoldiq tugashi, muddati o‘tgan aksiya, media huquqi bekor qilinishi, o‘chirilgan funksiya yoki Expert CTA’si yopiladi).
- **3.4–3.5:** `scripts/studio/mcp-bridge.mjs` + `scripts/ai-control.mjs` (38 canonical MCP vosita ro‘yxatini o‘zgartirmay `ai_control status` ga studiya bosqichlari holatini ulash, begona fayl va eskirgan lease/fence rad etish) hamda `cloud/auth-worker/test/railway-recovery-fencing.test.mjs` (Workerd D1/R2 + real Railway HTTP wrapper: dublikat so‘rov, `current_lane_busy`, o‘rtada uzilish, sovuq tiklanish, eskirgan fence rad etish va bitta yakuniy commit).
- **4.1–4.3:** `scripts/studio/route-health.mjs`, `scripts/studio/prepublish-guard.mjs`, `scripts/studio/scheduler-cutover.mjs` (route izolyatsiyasi, nashrdan oldingi qayta tekshiruv, muddat o‘tishi/uzilish/qisman muvaffaqiyat/noaniq post reconciliation dry-run, yagona rejalashtiruvchi `writerEpoch` cutover va orqaga qaytish).
- **4.4–4.5:** `scripts/studio/learning.mjs` (1:1 post-natija noyobligi — bir natija ikki postga yozilmaydi; `orders`, `refunds`, `returnedMinor` ajratildi) + `scripts/studio/experiments-loop.mjs` (bitta o‘zgarishli cheklangan sinov, teng kuzatuv oynasi qarori, uch loyiha qisqa hisoboti).
- **macOS test barqarorligi:** 9 ta mavjud bulut testi, `current-zernio-fixture.mjs`, `canonical-workspace.mjs` va `ai-cloud-local-preview-runner.test.mjs` da `os.tmpdir()` uchun `fs.realpath` va ikki polling chegarasi tuzatilib, barcha testlar standart macOS muhitida nol xato bilan o‘tadigan qilindi (xavfsizlik tekshiruvlari yumshatilmadi).

| Tekshiruv (mahalliy / sintetik) | O‘tdi | Xato | O‘tkazib yuborildi |
|---|---:|---:|---:|
| Asosiy Node va studiya (`scripts/*.test.mjs scripts/studio/*.test.mjs`) | 1123 | 0 | 1 |
| SHOP zavodi (`scripts/shop-factory/*.test.mjs`) | 5 | 0 | 0 |
| Ijrochi, integratsiya va server tasviri (`cloud/private-executor`, `integrations`, `private-runner-image`) | 92 | 0 | 2 |
| Auth Worker va Workerd (`cloud/auth-worker npm test`) | 56 | 0 | 1 |
| Python Railway & private-image tayyorlash (`test-prepare-*.py`) | 10 | 0 | 0 |
| `npm run check:consistency`, `npm run lint` (`eslint src && tsc`), `openspec validate --all --strict` | Barchasi o‘tdi (3/3 OpenSpec) | 0 | 0 |

### Qolgan ochiq bandlar (jonli / tashqi qabul talab qiladi)

- `2.1` va `3.1` → `[x]` (dalil bilan yopildi).
- `3.2` — Cloudflare MCP o‘qish ruxsatlari, Railway budjet chegarasi, yangi commit CI va deploy pariteti.
- `3.3` — Docker/Linux muhitida tasdiqlangan tarixiy ovoz bilan Linux vs Mac solishtiruvi.
- `3.4` — 2.3 dagi ijodiy yakuniy paketlar tayyor bo‘lgach real bog‘lash va qabul.
- `3.5` — Mac o‘chiq holda haqiqiy vakolatli mijoz + masofaviy serverda uzilishdan tiklanish sinovi.
- `4.1` — Uzilgan RU/TJ Facebook sahifalarini qayta ulash (18 band post) + HSK AI kirish va SHOP sinov buyurtmasi tekshiruvi.
- `4.2–4.3` — 2.4 yakuniy paketlari va egasining alohida ruxsatidan so‘ng jonli nashr/migratsiya va birinchi hafta kuzatuvi.
- `4.4–4.5` — Tasniflangan Support qaytishi + amaldagi ruxsatli yo‘lda 7 kunlik teng oyna bilan jonli Expert sinovi va natijalarni qayta o‘qish.

### 2026-12-29 · Qo‘shimcha yangilik dalillari (5.1–5.3) · `feat/shop-video-factory-20261228`

- **5.1 (`tajik-whisper-align.mjs`, `$0.00` lokal Whisper-DTW):** `whisper-cli` (`ggml-large-v3-turbo-q5_0.bin`, MIT, `Dockerfile` da allaqachon o‘rnatilgan) + `-nfa -dtw large.v3.turbo` + `≤22 s` pauza-chunking + `105 ms` onset-lead + skriptdan izolyatsiyalangan Needleman-Wunsch tekislash sinovdan o‘tdi:
  - 5 ta real saqlangan TJ+ZH dars (371 so‘z, Gemini tasdiqlangan `captions.vtt` ga qarshi): `353/371` (**95.1%**), mediana xato **`52.8 ms`**, p90 **`174.5 ms`**, `≤250 ms`: **92.4%**, xarajat **`$0.00`** (1 urinish).
  - SHOP `#01 Puck` (`01-gemini38-puck-male.mp3`, 11.74 s): **`26/26` (100.0%)**, 3.41 s, **`$0.00`**; soxta 3 ta so‘z (`китобхона`, `телефон`, `самолет`) tekshiruvida **`3/3` (100%)** ushlandi (`ok: false`).
  - `feat/shop-video-factory-20261228` da `whisper-stt.mjs` (`ru-RU`, `tg-TJ`, `uz-UZ` barchasi lokal `whisper`, `HSK_AI_TG_STT_PROVIDER=gemini` zaxira), `generate-voice-gemini.mjs`, `weekly-autopilot.mjs`, `AI_RULES.md`, `AGENTS.md`, `WORKFLOW.md`, `weekly-autopilot.json` yangilandi (`npm run lint`, `check:consistency`, `86/86` test yashil).
- **5.2 (SHOP pilot + xavfsiz media tozalash):** ErichKrause (`prd_Z0VM7T8nvJS7GmyEc8qPBg`, rev 3) uchun narxsiz (evergreen) 9/10 pilot video (`review/shop/shop-erichkrause-large-r3-p12/`: `F01/F07/F13/F19/F20` RU + `F01/F07` TJ `#01 Puck` `35/35` va `26/27` `$0` align + `F13/F20` TJ kinetik) render qilindi, audio va kadrlar tekshirildi (0 post nashr qilindi). `F19-tg` Gemini Free Tier kunlik `10/10` limiti (HTTP 429, kalit almashtirilmadi) tufayli egasi `$5` limitli Paid Tier yoqqach yoki resetdan so‘ng chiqariladi. `scripts/purge-published-media.mjs` + `purge_published_media` MCP dry-run (`checked=256`, `purged=2`, `12.84 MB`, 115 tasdiqlanmagan paket himoyada) o‘tdi.
- **5.3 (sof infra ko‘chirildi — ssenariylarsiz):** `feat/kantent-studio-infra-20261229` ga faqat infra/qoida fayllari (`tajik-whisper-align.mjs`, `whisper-stt.mjs`, `generate-voice-gemini.mjs`, `weekly-autopilot.mjs`, `purge-published-media.mjs`, `voice-whisper-runtime-proof.mjs`, `current-voice-provider-worker.mjs` `'tg-TJ'` ruxsati, `AI_RULES.md`/`AGENTS.md`/`WORKFLOW.md`/`weekly-autopilot.json`) `0014_shop_video_packs.sql` va birorta ssenariy/ijodiy faylga tegmasdan qo‘shildi. Tekshiruv: `openspec validate --all --strict` (`3/3` PASS), `npm run lint` (`0` xato), `check:consistency` PASS, Node/Studio/SHOP (`43/43`), `private-executor`+`integrations` (`84/86`, `0` fail, `2` Linux-skip), `cloud/auth-worker` Workerd (`56/57`, `0` fail, `1` Linux-skip), `voice-runtime.mjs` → `ru-RU/tg-TJ/uz-UZ: whisper` (`apiCalls: 0`). Qolgan ochiq qism: `scripts/studio/source.mjs#shopTake` (`#01 Puck` ijodiy ulash) va `F19-tg` Paid Tier (`$5` limit) + egasining pilot tasdig‘i.

## 2026-12-31 · 3.2 server tekshiruvi

- Cloudflare MCP orqali `kantent-cloud`, `kantent-cloud-jobs` (D1) va
  `kantent-cloud-artifacts` (R2) ro‘yxati o‘qildi. Worker `8641271b` 100%.
  Kantent Cloud holati GitHub Actions va natijani qayta tekshirish yoqilganini,
  nashr o‘chiqligini ko‘rsatdi. Bu amaldagi resurslar ro‘yxati, yangi deploy emas.
- Railway MCP `kantent-private-runner` uyquda, kredit 0, qattiq sarf limiti yo‘q.
  Pulli start yuborilmadi.
- [Linux sinovi](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52991205345)
  ro‘yxatdagi 4 ta yangi Studio vositasida to‘xtadi. Ikkinchi qo‘lda yozilgan
  ro‘yxat o‘rniga serverni 42 ta kanonik vosita bilan aniq solishtiramiz.
  Mahalliy tekshiruv 0 API va 0 yozuv bilan o‘tdi. Mac vaqtinchalik yo‘li
  testda haqiqiy manzilga keltirildi. Ijrochi, integratsiya va tasvir uchun
  95 test, Python uchun 10 test o‘tdi. Worker 81 ta o‘tdi, 1 HyperFrames
  tekshiruvi o‘tkazib yuborildi.

## 2026-12-31 (17:07 UTC) · 3.2a, 3.3a, 3.4b, 3.14a va 4.1 jonli tekshiruv

- **3.2a:** `a7ed8773` da [Linux tasvir CI `52991938740`](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52991938740) va [asosiy CI `52991823446`](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/52991823446) yashil o‘tdi. `0af82ad1..a7ed8773` oralig‘ida `cloud/auth-worker/` o‘zgarmagani sababli Cloudflare v24 (`8641271b`) amaldagi Worker kodi bilan mos. Jonli `GET https://kantent-cloud.hsk-ai-shop.workers.dev/mcp` -> HTTP `401`, `/.well-known/oauth-authorization-server` -> HTTP `200`. `a7ed8773` uchun 1 617 faylli yopiq to‘plam (`receiptSha256: 8ef00e41...`, 137 tarixiy fayl) va 6/6 tarixiy kirish fayli SHA-256 mosligi qayta tasdiqlandi. Railway `kantent-private-runner` uyquda (`7ff2a341`), bepul kredit `$0`, qattiq limit `null` — pulli start yuborilmadi.
- **3.3a:** `review/server/linux/preview.mp4` (`7a594c92` Docker linux/amd64) vs Mac tarixiy `video.mp4` solishtiruvi: `878/878` kadr, `maxPairPtsDelta=0`, SSIM `0.961703` (0 kadr `<0.90`), audio korrelyatsiyasi `0.999998609` (`-17 LUFS / 5.9 LRA / -4.5 dBTP`), qo‘shimcha TTS `$0`. Barcha 34 SRT sahifa (57 so‘z) tekshirildi: 33 aniq yakun + `#34` (`29220 ms` = `29120 ms` + `100 ms` `holdAfterWordMs`), 0 xato. 9 ta kadr juftligi (`106, 180, 265, 334, 540, 719, 720, 800, 877`) yuqori aniqlikda ko‘rildi: `什么`, `怎么`, `这是什么`, `出租车`, `火车站`, `我` va `shénme` / `zhè shì shénme?` ton belgilari toza, tofu/kesilish yo‘q; eng past SSIM (`334`-kadr `0.92656`) `PingFang SC` vs `Noto Sans CJK SC` chiziq qalinligi farqi, `877`-kadrda Linux `в` so‘zini 2-qatorga tushiradi (xavfsiz maydon ichida). Batafsil dalil maxfiy `review/server/check-a7ed8773/parity-audit-2027-01-01.json` da. Toza `main` Docker/Linux yugurishi va jonli CDP shrift/geometriya dalili `3.3` da ochiq.
- **3.4b:** `cloud/auth-worker/src/desk.mjs` da barcha rollar uchun `holder`, `until`, `outputDigest`, `costUsd` (`null` noma’lum xarajatni saqlaydi), `error`, `nextAction`, `stageStatus` (`working/blocked/approval-pending`), `roleLedger` hamda erkin `owner` buyurtmasining `topic` va `style` qiymatlarini o‘zgartirmay yetishmagan ijodiy qismni `writer` ga qaytaruvchi `return-to-author` qo‘shildi; `scripts/studio/mcp-bridge.mjs` ga `buildRoleHandoffRecord` va `github_private_factory` bosqichi qo‘shildi.
- **3.14a:** `scripts/studio/face-privacy.mjs` da harakatli tashqi videolar uchun kadrma-kadr yuz kuzatish va xiralashtirish (`videoFaceTrackKey`, `validateVideoFaceTrack`, `videoPrivacyFilter`, `privateMovingVideo`) qo‘shildi; haqiqiy 12-kadrli FFmpeg piksel testi `vf_blend` dagi 1-bazali `N` siljishini aniqladi va `(N-1)` bilan tuzatildi (0-, 5- va 11-kadrlarda harakatlanayotgan yuz `<15` kontrastda to‘liq xira, chet buyum `>150` o‘zgarishsiz; 1 kadr bo‘shliq ham rad etiladi). Umumiy `scripts/studio/face-review-policy.mjs` `prepublish-guard`, `zernio-publication-core`, `zernio-approved-publish`, `codex-local-video-publish`, `publication-batch` va `approve-package` ga ulandi.
- **4.1 (faqat-o‘qish, 2026-12-31 17:07 UTC):** Zernio’ning 8 serveri / 16 akkaunti qayta o‘qildi: **15/16 sog‘lom** (RU Facebook `HSK AI` `6b145428...` qayta ulangan, `2027-01-01..01-03` dagi 6 band postda `hold` yo‘q; faqat 10- va 25-dekabrdagi 2 eski failed post bor). Yagona uzilgan akkaunt — **TJ Facebook `Akbarholturaev`** (`6ae161de...`), unda `2027-01-01..01-03` ga 3 ta band post (`account_inactive`) to‘xtatilgan. HSK AI qisqa havolalari (`insta/yt/tiktok/fb/threads`, `/tj`, `/uz`, `/pro`) -> `302`, `shop.hskai.app` -> `200`; SHOP katalogida 3 ta `PUBLISHED` mahsulotda yangi faol taklif bor, ErichKrause rev 3 taklifi esa hali `UNPUBLISHED`/`fresh: false`. Yangi post, ovoz yoki pulli xizmat ishlatilmadi.
- **Tekshiruvlar:** Asosiy Node/Studio/SHOP **1 232** o‘tdi (`0` xato, `1` skip), Auth Worker / Workerd **82** o‘tdi (`0` xato, `1` skip), ijrochi/integratsiya/tasvir **93** o‘tdi (`0` xato, `2` opt-in FFmpeg skip), Python **10/10**, `npm run lint`, `npm run check:consistency` va `openspec validate --all --strict` (`3/3`) o‘tdi.

## 2026-12-31 (17:40 UTC) · 3.3b, 3.4b Workerd E2E, 4.1a–4.5a bo‘shliqlarni yopish

Barcha 20 ta ochiq band bo‘yicha kod va sinov bo‘shliqlari tekshirildi (`2.2` va `2.4` dagi kutishlar kod xatosi emas, haqiqiy ijodiy/ovoz/taklif/ko‘rik cheklovlari ekani tasdiqlandi). Topilgan 7 ta aniq kod/tekshiruv bo‘shlig‘i `$0` sarf va 0 jonli nashr bilan yopildi:

- **3.3b (CDP shrift/glif/geometriya tekshiruvi):** `cloud/private-executor/reference-glyph-check.mjs` va `reference-glyph-check.test.mjs` qo‘shildi. Haqiqiy headless Chrome (`127.0.0.1` loopback CDP `CSS.getPlatformFontsForNode` + DOM bounding box / overflow) 1080×1920 kadrda Hanzi (`什么`, `怎么`, `这是什么？`, `出租车`, `火车站`), pinyin tonlari (`shénme`, `zhè shì shénme?`, `chūzūchē`), RU, TG (`ӣ/ӯ/чӣ`) va UZ matnlarini tekshirdi (`PingFang SC`: `196` glif, `technicalGlyphVerdict: "PASS"`, `failures: []`, `visualVerdict: "HOLD"`), qasddan xavfsiz maydondan chiqarilgan va kesilgan kadr esa `HOLD` (`outside-safe-band`, `vertical-overflow-clipped`) bilan rad etildi.
- **3.4b (Workerd HTTP MCP E2E):** `cloud/auth-worker/test/desk-mcp-workerd.test.mjs` haqiqiy `worker.bundle.mjs` + `Miniflare` + WebAuthn OAuth PKCE + `@modelcontextprotocol/client` orqali `/mcp` da `401` rad etish, `kantent.read` vs `kantent.prepare` vakolat chegarasi, `studio.order` -> `studio.work` (`claim`, `finish` + `outputDigest`/`costUsd`, `return-to-author` + `missingCreative` + `topic`/`style` saqlanishi) -> `studio.tasks` va WebAuthn vakolat bekor qilingach `/mcp -> 401` ni tasdiqladi.
- **4.1a (Dublikatsiz yo‘l tiklash rejasi):** `scripts/studio/route-health.mjs#planDisconnectedRouteRecovery` uzilgan va qayta ulangan yo‘llarda `account_inactive` band postlar, eski `auth_expired` xatolar va reyestrdagi mavjud `published`/`scheduled` yozuvlarni dublikat yaratmasdan (`duplicateCreationBlocked: true`, `autoRepostAuthorized: false`) tasniflaydi (`route-health.test.mjs`).
- **4.2a (Zernio media/slot/post kvitansiya ajratilishi):** `scripts/studio/prepublish-guard.mjs` ga `classifyPublicationStage` va `summarizePublicationStages` qo‘shildi (`media-uploaded` vs `slot-reserved` vs `post-confirmed` vs `ambiguous-unreconciled`); `platformPostId` yo‘q `published` yozuvi `ambiguous-unreconciled` ga tushiriladi va yuklangan media hech qachon tasdiqlangan nashr yoki dublikat bloklovchisi sifatida sanalmaydi.
- **4.3a (Haqiqiy reyestrga qarshi yozuvsiz cutover/rollback mashqi):** `scripts/studio/scheduler-cutover.mjs#rehearseCutoverWithControl` haqiqiy `content/feedback/publications.json` va `publication-control` pauza/lock holati ustida `liveMigrationExecuted: false` bilan cutover -> fence -> rollback siklini o‘tkazib reyestr xeshi o‘zgarmaganini va `ambiguousRecreated: 0` ekanini tasdiqladi.
- **4.4a (To‘liq mahsulot metrikalari, kechikkan qaytarish tuzatishi va Support bog‘lash):** `scripts/studio/learning.mjs` dan noqonuniy `registrations ?? learners` fallbacki olib tashlandi; HSK AI (`d7`, `renewals`) va SHOP (`requests`, `orders`, `revenueMinor`, `costMinor`, `marginMinor`) qo‘shildi; `resolveLatestProductOutcome` kechikkan qaytarish reviziyasini bir marta qo‘llaydi, dublikat qayta yuborishni e’tiborsiz qoldiradi va bir xil reviziyadagi ziddiyatni `null` ga tushiradi; `experiments-loop.mjs` dagi `supportByLanguage` `observedCandidateEvents`/`platforms`/`proposal` maydonlariga tuzatildi va `general`-only hisobotlar ajratildi.
- **4.5a (Sinov to‘xtatish qoidalari va dinamik hisobot):** `evaluateBoundedExperiment` ga `qualityCheck` (`quality-regression` -> `retire-candidate`), `actualCostUsd > budgetCapUsd` (`budget-cap-exceeded` -> `hold`), `businessOutcomes` va `resultingProposalRevision` qo‘shildi; `buildThreeProjectSummary` dan qattiq yozilgan `24/24` satri olib tashlanib dinamik maydonga o‘tkazildi.

## 2027-01-01 (2026-12-31 18:30 UTC) · Egasi bilan 7 bosqichli qarorlar va bajarilgan ishlar

1. **3.2b (Server va Railway):** Egasi qaroriga ko‘ra Railway `kantent-private-runner` (`7ff2a341`) pulli start/deploysiz uyqudagi zaxirada qoldirildi va GitHub Actions bepul Linux (`studio-queue.yml` / `studio-factory.yml`) asosiy ijrochi deb belgilandi (`$0`). `main@64bac6ed` uchun `kantent-cloud` v25 bundle yig‘ildi (`2 866 315` bayt, SHA-256 `4235142bf7ea1095...`), lekin Cloudflare MCP `execute` transporti `Forbidden` va lokal `wrangler` autentifikatsiyadan o‘tmagani sabab v25 deploy egasi loginidan keyin qoladi.
2. **3.2a / 3.3 (GitHub Actions Linux tasvir CI):** `main@64bac6ed` ustida [Private runner image synthetic build (`53013068722`)](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/53013068722) 2m 58s da `success` bilan o‘tdi (`$0`, Mac’da Docker yoqilmadi).
3. **TG Expert (`gemini-direct` bepul → `openrouter` zaxira + `$0` Whisper-DTW):** `content/locales/tg/expert-voice-profile.json` kanonik `recordExpertVoiceChoice` → `authorizeExpertAudition` orqali `pending-owner-approval` ga o‘tkazildi (`profileId: tg-expert-07a783d537d662a1383dc2cc`, `voiceName: Puck`, `transport: gemini-direct`, `backupTransport: openrouter`, `sampleEpisodeId: expert-real-conversation`). `scripts/expert-voice.mjs`, `scripts/expert-audition.mjs`, `scripts/generate-voice-gemini.mjs`, `scripts/studio/cloud/local-voice.mjs` va `.github/workflows/studio-factory.yml` yangilanib, Mac’siz avtomatik GitHub Linux zavodida ham TG Professional avval Gemini Direct bepul limitini ishlatishi va faqat `429`/limit tugaganda OpenRouter zaxirasiga o‘tishi ta’minlandi. `maidan-bill-cafe-20270106` dars takliflari egasi ixtiyoriga ko‘ra o‘zgartirilmadi.
4. **SHOP (`chinese-character-copybook-grade-1` + `channel: "china"` tuzatishi):** `scripts/shop-factory/shop-qa-gates.mjs` va `scripts/studio/freshness.mjs` da jonli `channel: "china"` (`in_stock`, `available_qty: null`, `PUBLISHED`, `fresh: true`) takliflarini qabul qilish tuzatildi (`available_qty: 0` hanuz bloklanadi). `prd_GtMp_Lw8jzR9fEStbdDXUA` (rev 3, `5.00 TJS`, amal muddati `2027-01-28`) va uning tasdiqlangan `med_tozGar_2fO_cqj46Mepskg.webp` rasmi (SHA-256 `80d6751c...` mos) lokal `review/studio/catalog.json` ga ulandi (`bindShopSource` → `ok: true`); `chinese-character-copybook-grade-1` ssenariylari keyinga qoldirildi (`product-brief-required`).
5. **3.14 (Egasi namunaviy videosi asosida `seamless-faceless-skin` qoidasi):** Yuborilgan namuna videosi (`7774611154793394316.MP4`, 6 kadr ko‘rildi) asosida `content/visual-system.json#humanFacePrivacy` (`version: "2027-01-01"`, `visualTreatment: "seamless-faceless-skin"`, `maskShape: "ellipse"`), `content/WORKFLOW.md`, `scripts/studio/face-review-policy.mjs` (`faceless-skin-verified`) va `scripts/studio/face-privacy.mjs` (kvadrat mozaika o‘rniga oval ellips + `gblur=sigma=32:steps=3`, soch/soqol/burchak tiniq, ko‘z-burun-og‘iz yo‘q) yangilandi.
6. **4.5 (`expert-ru-ig-opening-v1`):** `content/experiments.json` ga birinchi 7 kunlik 1-o‘zgaruvchili RU Expert Instagram kirish A/B tajribasi (`status: "active"`, `startDate: "2027-01-01"`, `budgetCapUsd: 0`, avtomatik nashrsiz) ro‘yxatga olindi; `scripts/experiments.mjs` va `scripts/check-consistency.mjs` ga `creative-formats.json#expertPolicy` maqsad qo‘llab-quvvatlovi ulandi.
7. **4.1 (Brauzer tekshiruvi, `0` buyurtma):** `https://hskai.app/`, `/download`, `/iphone-pwa?login=1` (Telegram/Google kirishi, `401` sessiya tekshiruvi, `/iphone-pwa/onboarding/li` va Back) hamda `https://shop.hskai.app/p/chinese-character-copybook-grade-1` → `/orders/catalog/checkout` → `/auth` (`Google`/`Telegram`, `c11_terms`/`c11_privacy`, `Бозгашт`, `0` buyurtma) brauzerda xatosiz tekshirildi. *(Kuzatuv: `/download` 3-qadam matnida `Google, Apple или Telegram` yozilgan, lekin veb `/iphone-pwa?login=1` ekranida faqat `Telegram` va `Google` tugmalari ko‘rinadi.)*

## Professional RU haftaligi

2027-01-01. `bfa0d1d6` asosida. 4–31-yanvar uchun 26 qism, ikki epilog va 28 amaliy ssenariy. `scripts/studio/weekly-program.test.mjs` to‘rt hafta, sana chegaralari, takroriy ish, alohida xato va bo‘sh joyni tekshiradi. Yakshanba 14:02 Shanxay vaqtida GitHub bitta ijrochida kelgusi haftani tayyorlaydi. `professional-coverage` har bir platforma va vaqtni alohida hisoblaydi. 4–10-yanvar uchun 28 joydan 0 tasida tasdiqlangan Zernio qaydi bor. 14 ta server buyurtmasi o‘qib tekshirildi, master hali tayyor emas. Pulli ovoz, oldindan render va jonli nashr ishga tushirilmadi.

## 2027-01-01 · Server, MCP, export va analitika tekshiruvi

- Main asos `b7cde805`. Haqiqiy MCP `studio.prepare_access` endi `canPrepare: true` qaytardi. `studio.check` 27 kadrni qabul qildi. `studio.renders` yangi serial uchun `waiting`, `studio.tasks` QA uchun bo‘sh navbat qaytardi. Ruxsat ochildi, yangi pulli ishlab chiqarish yoki nashr ochilmadi.
- GitHub `studio-feedback.yml` qo‘lda ishga tushirildi, keyingi tabiiy sikl bilan main’ga ikkita append commit kirdi (`21edf419`, `b7cde805`). Eng yangi hisobot 2027-01-01T11:44:50.753Z. Analitikadan 213 o‘lchov, 30 ssenariy, 11 kanal va 22 keyingi qaror chiqdi. 19 qaror teng ssenariy yetishmagani uchun, 3 qaror aralash natija sababli asosiy variantni saqlaydi. Yangi haqiqiy g‘olib hali e’lon qilinmaydi.
- `program-export.test.mjs` aynan saqlangan masterdan ikkita eksportni tiklash, o‘zgargan matn/subtitr/xeshni rad etish, alohida QA va mavjud secondary nashr batchiga o‘tishni tekshiradi. Sinov ma’lumoti sun’iy, yangi production videosi o‘rnini bosmaydi.
- 2027-01-01T14:22:55Z da 30 ta havolaning HEAD va GET so‘rovlari to‘liq o‘tdi. Bu platforma/til yorlig‘i, haqiqiy xarid emas.
- Gemini qo‘shgan lokal avtomatik yuz dasturi alohida tekshirildi. Bitta sinov suratida yuz a’zolari yo‘qoldi. Ikki odamli 18 kadrli videoda bir yon yuz ochiq qoldi, barcha kadrlarda residual aniqlandi, natija `manual-review-required`. Buni to‘liq ishlaydigan server yechimi deb belgilash mumkin emas. Egasi keyin yangi generatsiyada yuz a’zolarini boshidan chizmaslikni tanladi. Avtomatik detektorning lokal ishlari ushbu o‘zgarishga ko‘chirilmaydi.

## Birinchi serialning server sinovi

`e18cbfc2` uchun [GitHub Linux sinovi](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/53151870363) yangi ovozni bitta bepul so‘rov bilan R2 ga saqladi. 54.1 soniyalik ovozda Whisper `Сучжоу` ni `Суджоу`, `Сяоюй` ni `Сяо Юй` deb o‘qidi. Qolgan matn mos keldi. Birinchi urinish `transcript mismatch` bilan to‘xtadi, ovoz saqlangan. `spoken-token-match.mjs` ruscha butun shahar nomining aynan shu variantini qabul qiladi. Ismning ikki tokenini birlashtirish avvaldan bor edi. Mahalliy tekshiruv 171 so‘zning aynan o‘lchangan vaqtlarini oldi. Boshqa shahar, tushib qolgan so‘z va boshqa tilni qabul qilmaslik sinovlari o‘tdi. Yangi ovoz so‘ralmaydi.

### Saqlangan ovozdan haqiqiy davom ettirish

[53153010625](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/53153010625), sinov kodi `da7d961f`. RU birinchi serial ovozi qayta yaratilmasdan Whisper, 27 sahna, render va R2 receiptgacha o‘tdi. Natija 1080×1920 H.264/AAC, 1625 kadr, taxminan 54.2 soniya. Render receipt `b814e0eaa81cf3f3f3d530b8c677b41f639d0ae7741e7075c4daaca349a63dba`, render 416 soniya, GitHub producer 8m26s. Bepul yo‘lni tekshirish o‘tdi. Tasdiqlangan to‘lov bo‘lmadi.

Master alohida yangi worktree’da haqiqiy `program-export` bilan tiklandi. Instagram va TikTok uchun mavjud `requirePlatformPackage` ikki marta o‘tdi, ikkala video xeshi R2 bilan bir xil. SRT 171 o‘lchangan so‘zdan yig‘ildi. Shu bilan eksport ko‘prigi haqiqiy materialda sinaldi.

Vizuallik hali yakuniy tasdiqlanmadi. Kutubxona va do‘kon xotirasi bir xil stol muhiti bilan tasvirlangan. Kino darajasidagi serial uchun bu joylar alohida sahnalashtirilishi kerak. Muqova hozir birinchi kadrdan olingan texnik namuna. Haqiqiy video yoki Zernio nashri tasdiqlangani da’vo qilinmaydi. 2.4 va 3.4d ochiq qoladi.

Keyin main’ga qo‘shilgan `ef54f685` tashqi materiallar uchun avtomatik yuz modulini yangiladi. Avvalgi ikki odamli 18 kadrli namuna qayta tekshirildi. Bu safar detector qoldiq yuz topmadi, vizual tekshiruvda ikkala yuzning ichki a’zolari yashirilgan. Bu qisqa statik kadrli namuna, uzun harakatli video isboti emas. Yangi generatsiya uchun asosiy usul native-faceless bo‘lib qoladi.

## To‘liq birinchi qism asosiy yo‘ldan qayta tayyorlandi

2027-01-01. Egasi alohida 8.8 soniyalik 3D tajribani ham rad qilib, birinchi qismni odatdagi asosiy ishlab chiqarishdan to‘liq tayyorlashni so‘radi. [PR #177](https://github.com/akbarholturaev11-lang/Kantent/pull/177) `StoryReview` ichiga sahna bo‘yicha joy/aktyorlar, qo‘l bilan buyumning umumiy yo‘li, yozilgan qutilarning saqlanishi, o‘tirib orqa o‘girish va haqiqiy so‘zlovchi uchun og‘iz harakatini qo‘shdi. Alohida kompozitsiya/dependency muhiti yoki TTS yaratilmadi. Asl 27 matn bo‘lagi o‘zgarmadi; 29 vizual voqea saqlangan 171 so‘z vaqtiga bog‘landi. 123 tegishli test, lint/typecheck, consistency va 3 ta strict OpenSpec tekshiruvi o‘tdi. Exact PR head `5ffc60ef` CI `53191439904` da o‘tdi, main `01bebb75` ga qo‘shildi.

[Haqiqiy asosiy Linux ishlab chiqarish](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/53191960735) main `01bebb75` dan tugadi. Master SHA-256 `f6c0e562f7e17c0cc3f50463a15372701975f628e7de28a1fb747e5035160ba8`, packet `d35906545b83a2ac8b7bdf80510d0e059ec76e1ca02f47b086abd475110aed5d`. 1080×1920 H.264/AAC, 1625 kadr, container 54.208 soniya, 19,644,061 bayt. 29 qism yangidan render qilingan, keshdan olingan qism 0, producer receipt 260 soniya. Log `Reused saved voice` va o‘zgarmagan mux audio tekshiruvini qaytardi. Yangi TTS, yangi Whisper yoki pulli provider chaqirilmadi. Ulangan MCP shu aniq buyurtma/master uchun `technical-review`, `publication:false` qaytardi.

Mavjud `exportProgram` bilan odatdagi `review/expert-serial-001/` paketiga tiklandi. Ikkala `requirePlatformPackage` — Instagram va TikTok — o‘tdi, ikkala video R2 masteri bilan bir xil. Eski rad etilgan eksport o‘chirilmay `review/expert-serial-001-rejected-svg-20270101/` da saqlandi. Haqiqiy MP4 dan 29 ta settled kadr va to‘rtta kattaroq cue kadr ko‘rildi. Bu egasining kino sifati qabuli yoki eshitib tekshirilgan ovoz tasdig‘i emas. Yangi haftalik batch va nashr hamon yopiq; umumiy 2.4 va 3.4d yopilmaydi.

## Egasi vizual namunani rad etdi

2027-01-01. Egasi `expert-serial-001` server namunasini rad etdi. Bu yakuniy kino/multfilm formati sifatida qabul qilinmadi. `professional-program.json#visualReview` rad holatini saqlaydi. Haftalik tanlov 14 bandni `visual-format-rejected` deb ko‘rsatib, private IO, ovoz yoki render ochmaydi. MCP rejasi ham holdni qaytaradi, yangi boshlashga yo‘l qo‘ymaydi. Oldingi Expert hisoblari va qaydlar o‘zgarmaydi. Bu rad aynan yangi program variantlariga tegishli. Qayta ko‘rik uchun tuzatilgan qisqa sahna kerak.

### Cheklangan mahalliy 3D texnik sinov

2027-01-01 UTC. Mavjud Remotion/ThreeCanvas bilan alohida `review/quality-pilot/preview.mp4` chiqarildi. 8.8 soniya, 720×1280, H.264/AAC, 264 kadr, SHA-256 `bcb5ac660f1af8fde149bfe49355545ebc7e116924385d70c355e9241881f5dd`. Ovoz va subtitrlar avvalgi saqlangan materialning birinchi jumlalaridan, yangi TTS yoki pulli provider chaqirilmagan. Quaternius CC0 rigged body va MIT rig helper litsenziyalari yonida saqlangan. Bu odamlari native yuzsiz bo‘lgan taklifiy uslub, amaldagi HSK AI hayvon personajlari o‘zgartirilmagan.

Qo‘l/daftar tutashuvining 3 cm guardi barcha render kadrlarda o‘tdi. Decode qilingan 2 fps harakat jadvali va 20/92/140/210/255-kadrlar ko‘rildi. Bu barcha barmoqlar kolliziyasi, tabiiy aktyorlik, kiyim fizikasi yoki egasi tasdig‘i o‘rnini bosmaydi. Ovoz eshitib baholanmagan. Yagona sahna qo‘lda yozilgan texnik tajriba, ixtiyoriy ssenariyni o‘zi sahnalashtiradigan tizim emas. Yangi 3D yo‘l Linux/serverda sinalmagan va asosiy rendererga qo‘shilmagan. 2.4 va 3.4d ochiq. Rad etilgan dastur avtomatik tayyorlashga qaytarilmadi. `c2f05d1d` asosiy hold o‘zgarishining ikkita push CI workflow’i muvaffaqiyatli tugagan.


### 2027-01-02 — Mustaqil serialning o‘z qahramonlari

Egasi HSK ta’lim maskotlari mustaqil Professional serialga ko‘chirilganini va ekranda voqealar yetishmasligini rad etdi. `storytellingPolicy.characterDrama` ta’lim darsi/learning-series doirasida qoladi. `serial-characters.json`dagi original katta yoshli odamlar va boshidan yuz a’zolarisiz 2D rig aynan mavjud Stage/StoryReview yo‘liga qo‘shildi. Ssenariy kompilyatori hamda mahalliy va Worker draft/check bir xil doirani tanlaydi. Kiyimlar vizual manba xeshiga bog‘langan, saqlangan ovoz kaliti o‘zgarmaydi.

Birinchi qismning 27 og‘zaki bo‘lagi saqlanib, mavjud o‘lchangan so‘zlarda 32 voqea yozildi. Darsning umumiy planiga o‘xshab qolgan kamera o‘rniga odam reaksiyasi, qo‘l va buyumga alohida yirik plan beriladi. Qo‘lni tortib olish, sotuvchining kutishi, eslash, stulni pol ustida surish va qalamni uchidan emas tanasidan ushlash asosiy kodda bajariladi. Bu mustaqil sinov kompozitsiyasi emas. Egasi qabuli, tabiiy haftalik ishlab chiqarish va nashr tasdiqlangani da’vo qilinmaydi; 2.4 va 3.4d ochiq.


To‘liq asosiy server tekshiruvi: PR #180, main `2a3edf23e00e5c26fd7b63d2f98072a29f67f9e6`, aniq PR head CI `53252897521` va Workerd `53252897407` yashil. Factory `53253318229` asl 27 og‘zaki bo‘lak va 171 o‘lchangan so‘zni ishlatib, 32 qismli 1,625-kadr master tayyorladi. SHA-256 `beec8545f66ed6b147f01adc332b667d8915434613ad42ffab5c4559175788d5`, davomiylik 54.208 s, render receipt 357 s, qayta ishlatilgan vizual qismlar 0. `Reused saved voice` va muxdagi audio o‘zgarmagani jurnalda bor. Yangi TTS yoki STT yo‘q. Jonli MCP shu master uchun `technical-review`, `publication:false` qaytardi.

Worker v27 main’dan yangilandi; barcha 23 binding va sozlamalar nazorat xeshi o‘zgarmadi. Jonli `studio.draft` asl 171 so‘zda `professional-serial` va inson qahramonlarini qaytardi, ammo draft hali muallif ishini talab qiladi. Ushbu ChatGPT ulangan mijozining `studio.check` asbob metama’lumotlari eski: yangi `id`/`presentation` maydonlarini tushirib qoldiradi, aktyorlarni uchtaga qisqartiradi. Mijoz asboblar ro‘yxatini yangilashi kerak; bu vakolat yoki OAuth’ni kengaytirish talabi emas. Factory va haqiqiy Workerd transport sinovi yangi formatni qabul qiladi. Egasi ko‘rigi va keyingi tabiiy haftalik ishlab chiqarish hamon ochiq.


Birinchi insonli master mahalliy tiklandi: 16,419,681 bayt, H.264 1080×1920/30 fps, 1,625 video kadr; format/audio 54.208 s va video 54.166667 s. To‘liq decode va mavjud Instagram/TikTok paket tekshiruvlari o‘tdi. 32 ta haqiqiy MP4 kadrida inson qahramonlari va reaksiya/buyum planlari ko‘rildi. Oyoqning tinch holatida tizzalar ichkariga kesishgani aniqlanib, yakuniy deb qabul qilinmadi. Tinch turish proyeksiyasi tuzatilib, haqiqiy renderer kodining o‘zgarishi yangi vizual order/packetga olib kelishi uchun mustaqil serial manbasiga ko‘chma kod xeshi bog‘lanmoqda. Asl ovoz kaliti o‘zgarmaydi. Keyingi main server natijasi alohida qayd qilinadi; 2.4/3.4d ochiq.


PR #181 main `e31f6741` ga CI `53255136249` bilan qo‘shildi. Keyingi renderni boshlashdan oldin kesh zanjiridagi ikkinchi bosqich ham tekshirildi: faqat lookup kalitini o‘zgartirish yetmaydi, renderer xeshi haqiqiy serializable plan ichida bo‘lishi kerak. Reja xeshi executor kodiga va master o‘qilganda saqlangan story’ga tekshiriladi. Regressiya haqiqiy `selectJob` natijasi va `direct` rejasida eski paketni yangi manbaga o‘tkazishni rad etadi, alohida remote digestni va avvalgi `e0710e87…` ovoz kalitini tekshiradi. Shu tuzatish main’ga chiqquncha ikkinchi to‘liq render yuborilmadi.


### Yakuniy mustaqil serial masteri

2027-01-02. PR #182 asosiy `ad0bd425c068caeb5b696e04cb9b5f3998d090ec` ga qo‘shildi. PR CI `53256220912`, aniq main consistency `53256609813` va recovery proof `53256609844` yashil. Factory `53256643351` aynan main’dan to‘liq birinchi serialni yaratdi: order `16ea25f9f4a64ac6ce4741b4bbc0c369204fdf46f1c169318da0ac9ad570879b`, packet `3f6286b79438ba8184e4457641b92ca1a7ceac57a1a6939def7ceb0d4efbe363`, renderer revision `fabae106bbcd4375fe773279cc3e0ff22f115911800547d765cfdd45265adbc7`. Bu oldingi paketdan farqli; serverdagi birinchi real qismda oyoq tayanchi tuzalgani ham ko‘rildi.

Master SHA-256 `569ab454bba151b5147419d005cc02e7594467768558992e578f8cd0af680447`; 32 yangi qism, 1,625 kadr, 0 qayta ishlatilgan vizual qism, render receipt 314 s. `Reused saved voice` va `Remote decode and unchanged audio verified. Reused parts 0` jurnalda bor. Asl ovoz kaliti `e0710e87…`, 171 o‘lchangan so‘z va narratsiya `b22f614d…` o‘zgarmagan; yangi TTS/STT yo‘q. Jonli MCP aynan shu masterga `technical-review`, `publication:false` qaytardi.

Mavjud `exportProgram` orqali odatdagi `review/expert-serial-001/` tiklandi. Instagram va TikTok’ning standart `requirePlatformPackage` tekshiruvlari bir xil yangi master va `59e66ea2f906295b0b9be24925384c42e7ffd3330b7ecd197d9b33afe204a9ba` muqova xeshida o‘tdi. 16,416,734 baytli H.264 1080×1920/30 fps + AAC to‘liq decode qilindi; video 54.166667 s, format/audio 54.208 s. 55 cue kadr chiqarildi; 32 sahna jadvali va yirik turish/qalam/orqa o‘girib o‘tirish kadrlari ko‘rildi. Oldingi rad etilgan maskotli va birinchi insonli variantlar alohida arxivda saqlandi.

Bu mustaqil sinov kompozitsiyasi emas: haqiqiy Stage/StoryReview, asosiy GitHub Factory, xususiy R2 va mavjud eksport ishladi. Egasi ijodiy qabuli va ovozni eshitib baholash tasdiqlangani da’vo qilinmaydi. ChatGPT’dagi eski studio.check metama’lumotlari uchun asbob katalogi yangilanishi qolgan. Haftalik program hali rad holatida; yangi ijtimoiy media upload, jadval yoki post yo‘q. 2.4 va 3.4d ochiq qoladi.
