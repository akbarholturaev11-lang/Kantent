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

RU voice captures are backed by the existing owner-provided evidence in [campus voice promo](../../content/promos/campus-voice-rehearsal-20261112.json); dictionary and recognition files are genuine existing source captures. Recheck dated screenshots against current UI before new usage. The Tajik legacy voice screenshot (`tg/ai-voice-original.png`) has Russian Telegram wrapper text and is superseded for new videos by `tg/voice-v8-food-20261221.png`. All three languages (`ru`, `tg`, `uz`) now have verified 2026-12-21 PWA captures for AI Voice V8 and HSK Dictionary (home + pinyin search result). Add other needed app screens here as new features are shown; do not create placeholder images.
