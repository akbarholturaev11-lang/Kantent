# Owner-authorized cancellation — 2026-12-08

- Episode: `shenme-vs-zenme-taxi-20261209`, RU, Instagram `@hskai.app`, account `6a411e989d9472faae10a430`.
- Zernio post ID: `6b17e99eba6804bac5191683`; originally scheduled 2026-12-09 21:00 Asia/Shanghai (13:00 UTC).
- Live pre-delete GET: exact post ID, Instagram account, status `scheduled`, target `pending`, no published timestamp or native post URL.
- Owner explicitly requested cancellation of this exact video and confirmation to the system so the RU voice can be revised.
- Connected Zernio cancellation result: `{"post_id":"6b17e99eba6804bac5191683","deleted":true,"previous_status":"scheduled"}`.
- Subsequent exact-ID GET returned `Post not found`. This confirms the cancellation, not publication or a new approval.
- Historical tracked receipt remains preserved in `content/feedback/publications.json` (old approved video SHA256 `3719eb84f1fe76621a749a1361a75581221efb7f2b1982e2c8956c2b0a3512be`). Current ledger status schema and `assertReviewMediaMutable` do not support cancellation; old local receipts, approvals and dispatch history may still block editing. Do not replay the old receipt, falsify published status, delete historical evidence, or bypass the guard. The media-owning agent must reconcile exact canceled ID and archive the old review/approval/dispatch history using a supported safe workflow (or implement and test such a workflow if absent) before regenerating RU voice; a new exact preview requires owner approval before scheduling. Other posts/languages unaffected.
