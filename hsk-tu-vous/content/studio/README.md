# Cartoon stories

For each language, start from the same verified facts and teaching point, then stage an original opening, example, action and payoff for that audience. Keep the approved cast, props and place consistent inside one story. Approved and published history stays immutable.

## Stories as data

A story file `<name>.<ru|tg|uz>.json` with `"set": "stage"` is a complete animated scene. Nobody writes new animation code for it. The engine is `scripts/studio/performance.mjs` (actors, props, lens), the drawing is `src/studio/cartoon/`, the gate is `scripts/studio/storyboard.mjs`.

- `location` is one of the keys of `LOCATIONS`. `cast` holds one to three actors with movable artwork (panda, monkey, rabbit, crane). `marks` may move an actor to another side. `props` declares each object by `kind`.
- `ideas` explains every spoken idea by its `cause`, visible `action` and `effect`.
- A shot starts on a measured `cue` and names `angle` (`wide`, `pair`, `close:<actor>`, `prop:<object>`, `paper:<step>` on the desk), what each actor `does` (a verb from `VERBS`), where each prop goes (`panda`, `panda:both`, `table:left`, `front`, `none`) and an optional line: `say` with its `voice`, or a `think` bubble.
- Poses continue from the previous shot, a walk is driven by the covered distance, a held object stays in the paw, the mouth follows the loudness of the saved voice only while that actor speaks. Original foley comes from `scripts/build-stage-sfx.mjs` and is laid under the untouched narration.

Movement is continuous (owner 2026-12-29: smoother angles and state changes). The lens travels from aim to aim like a camera on a slider and an aim is held for at least 1.6 seconds, unless an object, a page or another speaker needs its own view. Gestures, props, lines and head marks flow into the next ones, eyes close briefly while an expression changes, and a different place or the page from above appears through a dissolve. The laws are `LENS`, `POSE` and `ease` in `performance.mjs`. Tests bound the speed and the change of speed across every cut, so do not add a hard cut or a one-frame switch.

The gate refuses an unknown verb, place or prop, an unexplained idea, Chinese without pinyin, a cut that changes nothing and a story made of object close-ups. Its answer is `author-required` with the exact shots. Add a verb, place or prop only when several stories need it, with a test.

```sh
npm run content:story -- draft <episode-id> <ru|tg|uz>
npm run content:story -- bind <episode-id> <ru|tg|uz>
npm run content:story -- check <episode-id> <ru|tg|uz>
npm run content:story -- sheet <episode-id> <ru|tg|uz>
```

`draft` reads the approved voice timing and `action-lexicon.json`, proposes shots under `review/studio/drafts/` and lists every phrase it cannot show. The author answers that list and saves the finished story here. `sheet` draws one picture of the whole story to look at. Each language keeps its own cast, props, order and jokes: do not copy another language file. A person still judges idiom and spoken rhythm.

## Production format (owner-approved 2026-12-29)

`content/visual-system.json#studioStage` owns the switch, the first date, the languages and the types that need a story. Only the owner changes them. Booked and published episodes keep their look.

Order of work for every lesson and serial part from that date, in each language on its own:

1. Write the lesson source and the live-event track as before. The cover, the cue binding and the scene gate still use the track. Generate and verify the approved voice.
2. `npm run content:story -- draft <episode-id> <ru|tg|uz>` proposes scenes from the measured words and lists every open question. The render also writes this draft when it stops with `studio-story-required`.
3. Finish the story in `content/studio/<name>.<language>.json`: answer the questions, write each idea's cause, action and effect, choose this language's own cast, order and jokes. Mark the closing idea with `"cta": true`. A variant without a call to action ends before it.
4. `npm run content:story -- bind <episode-id> <language>`, then `check`, then `sheet`. Look at the sheet: the action fits the spoken word, no face, number or line is covered, props make sense.
5. Run the normal preparation. It draws the story for every platform variant. The mix, caption, cover, approval and publication rules are unchanged.

A missing or stale story stops that language and never returns to the previous look by itself. Expert and advertisement items use a story as soon as one exists and keep the live-event look until then. In an advertisement show the app only through a `phone` prop with a genuine `capture` in the video's language. A file with `"production": false` is a review sample. SHOP is outside this switch.
