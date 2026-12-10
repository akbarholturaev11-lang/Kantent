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

RU voice captures are backed by the existing owner-provided evidence in [campus voice promo](../../content/promos/campus-voice-rehearsal-20261112.json); dictionary and recognition files are genuine existing source captures. Recheck dated screenshots against current UI before new usage. The Tajik voice screenshot has Russian Telegram wrapper text: exclude that wrapper in a new video, and inspect the crop. No Uzbek image has been verified yet. Add genuine dictionary search/results, lesson, AI Voice, recognition, and other needed app screens here; do not create placeholder images.
