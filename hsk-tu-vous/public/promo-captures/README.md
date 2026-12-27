# HSK AI — video UI screenshots

Owner rule (2026-12-10): store actual app UI screenshots for all four video formats by language in this existing capture root.

- `ru/` — Russian (`ru-RU`).
- `tg/` — Tajik (`tg-TJ`; app language key may be `tj`).
- `uz/` — Uzbek Latin (`uz-UZ`).
- `shared/` — language-independent non-brand common visual assets, if needed (not app UI evidence). Official HSK AI and assistant logos remain in the existing [branding folder](../branding/); do not duplicate them. See [shared assets](shared/README.md).

Use the matching language folder for new product screens, e.g. `screenImage: "promo-captures/uz/dictionary-search-YYYYMMDD.png"`. Name new files by feature, screen/state and capture date; keep the original bytes. Use genuine, current app captures only. Inspect visible language, actual feature, legibility, privacy, and crop in the context of each new video. Never translate or fabricate pixels, reuse foreign-language text, or claim a capture is present when it is missing. Any language-neutral crop must follow the existing documented evidence/validation rules in [PROMO_WORKFLOW.md](../../content/PROMO_WORKFLOW.md). Existing source paths remain untouched for historical videos; the copies below reference the same Git blobs. Platform profile/link/browser CTA assets belong in `public/cta/`, not this app UI library.

## Existing captures (2026-12-10)

| Language | Library file | Screen | Original path relative to capture root |
|---|---|---|---|
| RU | `ru/hsk-dictionary-20261126.png` | Lug‘at | `hsk-dictionary-20261126.png` |
| RU | `ru/hanzi-recognition-20261124-ru.png` | Iyeroglif tanlash | `hanzi-recognition-20261124-ru.png` |
| RU | `ru/hanzi-recognition-20261124-ru-answer.png` | Iyeroglif mashqi javobi | `hanzi-recognition-20261124-ru-answer.png` |
| RU | `ru/voice-home-20261112.jpg` | AI Voice bosh ekrani | `campus-voice-rehearsal-20261112/voice-home.jpg` |
| RU | `ru/voice-microphone-20261112.jpg` | AI Voice mikrofon | `campus-voice-rehearsal-20261112/voice-microphone.jpg` |
| TG | `tg/ai-voice-original.png` | AI Voice suhbat; Telegram tashqi sarlavhasi ruscha, crop bilan chiqarib tashlash kerak | `ai-voice-original.png` |

## Fresh local PWA captures (`origin/main` `bd52b837a`, 2026-12-21, 3x Retina `1170×2532`)

Captured directly from the local HSK AI PWA (`iphone-pwa-voice.html?topic=food` and `hsk-lugat.html`, authentic localized UI without external Telegram wrapper chrome) with owner permission (2026-12-21):

| Language | Library file | Screen | Notes |
|---|---|---|---|
| RU | `ru/voice-v8-food-20261221.png` | AI Voice V8 (`food` mavzusi, tayyor holat) | Haqiqiy V8 kafe fonli ekran, ruscha «Нажмите микрофон, чтобы начать» va «+ Спросить...» |
| TG | `tg/voice-v8-food-20261221.png` | AI Voice V8 (`food` mavzusi, tayyor holat) | Haqiqiy V8 kafe fonli ekran, tojikcha «Барои оғоз микрофонро пахш кунед» va «+ Пурсед...» |
| UZ | `uz/voice-v8-food-20261221.png` | AI Voice V8 (`food` mavzusi, tayyor holat) | Haqiqiy V8 kafe fonli ekran, o‘zbekcha «Mikrofonni bosing — suhbat boshlanadi» va «+ So'rang...» |
| RU | `ru/hsk-dictionary-20261221.png` | HSK 3.0 lug‘at bosh ekrani | Sof ruscha UI («Словарь иероглифов», 1605 so‘z, qidiruv satri) |
| TG | `tg/hsk-dictionary-20261221.png` | HSK 3.0 lug‘at bosh ekrani | Sof tojikcha UI («Луғати иероглифҳо», 1605 so‘z, qidiruv satri) |
| UZ | `uz/hsk-dictionary-20261221.png` | HSK 3.0 lug‘at bosh ekrani | Sof o‘zbekcha UI («Ierogliflar lug‘ati», 1605 so‘z, qidiruv satri) |
| RU | `ru/hsk-dictionary-search-20261221.png` | HSK 3.0 lug‘at — pinyin qidiruv natijasi (`xiexie` → `谢谢 xièxie`) | Sof ruscha ma’no: «благодарить, спасибо» |
| TG | `tg/hsk-dictionary-search-20261221.png` | HSK 3.0 lug‘at — pinyin qidiruv natijasi (`xiexie` → `谢谢 xièxie`) | Sof tojikcha ma’no: «ташаккур гуфтан, раҳмат» |
| UZ | `uz/hsk-dictionary-search-20261221.png` | HSK 3.0 lug‘at — pinyin qidiruv natijasi (`xiexie` → `谢谢 xièxie`) | Sof o‘zbekcha ma’no: «rahmat aytmoq, rahmat» |

RU voice captures are backed by the existing owner-provided evidence in [campus voice promo](../../content/promos/campus-voice-rehearsal-20261112.json); dictionary and recognition files are genuine existing source captures. Recheck dated screenshots against current UI before new usage. The Tajik legacy voice screenshot (`tg/ai-voice-original.png`) has Russian Telegram wrapper text and is superseded for new videos by `tg/voice-v8-food-20261221.png`. All three languages (`ru`, `tg`, `uz`) now have verified 2026-12-21 PWA captures for AI Voice V8 and HSK Dictionary (home + pinyin search result).

## Fresh live website captures (`https://hskai.app/`, 2026-12-27, 3x Retina `1170×2532`)

Captured directly from the live official HSK AI website (`hskai.app/ru/`, `/tj/`, `/uz/`, `/hsk/`, and `/download`, authentic localized UI without external browser chrome):

| Language | Library file | Screen | Notes |
|---|---|---|---|
| RU | `ru/hskai-home-20261227.png` | Official HSK AI home (`hskai.app/ru/`) | Russian hero «Учите китайский на своём языке» + HSK 1 app screen mockup |
| TG | `tg/hskai-home-20261227.png` | Official HSK AI home (`hskai.app/tj/`) | Tajik hero «Забони чиниро ба забони худ омӯзед» + HSK 1 app screen mockup |
| UZ | `uz/hskai-home-20261227.png` | Official HSK AI home (`hskai.app/uz/`) | Uzbek hero «Xitoy tilini o‘z tilingizda o‘rganing» + HSK 1 app screen mockup |
| RU | `ru/hskai-courses-20261227.png` | HSK 1–4 courses (`hskai.app/ru/hsk/`) | Russian HSK 2.0 (1–4) & HSK 3.0 (N1–N3) textbook roadmap |
| TG | `tg/hskai-courses-20261227.png` | HSK 1–4 courses (`hskai.app/tj/hsk/`) | Tajik HSK 2.0 (1–4) & HSK 3.0 (N1–N3) textbook roadmap |
| UZ | `uz/hskai-courses-20261227.png` | HSK 1–4 courses (`hskai.app/uz/hsk/`) | Uzbek HSK 2.0 (1–4) & HSK 3.0 (N1–N3) textbook roadmap |
| RU | `ru/hskai-download-android-20261227.png` | Official download page — Android (`hskai.app/download?lang=ru`) | Android 1.7.38 (69) APK download card |
| TG | `tg/hskai-download-android-20261227.png` | Official download page — Android (`hskai.app/tj/download/`) | Tajik Android 1.7.38 (69) APK download card |
| UZ | `uz/hskai-download-android-20261227.png` | Official download page — Android (`hskai.app/uz/download/`) | Uzbek Android 1.7.38 (69) APK download card |
| RU | `ru/hskai-download-ios-20261227.png` | Official download page — iOS (`hskai.app/download?lang=ru`) | Russian iPhone/iPad HSK AI PWA + Safari Add to Home Screen |
| TG | `tg/hskai-download-ios-20261227.png` | Official download page — iOS (`hskai.app/tj/download/`) | Tajik iPhone/iPad HSK AI PWA + Safari Add to Home Screen |
| UZ | `uz/hskai-download-ios-20261227.png` | Official download page — iOS (`hskai.app/uz/download/`) | Uzbek iPhone/iPad HSK AI PWA + Safari Add to Home Screen |
| RU | `ru/hskai-download-steps-20261227.png` | Official 3-step install (`hskai.app/download?lang=ru`) | Russian 01 Скачайте APK → 02 Установите → 03 Войдите через Google/Apple/Telegram |
| TG | `tg/hskai-download-steps-20261227.png` | Official 3-step install (`hskai.app/tj/download/`) | Tajik 01 APK-ро боргирӣ кунед → 02 Насб кунед → 03 Ворид шавед |
| UZ | `uz/hskai-download-steps-20261227.png` | Official 3-step install (`hskai.app/uz/download/`) | Uzbek 01 APK yuklang → 02 O‘rnating → 03 Google/Apple/Telegram bilan kiring |
| RU | `ru/hskai-download-all-20261227.png` | Official all-devices section (`y: 960..2532` crop) | Russian iOS PWA, macOS 1.4.2, Windows 1.4.2, Android 1.7.38 |
| TG | `tg/hskai-download-all-20261227.png` | Official all-devices section (`y: 960..2532` crop) | Tajik iOS PWA, macOS 1.4.2, Windows 1.4.2, Android 1.7.38 |
| UZ | `uz/hskai-download-all-20261227.png` | Official all-devices section (`y: 960..2532` crop) | Uzbek iOS PWA, macOS 1.4.2, Windows 1.4.2, Android 1.7.38 |

Add other needed app screens here as new features are shown; do not create placeholder images.
