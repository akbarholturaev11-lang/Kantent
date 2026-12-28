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

1. Write the lesson source and the live-event track as before. The cover, the cue binding and the scene gate still use the track. From the week of 2027-01-11 the script and its story are checked first ([Scripts that learn](#scripts-that-learn-owner-2026-12-29)). Generate and verify the approved voice.
2. `npm run content:story -- draft <episode-id> <ru|tg|uz>` proposes scenes from the measured words and lists every open question. The render also writes this draft when it stops with `studio-story-required`.
3. Finish the story in `content/studio/<name>.<language>.json`: answer the questions, write each idea's cause, action and effect, choose this language's own cast, order and jokes. Mark the closing idea with `"cta": true`. A variant without a call to action ends before it.
4. `npm run content:story -- bind <episode-id> <language>`, then `check`, then `sheet`. Look at the sheet: the action fits the spoken word, no face, number or line is covered, props make sense.
5. Run the normal preparation. It draws the story for every platform variant. The mix, caption, cover, approval and publication rules are unchanged.

A missing or stale story stops that language and never returns to the previous look by itself. Expert and advertisement items use a story as soon as one exists and keep the live-event look until then. In an advertisement show the app only through a `phone` prop with a genuine `capture` in the video's language. A file with `"production": false` is a review sample. SHOP is outside this switch.

## Scripts that learn (owner 2026-12-29)

Scripts for this format are written for the stage and improve from results. `scenario-policy.json` owns the limits, the first date (`effectiveFromDate`, week of 2027-01-11) and the types. Everything here steers scripts that have no voice yet. Voices, calls to action, dates, approvals, booked and published work stay untouched, and only the owner makes a permanent rule.

```sh
npm run content:scenario -- collect --write            # daily totals of posts nobody read in time
npm run content:scenario -- freeze --write             # directions of the next week, once, after Sunday 08:00
npm run content:scenario -- brief  <date> <ru|tg|uz>   # read this before writing
npm run content:scenario -- sketch <episode-id> <ru|tg|uz>
npm run content:scenario -- check  <episode-id> <ru|tg|uz>
npm run content:scenario -- learn                      # what published videos show
npm run content:scenario -- due                        # posts to read today
```

**Writing order**, for each language on its own:

1. Read the brief. It holds the goal, the Discovery family, the beats, what helped and what did not in this language, one thing to try, the strongest and weakest openings so far, the places and openings used lately, and the words this stage can act.
2. Write the script so that every sentence is a visible action, a reaction or a spoken Chinese line. The first sentence has somebody in it, every scene has something to do, and the place is one the stage can draw.
3. `sketch` proposes the storyboard from the text alone. Finish it as `content/studio/<name>.<language>.json`.
4. `check` reads the text, compares it with the directions of the week and plays the story on an estimated voice. `content:make` runs the same check and stops with `studio-scenario-required` before a voice is generated.
5. After the approved voice is verified, run `content:story -- bind`, `check` and `sheet` as above. The exact limits apply to the real words.

**How it learns.** Each published post is read once, near its third day. Its result is the share of neighbouring posts on the same account that it beats, so account growth and platform size do not matter. The script is read again from the exact published words (`sourceHash` has to match) and, for a cartoon, from its story. Every choice in `scripts/studio/traits.mjs` is then compared inside one language and one content type. Platforms of one script are averaged first.

- A choice becomes advice only with at least three videos on each side, fifteen points of distance, at most a ten percent chance of luck after counting all questions asked at once, and only if no single video carries it. On 2026-12-29 shuffled results of the real Russian videos gave false advice in 5 percent of weeks. Without counting the questions it was 53 percent.
- Advice is followed by a check on later videos only. If three of them do not beat their neighbours, the advice is dropped for eight weeks. `followUp` in `learn` shows held and dropped advice.
- One lesson a week in each language tries the choice that teaches the most. Advice from another language is a trial here, never a fact.
- `scenario-weeks.json` keeps what writers were told and on which evidence. A written week is never changed.
- Daily totals in `content/feedback/timelines/` come from the provider, one row for a calendar day. They fill gaps for these leads only and are never a fixed `24h` or `7d` window.

Too little evidence is a normal answer. Then the brief says so and gives a trial. Do not change the reading age, the limits or `action-lexicon.json` because of a result. Extend the lexicon when a visible action is missed, in all three languages at once.
