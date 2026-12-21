# Ranking delivery 3: send the score from the result screen

## Purpose and success

With the local ranking on, a player who finishes a match types a name, presses
`Enviar pontuação`, and sees the updated ten best. Today the result screen only
shows the list. This is delivery 3 of
`.agent/specifications/online-ranking-local-phase.md` (the specification); the
Worker that stores entries (delivery 1) and the list (delivery 2) are on `main`.

Success: with an empty database, a result of 3300 points and the name `ANA`, the
list shows `1. ANA 3300`, the entry survives a restart, and the published game
(ranking off) is unchanged.

## Context and limits

Read `AGENTS.md` and the specification first, above all "Behavior on the result
screen", "Request format", "Shared validation cases" and "Game boundaries". For
Kof, start at `~/projects/kof/training/README.md`; `idioms/ui.md`,
`idioms/concurrency.md`, `idioms/classes.md` and `language/strings.md` apply.

Out of scope: the `Ranking` menu option and screen (delivery 4), any change under
`ranking-worker/`, `RankingSetting`, the feature flag, the match rules in
`src/main/kof/sifuture/game/`, and the sensors.

Current code, in `src/main/kof/sifuture/`:

- `RankingModel.kf`: what the list shows, without network. `requestNumber`
  identifies the current load; older or hidden responses are ignored.
- `RankingView.kf`: the widgets, and the `http.get` inside `spawn`.
- `RankingControls.kf`: joins both and holds the only checks of
  `RankingSetting.ON`.
- `GameControls.kf`: builds the page and calls `ranking.update(game)` on every
  30 ms step.
- `ControlKeys.kf` and `KeyRouting.kf`: keyboard rules and held keys, by the id
  of the focused widget. `DirectionPad.kf` and `SpecialButton.kf` show how a
  widget receives `GameControls`.

Facts measured while planning (2026-12-21), with probes outside the repository:

- `GameControls.kf` has exactly 150 non-blank lines, the `long-file` limit in
  `SENSORS.md`. Any added line fails `lint`. Milestone 1 solves this.
- `http.post(url, body)` in the browser does **not** throw on a 400: it returns
  the body `{"error":"invalid entry"}`. It throws on 5xx, on a failed connection
  and after 10 s. A 4xx is caught only because its body does not decode as a list.
- Typing in an `Input` sends `keydown` to the root listener with the input's id
  as `target()`. Letters, `1`, Space, arrows and Enter kept the text intact.
- Holding Enter on a focused `Button` repeats its click. In the probe, a request
  that failed was sent again by the key repeat alone, with no new press.
- `widget.focus()` moves the focus in the browser.
- `String.length` counts UTF-16 units on JVM and JS: `"🚀🚀".length` is 4. The
  Worker counts code points, and a shared case accepts eight rockets. Skipping
  low surrogates (56320 to 57343) while counting `charAt(i) as Int` gave the
  right count on both targets.
- `json.encode` of a class with `name` and `score` escapes quotes and backslashes
  correctly on both targets.
- `File("ranking-worker/validation-cases.json").readText()` decodes into a list
  of a class on both targets, run through `scripts/kof-tests.mjs`. KofMut runs
  the tests in a copy holding only the `inputs` of `kof-mut.json`: without this
  file there, a test that reads it ends in `baseline_failed`; with it, 15 of 15
  mutants of `RankingModel.kf` were killed.
- KofMut does not traverse `spawn`. A report limited only by
  `Unsupported AST node: ...SpawnStmt` passes with a visible `limited:` text.

## Decisions

These fill gaps in the specification.

1. **The form starts clean on each result:** empty field, no message.
2. **A successful send invalidates a pending load.** The list returned by the
   POST is newer, so a GET that answers later, with success or failure, must not
   replace it.
3. **A held Enter sends once.** Only a new press may retry, because the
   specification forbids automatic retry.
4. **After a successful send the focus moves to `#game-action`.** The field and
   button disappear, and without this the keyboard player loses the focus and
   Enter stops returning to the menu. A key still held must not confirm; the
   existing held-key rules already cover that button.
5. **The game sends the trimmed name.** `trim()` in Kof keeps some Unicode
   spaces that JavaScript removes, such as U+2003. A name of only those is
   refused by the Worker and shows the sending failure. Accepted limit.
6. **A send whose answer is lost may already be stored**, so a retry can repeat
   it. Accepted limit: the request format has no identifier for an entry.

## Milestones

Use `tdd-behavior-autonomous-quiet` for milestones 2 to 4. Record each red with
its expected and observed failure in Progress. If a test passes before any
production change, record it as existing behavior, not as a red.

### 1. Give the menu options their own class

Behavior-preserving refactor. Move the option list, positions and the loop that
shows them out of `GameControls.kf` into a class that owns the menu options.
Keep ids, names, order, positions and focus behavior.

Validate: `node test/journeys/browser-controls.ts` and
`node test/journeys/browser.ts` exit 0, before and after the change. Accept when
`GameControls.kf` has room for milestone 4 under the limit.

### 2. The entry rule, checked against the shared cases

Add the game's rule for an entry: name of 1 to 8 characters after trimming, no
control characters (code points 0 to 31 and 127 to 159), score from 1 to 999999.
It must be usable without widgets or network.

- Add `ranking-worker/validation-cases.json` to `inputs` in `kof-mut.json`.
- A Kof test reads that file and compares the rule with `accepted` and
  `storedName`. It covers every case the game can represent: the body is an
  object, `name` is a string and `score` is an integer. Decode the body into
  `Map<String, Object>` to tell them apart, since decoding into a class accepts
  `"10"` as an `Int`. The other cases exist only on the Worker's side.
- The test must also assert the exact number of cases it compared, so that a
  filter that skips everything fails. `lint` forbids `if` and loops inside a
  `test` block; use a helper.

Accept when removing either limit of either field, or the control character
check, makes a test fail on JVM and JS.

### 3. What the form shows and when it sends

Decide the form's state without network or widgets, next to the list's state,
and test it on JVM and JS. Examples, all on a completed result:

| Situation | Expected |
| --- | --- |
| Score 0 | list only: no field, button or message |
| Score 3300, list loading or failed | form shown, sending allowed |
| Press with `"   "` or 9 characters | `Informe um nome de 1 a 8 caracteres.`, nothing to send |
| Press with `" ANA "` | `Enviando...`, one entry `ANA` 3300 to send |
| Press again while sending | nothing more to send |
| Answer with a list | `Pontuação enviada.`, form gone, the returned list shown |
| Answer that does not decode, or a failure | `Não foi possível enviar. Tente de novo.`, form kept, old list kept, new press sends |
| Load answers after a successful send | the list from the send stays |
| Load answers while sending | the list appears, still `Enviando...` |
| Leave while sending, then a new result | the new form is clean and can send; the old answer changes nothing |

### 4. The form on the screen

Add the field, button and message below the list, in their own class. Ids:
`ranking-name`, `ranking-send`, `ranking-message`. Use `Input` with the
placeholder `Seu nome`. Do not wrap them in `Form`: Enter in a `Form` submits,
and Enter in the field must send nothing. The 30 ms update must not rewrite the
field's text. Send with `http.post` inside `spawn`, as `RankingView.load` does.

Put the held Enter rule with the other held keys in `ControlKeys` and
`KeyRouting`, tested in `KeyRoutingJourney.kf`. With the ranking off, no form
element may exist in the page.

Extend `test/journeys/browser-ranking.ts`, with the Worker intercepted:

- Send: after `Result 3300` and `Concluir contagem`, typing `ANA` and clicking
  makes one POST with exactly `{"name":"ANA","score":3300}`; the returned list
  replaces the old one, the form disappears, `Pontuação enviada.` stays, and
  Enter returns to the menu.
- Name: empty, spaces and 9 characters make no POST. `ABCDEFGH` and `José` are
  sent. `<b>X</b` appears literally, with no `b` element.
- Failure: a 500, a 400 and an aborted request each show the failure and keep the
  name; pressing again succeeds.
- Repeat: two quick clicks make one POST. Holding Enter on the button through a
  failure makes one POST; releasing and pressing again makes the second.
- Late answers: a POST released after returning to the menu changes neither the
  menu nor the next result. A GET released after a successful send changes
  nothing.
- Keyboard: `1`, Space, Enter and arrows in the field leave the result on screen,
  edit only the text and make no POST. Enter on `#game-action` still returns.
- Zero: `Zero result` shows the list without field or button.
- Clean form: the next result has an empty field and no message.
- Layout: extend the existing checks at 320 and 1200 with ten `WWWWWWWW` entries,
  so that field, button and message do not overlap anything, stay inside the
  viewport and cause no horizontal scroll.
- Off: the build without `ranking` has no form element and makes no request.

### 5. Documentation and the real Worker

Update the Ranking Worker section of `docs/desenvolvimento.md` and
`docs/desenvolvimento.pt_BR.md`: the local game can now send a score, and the
shared cases are also read by the Kof tests.

Then check with the real Worker, without touching the maintainer's data in
`.agent/tmp/ranking-d1/`. Write a throwaway script under
`.agent/tmp/ranking-send/` that calls `startRankingLocal` from
`scripts/ranking-local.ts` with:

- `buildGame` calling `build` with the fixture `tests/stage.kf`, which has the
  `Result 3300` button;
- `workerCommand` and `workerArgs` running the two commands of the Worker's `dev`
  script with `--persist-to` pointing to a new directory in the same place.

Keep ports 8766 and 8787, which CORS requires. In a real browser: send `ANA` with
3300 and see `1. ANA 3300`; restart and see it again on the next result; stop the
Worker, send and see the failure with the name kept; start it, press again, and
confirm by `curl` that exactly one new entry exists. Record the browser version
and the results in Progress.

## Risks

- **Pressure from the size limits.** Meet `lint` with cohesive classes, never by
  giving a class a responsibility it does not own. If a sensor fails and the only
  way out is to change the sensor, stop and report.
- **A test that cannot fail.** A late answer or missing request is easy to assert
  too early. Release the delayed answer, wait for an observable effect or a short
  real delay, then assert. Break the rule once to see the check fail.

## Progress

- [x] Milestone 1: menu options in their own class. Before and after: `node test/journeys/browser-controls.ts && node test/journeys/browser.ts` passed. The first extraction attempt reordered surface bindings and the browser journey caught a keyboard overlay intercepting pause-menu clicks; moving `MenuOptions` construction after the overlay restored the original stacking order, and the repeat passed.
- [x] Milestone 2: entry rule and shared cases. Added the shared file to KofMut inputs and a Kof behavior test that decodes all 25 cases into `Map<String, Object>`. Red: both-target suite stopped at the expected `PKG006` for the missing `RankingEntryRule` API. Green: `node scripts/kof-tests.mjs --target jvm && node scripts/kof-tests.mjs --target js` passed (`0 failed of 416 tests` per target). The check trims names, counts Unicode code points across surrogate pairs, rejects controls, and accepts only whole scores in range.
- [x] Milestone 3: form state. The state journey now covers score gating, clean entry, validation, one trimmed submission, duplicate press suppression, successful list replacement, failure and retry, load completion during send, load invalidation after send, and stale sends after leaving. Red examples failed on the expected missing `updateResult`/form fields, `submit`/`takeSendRequest`, `submittedName`/`submittedScore`, and `sendLoaded` APIs. Failure/retry, load-during-send, late-load, leave-during-send and unusable-response assertions passed with the state transitions already implemented, so these are recorded as existing behavior rather than red. `node scripts/kof-tests.mjs --target jvm && node scripts/kof-tests.mjs --target js` passed (`0 failed of 427 tests` per target).
- [x] Milestone 4: form on the screen and browser journey. The browser journey verifies the exact POST body, invalid and accepted names, plain text, GET failure independence, 500/400/abort retry, click and held-Enter repeat protection, late GET/POST responses, field keyboard behavior, zero score, clean next result, viewport layout and ranking-off output. Red: the initial browser run reached the completed result and timed out waiting for the not-yet-built `#ranking-name`. Two later observable defects were fixed: the POST callback updated the form but not the ranking list, and a new result cleared the model but not the existing DOM input. `node test/journeys/browser-ranking.ts` passes after both fixes; Kof state/routing suites passed on JVM and JS (`0 failed of 428 tests` per target).
- [x] Milestone 5: documentation and the real Worker. Updated the English and Brazilian Portuguese development guides to describe score submission and the shared validation file used by the Kof tests. A throwaway `startRankingLocal` run used an isolated `.agent/tmp/ranking-send/real-d1` database and Chromium 159.0.8154.6: sent ANA for 3300; stopped and restarted the local session and saw ANA again; stopped only Wrangler, saw the failure with BIA retained, restarted Wrangler and retried; `curl` confirmed exactly one ANA 3300 and one BIA 3300.
- KofMut was split across small commits after the first full scope exceeded the Stop sensor's 90 s limit. The final full mutation run killed 85/85 candidates with no survivors or timeouts; its only limitation is the untraversed `SpawnStmt` in `RankingFormView.kf`. The final run skipped Worker mutation because no Worker file differs from `main`. Removing explicit false initializers from the submission state was verified by initial state assertions on JVM and JS. The send key state no longer stores a click release flag because its result was equivalent to an ordinary pointer click.
- [x] Final validation: `npm run check:task` passed all sensors and browser journeys; `PATH="$PWD/.agent/tmp/bin:$PATH" bash tests/ci-contract.sh` passed, including `PASS Pages build keeps the ranking off`; the required `git diff --stat main -- ranking-worker src/main/kof/sifuture/game src/main/kof/sifuture/RankingSetting.kf` was empty.

Result-screen acceptance evidence: item 1 combines the off build assertions in `test/journeys/browser-ranking.ts` (no ranking nodes or requests) with the passing existing `browser` journey; item 2 is the tooling test `build keeps the ranking off unless --ranking is passed` plus the CI-contract PASS above. Item 3 is the isolated real Worker run recorded above, including exact `{"name":"ANA","score":3300}`, the returned `1. ANA 3300`, and persistence after restart. Item 5 is the browser journey's empty, spaces-only, 9-character, 8-character, `José` and literal `<b>X</b` checks. Item 7 covers 400, 500 and abort failure followed by retry, and the real Worker stop/restart retry. Item 8 covers two quick clicks, held Enter through failure, late GET after POST, and POST after leaving. Item 9 types `1`, Space, Enter and both arrows in the field, then confirms with Enter on `#game-action`. Item 10 checks `Zero result` has no visible form. Item 14 checks ten `WWWWWWWW` rows and the form geometry at 320 and 1200 px.

Commit this plan with its Progress filled in. The pull request removes it later,
in a commit of its own, after the review.

## Validation

Once per checkout: `npm install` and `npm ci --prefix ranking-worker`. During the
work, use the narrowest command that covers the change:

- `node scripts/kof-tests.mjs --target jvm` and `--target js`: `0 failed`.
- `node test/journeys/browser-ranking.ts`: exit 0.

Before the commit, all of these must pass:

1. `npm run check:task`: exit 0, with every step PASS or an expected SKIP
   (`worker:mutation` skips when nothing under `ranking-worker/` changed). The
   only accepted mutation limitation is the untraversed `SpawnStmt`; no mutant
   survives.
2. `bash tests/ci-contract.sh`: exit 0, including
   `PASS Pages build keeps the ranking off`. It needs `rg` and `yq`; if they are
   missing from `PATH`, use `PATH="$PWD/.agent/tmp/bin:$PATH"`.
3. `git diff --stat main -- ranking-worker src/main/kof/sifuture/game
   src/main/kof/sifuture/RankingSetting.kf`: empty.

Before delivery, recheck each expectation above against the specification,
separately from whether its test passes, and record the evidence for its
acceptance items 1, 2, 3, 5, 7, 8, 9, 10 and 14 (result screen part). Items 4, 6,
11 and 12 belong to the Worker's existing tests, and 13 to delivery 4. Record any
criterion left unverified as a gap.
