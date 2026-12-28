# Story direction and independent writing

For each language, start from the same verified facts, teaching objective and campaign, then write an original opening, example, action, payoff and allowed close for that audience. Reuse the central CTA only where the route requires it. Write and verify the local spoken cues, shots and captions independently. Source hashes bind revisions for review. They never require a translated story or a shared runtime. Keep approved history immutable. A reviewer must still assess meaning and idiomatic speech.

| Direction | Brief and visual action | Voice and closing |
| --- | --- | --- |
| HSK AI | Use the calendar format, Hook Lab and source-checked beginner point. Stage a learner attempting a task, its consequence and the correction or practice. For ads use released product evidence. | Locale primary profile, local CTA Lab and format endings. |
| SHOP | Use the selected product, approved image, SKU, use case and demonstrable benefit under ../shop/formats-24.json. Use the locale and routes in ../shop/channel-pacing.json. | Follow the format voice mode. The RU pilot uses the primary profile. Hold voiced TG pending SHOP voice approval. No unsupported automated reply promise. |
| PROFESSIONAL FORMAT | Follow Expert policy and queue. Show a concrete problem, explain it with evidence, demonstrate an exercise and close with an actionable insight. | Separate locale Expert profile, no sales CTA. Preserve paused voices and separate reservations. |

Stage an observable action at each measured cue. Keep the approved cast, costume, props and location consistent inside the sequence. Change shot size to show the action, reaction or object detail. Inspect the frame before each cue, its onset and the settled action. Select or repair a shot without replacing the voice. Use the live-event safe area and localized captions. An alternative cut is a separate private preview with no inherited approvals.

## Private rehearsal

From `hsk-tu-vous/`, install the project dependencies and use the approved browser, FFmpeg and FFprobe. Restore the private episode reviews, word timings, matching audio under `public/generated/`, and the licensed product image, catalog snapshot and voice receipt from the authorized workspace. Keep those files outside Git. Missing or stale evidence stops the affected story. Consult the [workflow](../WORKFLOW.md), [editing spec](../EDITING_SPEC.md), [promo rules](../PROMO_WORKFLOW.md) and [studio handoff](../../../openspec/changes/complete-kantent-studio/README.md).

```sh
npm run content:studio -- learn
npm run content:studio -- plan speech.ru
npm run content:studio -- run
npm run content:studio -- verify
```

The default pilot set is `notebook.ru`, `cafe.ru`, `speech.ru`. The combined run writes a proposal, two camera stills for each shot, cached clips, a master, captions, contact sheets and a verification receipt. It reuses the recorded voice. For an alternate shot, run `npm run content:studio -- run speech.ru --camera=1:wide`. Running the same story without the override restores the original choice. Keep the latest job receipt with the corresponding revision. A stopped job can reuse verified clips. Never repeat an ambiguous provider request.

Inspect `review/studio/<story>/job.json` and the matching revision’s `verification.json`. Technical checks include decoded frames, caption copy and timing, audio correlation and peak, and distinct shot candidates. Compare the selected action against narration at each cue. Check idiom, pronunciation, continuity and CTA separately. Proposals under `review/studio/editorial/` may inform calendar preparation. These commands neither schedule nor publish, and no proposed script inherits audio or approval. New stories still require their own scenes and timing.

## Full-screen staging

The [creative map](../../../openspec/changes/complete-kantent-studio/creative-scope.md) connects the existing story types, locale drafts, camera choices and service handoff. The studio review path uses full-bleed backgrounds in `src/studio/Location.tsx`. Key actions and on-screen copy remain in the safe band. `Actor.tsx` poses the approved SVG paths. A measured RMS envelope from `voiceEnvelope` drives mouth opening only when the character is speaking. This is amplitude-based animation. It does not identify phonemes. Preview each expression and prop contact before approval.

The spring in [spring.ts](../../src/studio/liquid-glass/spring.ts) is extracted from the [Liquid Glass registry](https://liquidglass.onemorethink.dev/r/liquid-glass.json), path `src/components/liquid-glass/controls/glass/physics.ts`, with [MIT notice](../../src/studio/liquid-glass/LICENSE). The registry SHA-256 was `6fb94058b91ecd85fe7495afd4c0e1b5405c4912dc066a1eb5e2c355ef9de49b`. We evaluate its motion at the current frame for the speech bubble. The WebGL UI runtime and the two beta dependencies are outside the render package. No external animation clock or network dependency is required.

A changed [notebook opening](../shop/notebook-openings.json) belongs only to the matching product draft, locale and format. Check the entire draft for natural continuity before it can become an episode. Recheck current facts and route approvals. Never infer a new winner from a single observed post.
