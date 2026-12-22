# Ranking delivery 3: fix the review findings

## Purpose and success

Ranking delivery 3 (send the score from the result screen) is on the branch
`feat/ranking-send-score`, described by `.agent/execplans/ranking-send-score.md`.
The review found two visible defects and three design problems. After this work:

- the `Enviar pontuação` button always answers a new press, whatever the player
  did with the keyboard before;
- the form message never appears outside the result screen;
- production Kof holds only code the game runs;
- the name field is written only when a new result starts;
- a browser journey proves that the focus moves to `#game-action` by itself after
  a successful send.

Nothing else changes: texts, ids, layout, requests and the published game (ranking
off) stay as they are.

## Context and limits

Read `AGENTS.md`, `.agent/execplans/ranking-send-score.md` (what was delivered and
why) and `.agent/specifications/online-ranking-local-phase.md`, section "Behavior
on the result screen". For Kof, start at `~/projects/kof/training/README.md`;
`idioms/ui.md`, `idioms/classes.md` and `idioms/testing.md` apply.

Work on the current branch, `feat/ranking-send-score`. Keep
`.agent/execplans/ranking-send-score.md`; the pull request removes both plans
later. Do not touch the `git stash` entries, `ranking-worker/`,
`src/main/kof/sifuture/game/`, `RankingSetting.kf`, `ControlKeys.kf`,
`KeyRouting.kf` or the sensors.

The code involved, in `src/main/kof/sifuture/`:

- `RankingSendKeys.kf`: keeps a held Enter on the button from sending again.
  `GameControls.keyboardListeners` passes it every `keydown` and `keyup` through
  `RankingControls` and `RankingFormView`, with only the target id.
- `RankingModel.kf`: list and form state, without network. `updateResult` runs
  on every 30 ms step; `enterResult` starts a clean form.
- `RankingFormState.kf` and `RankingFormView.kf`: what the form shows, and its
  widgets.
- `RankingEntryRule.kf`: the name and score rule.

Facts measured in the review (2026-12-21) with a Playwright probe on the
`tests/stage.kf` fixture built with the ranking on:

- Focus `#ranking-send`, hold Enter until `Pontuação enviada.`, release. The
  focus is already on `#game-action`, so `RankingSendKeys.keyUp` never sees the
  release. On the next result, two clicks on `Enviar pontuação` made no POST and
  showed no message. Cause: `keyUp` acts only when the target is `ranking-send`.
- With the button focused, Tab leaves the same stuck state, because `keyDown`
  ignores which key was pressed: after a failed send, a second click made no POST.
- After a successful send, `Voltar ao menu` shows the menu with
  `Pontuação enviada.` still visible. After a failure, the failure text stays.
  Leaving while sending keeps `Enviando...` on the menu and during the next match.
  Cause: `updateResult` hides the form on leaving but keeps `message`, and
  `RankingFormState.rootVisible` shows the form while `message` is not empty.
- `RankingEntryRule.check`, `readEntry`, `validFields` and `storeScore` are called
  only by `RankingEntryJourney.kf`; the game calls only `checkName`.
  `RankingModel.update(screen, countComplete)` is called only by
  `RankingModelJourney.kf`.
- `RankingFormView.update` assigns `nameField.text` on every step, the current
  text included. The approved plan forbade that. Typing in the middle of the text
  kept the caret in Chromium, so this is not visible in the browser.
- The journey's send case focuses `#game-action` itself before pressing Enter.
  Without that, the focus was on `#game-action` in the probe.
- Of the 25 shared cases in `ranking-worker/validation-cases.json`, 16 have an
  object body with a string `name` and an integer `score`. The other 9 (name as a
  number, missing fields, score 1.5, `"10"` or `true`, array, null, invalid JSON)
  cannot happen in the game, which builds the body itself.
- The pre-commit and Stop hooks mutate every changed production Kof file whole,
  within 90 s. `ControlKeys.kf` alone has 74 candidates and did not fit.

## Decisions

1. **The held Enter rule stays in `RankingSendKeys`.** The approved plan put it in
   `ControlKeys` and `KeyRouting`, but any change to `ControlKeys.kf` exceeds the
   90 s mutation limit of a commit, and changing the limit is out of scope. The
   class receives the key and the target: a fresh Enter on `ranking-send` allows
   one click, and releasing Enter anywhere ends the hold. Other keys do nothing.
2. **Leaving the result ends the form's message.** `updateResult` clears
   `message` when the result stops being shown. A late answer already changes
   nothing while hidden, and `enterResult` already starts clean, so no screen can
   show a message from an earlier result.
3. **The game checks the score with its own rule.** `RankingEntryRule` keeps
   `checkName` and gains `checkScore(Int)`, true from 1 to 999999. The model shows
   the form only when `checkScore` accepts the final score, instead of
   `score > 0`. A score of 0 still shows only the list; a score above 999999,
   which the Worker would refuse, shows no form. Reading the JSON body moves to
   the test, which compares the 16 cases the game can produce.

## Milestones

Use `tdd-behavior-autonomous-quiet` for milestones 1 to 3 and 5. Record each red
with its expected and observed failure in Progress. A test that passes before the
production change is existing behavior, not a red. Commit at the end of each
milestone, so each commit's mutation fits 90 s; if one does not, split it, never
the limit.

### 1. A release anywhere ends the held Enter

Kof, in `KeyRoutingJourney.kf` (where the current `RankingSendKeys` tests live):

- Enter down on `ranking-send`, one click, Enter down again (repeat), one click,
  Enter up on `game-action`, one click: the results are allowed, refused, allowed.
- Tab down on `ranking-send`, Tab up elsewhere, one click: allowed.
- Space down on `ranking-send`: the next click is allowed (the browser clicks a
  button on Space release, without repeats).

Production: `RankingSendKeys.keyDown(key, target)` and `keyUp(key)`; pass
`e.key()` through `GameControls`, `RankingControls` and `RankingFormView` without
adding lines to `GameControls.kf`, which has 146 non-blank lines of a 150 limit.

Browser, in `test/journeys/browser-ranking.ts`, each with its own page and
counted POSTs:

- Hold Enter on the focused `#ranking-send` until `Pontuação enviada.`, release,
  return to the menu, finish another result, type `BIA`, click once: exactly one
  more POST and `Pontuação enviada.`. Red today: no POST.
- With the first POST answering 500: focus `#ranking-send`, press Tab, click
  `Enviar pontuação`, see the failure, click again: two POSTs. Red today: one.

### 2. The message lives only on the result

Kof, in `RankingModelJourney.kf`: after a successful send, leaving the result
leaves `message` empty; the same after a failure and while sending. The existing
test "a stale token or hidden result cannot fail the active send" asserts
`Enviando...` after hiding; change that assertion to the empty message and record
the change: the contract it protects (a stale failure changes nothing) stays.

Browser: after a successful send, `Voltar ao menu` leaves no visible
`#ranking-message`; with a POST that never answers, send, return to the menu and
start a new match (`Novo Jogo`): no visible `#ranking-message` on either screen.
Red today: the message is visible.

### 3. Production holds only what the game runs

- `RankingEntryRule`: keep `checkName`, add `checkScore(Int)`, remove `check`,
  `readEntry`, `validFields`, `storeScore` and the unused `score` of
  `RankingEntryCheck`.
- `RankingModel`: show the form when `checkScore` accepts the score (decision 3);
  remove `update(screen, countComplete)`. Move its callers in
  `RankingModelJourney.kf` to `updateResult(screen, countComplete, 0)` and record
  the change: same behavior, same assertions.
- `RankingEntryJourney.kf`: a helper decodes each body into `Map<String, Object>`,
  keeps the cases with a string `name` and an integer `score` (1.5 is not an
  integer), and compares `checkName` plus `checkScore` with `accepted` and
  `storedName`. The test asserts exactly 16 compared cases. `lint` forbids `if`
  and loops inside a `test` block. Keep the surrogate and control character test,
  calling `checkName`.
- `RankingModelJourney.kf`: the form appears for 1 and 999999 and not for 0 or
  1000000.

Accept when removing either score limit, either name limit or the control
character check makes a test fail on JVM and JS.

### 4. The name field is written once per result

`RankingFormState` answers whether a new result session started, instead of
returning the text to write. `RankingFormView.update` writes `nameField.text` only
then. Update `RankingFormStateJourney.kf`: the first call for a session answers
yes, the next calls for it answer no, a new session answers yes. The existing
browser checks (clean field on the next result, `ABCDEFGH` kept after four steps,
keys typed in the field) must still pass; the rewrite itself is not observable in
Chromium, so the code is the evidence.

### 5. The journey proves the automatic focus

In the send case of `browser-ranking.ts`, remove the manual
`#game-action` focus. After `Pontuação enviada.`, assert that
`document.activeElement.id` is `game-action`, then press Enter and see `Novo Jogo`.
Remove `controls.action.focus()` from `RankingFormView` temporarily, see the
assertion fail, restore it and record both runs.

## Risks

- **A test that cannot fail.** Late answers and missing POSTs are easy to assert
  too early: wait for an observable effect or a short real delay, then assert.
  Every red above must be seen failing before its fix.
- **Pressure from the limits.** `GameControls.kf` has room for 4 lines; the 90 s
  mutation limit applies to each commit. Meet them with cohesive changes. If the
  only way out is changing a sensor or a limit, stop and report.

## Progress

- [x] Milestone 1: held Enter released anywhere
  - Kof red 1, expected compile failure: `KeyRoutingJourney.kf:117:25: error:
    Wrong number of arguments for 'keyDown': expected 1 but got 2 [SEM013]`.
  - Kof red 2, new signature with the old rule (any key on `ranking-send` holds,
    release unseen): `3 failed of 436 tests`, the three `RankingSendKeys` tests.
    Green: `0 failed of 436 tests` on JVM and JS.
  - Deviation: the plan's Tab and Space case (one key, one click) passed with the
    old rule, because the first click consumes the pending click. The test now
    asserts two allowed clicks, the second being the one the bug refused.
  - Changed test, same contract: "a held enter permits one ranking send click
    until release" now releases Enter without a target and asserts the click
    after release; "an unconsumed held enter release..." only gained the key.
  - Browser reds, old production files restored temporarily from `HEAD`:
    `browser-ranking.ts:262` released-away case `actual: 1, expected: 2` POSTs;
    the Tab case alone (copy without the first case) `actual: 1, expected: 2`.
    Green: `node test/journeys/browser-ranking.ts` exit 0.
- [x] Milestone 2: message only on the result
  - Kof red: `2 failed of 437 tests`, the new "leaving the result clears the
    message..." test and the changed assertion of "a stale token or hidden
    result cannot fail the active send". That test now expects `""` instead of
    `Enviando...` after hiding, and still `sending`: a stale failure changes
    nothing, which is the contract it protects.
  - Browser reds before the fix, `#ranking-message:visible` count `1 !== 0`:
    `browser-ranking.ts:107` on the menu after a successful send; the
    never-answered POST case alone (copy without the first case) on the menu.
    The same case then starts a match (`Novo Jogo` gone) and asserts no visible
    message there too.
  - Green: `0 failed of 437 tests` on JVM and JS; browser journey exit 0.
- [x] Milestone 3: production holds only what the game runs
  - Kof red: `1 failed of 438 tests`, "the result form is shown only for a final
    score from 1 to 999999" (1000000 showed the form with `score > 0`). Green
    with `RankingEntryRule.checkScore` used by `enterResult`.
  - `RankingEntryJourney.kf` now compares `checkName` plus `checkScore` with the
    shared cases the game can send; it passed at once, as existing behavior, and
    asserts exactly 16 compared cases. Kof facts behind the helper, probed with
    `kof run` on JVM and JS: `instanceof Int/Double/Bool` is refused (`SEM106`),
    and a decoded number's `toString()` is `10`, `1.5` or `true` on both
    targets, so the helper keeps a non-`String` score whose text is only
    digits. `assert` messages must be literals (`PARSE087`). Gap: the training
    corpus has no `idioms/testing.md` and says nothing about decoded value types.
  - Removed `check`, `readEntry`, `validFields`, `storeScore`,
    `RankingEntryCheck.score` and `RankingModel.update`; 19 calls in
    `RankingModelJourney.kf` moved to `updateResult(screen, countComplete, 0)`,
    same behavior and assertions. `0 failed of 438 tests` on JVM and JS.
  - Acceptance, five manual mutants of `RankingEntryRule.kf` run on JVM and JS:
    without the score minimum 3 tests fail, without the maximum 2, without the
    name minimum 2, without the name maximum 1 (the shared cases test), without
    the control character check 2; the same counts on both targets.
  - The first commit attempt mutated `RankingEntryRule.kf` and `RankingModel.kf`
    together, 57 candidates, and stopped at `scope-too-large: mutation did not
    finish within 90 s`. Split in two commits: the entry rule with its journey
    (26 candidates, all killed), then the model with its journey.
- [x] Milestone 4: name field written once per result
  - `RankingFormState.nameText` became `newSession(session): Bool`;
    `RankingFormView.update` assigns `nameField.text = model.name` only when it
    answers true. Changed test, same contract: "a new ranking session resets the
    name once..." became "a ranking session is new only on its first update"
    (first call yes, repeat no, next session yes).
  - Red, method present without logic: `1 failed of 438 tests`, that test.
    Green: `0 failed of 438 tests` on JVM and JS; browser journey exit 0 with the
    existing field checks (clean field on the next result, `ABCDEFGH` kept after
    four steps, keys typed in the field). The rewrite itself is not observable
    in Chromium; the code is the evidence.
- [x] Milestone 5: automatic focus proven
  - The send case no longer focuses `#game-action`; after `Pontuação enviada.`
    it asserts `document.activeElement.id` is `game-action`, then presses Enter
    and sees `Novo Jogo`.
  - With `controls.action.focus()` removed from `RankingFormView`:
    `browser-ranking.ts:94` `'' !== 'game-action'`, exit 1. Restored: exit 0.
- [x] Final validation
  1. `npm run check:task`: exit 0, `CHECK:TASK: PASS`; every step PASS,
     `worker:mutation` SKIP (no Worker file changed against main); mutation
     against main `candidates=75 killed=75 survived=0`, only limitation the
     untraversed `SpawnStmt` in `RankingFormView.kf`; all eight browser
     journeys PASS.
  2. `PATH="$PWD/.agent/tmp/bin:$PATH" bash tests/ci-contract.sh`: exit 0,
     including `PASS Pages build keeps the ranking off`.
  3. `git diff --stat main -- ranking-worker src/main/kof/sifuture/game
     src/main/kof/sifuture/RankingSetting.kf src/main/kof/sifuture/ControlKeys.kf
     src/main/kof/sifuture/KeyRouting.kf`: empty.
  4. `RESET_RANKING_EVIDENCE=1 node .agent/tmp/ranking-send/real-worker-check.ts`:
     exit 0, `Browser: Chromium 159.0.8154.6`, `First send: 1. ANA 3300`,
     `After restart: 1. ANA 3300`, `Stopped Worker: failure shown and BIA kept`,
     `Restarted Worker: curl confirms one ANA 3300 and one BIA 3300`.
- Recheck against the specification section "Behavior on the result screen",
  separately from the tests passing:
  - The button answers a new press after any keyboard use. Rule: "After
    failure, the typed name remains and the player may retry" and "the same
    held-key protection". Evidence: `browser-ranking.ts` released-away case (a
    second result sends exactly one more POST, `1. BIA 3300`), Tab case (second
    click after the failure makes the second POST), and the existing held-Enter
    case (one POST per press) still pass.
  - No message outside the result. Rule: "A response that arrives after
    leaving a result MUST NOT change the screen or a later result." Evidence:
    no visible `#ranking-message` on the menu after a send, and on the menu and
    in the new match while a POST never answers; the stale send case still
    shows an empty message on the next result.
  - Score rule. Rule: "A score of zero shows the list without the field and
    button." Evidence: `formShownFor(0)` false, `formShownFor(1)` and
    `formShownFor(999999)` true. Gap: the specification says nothing about a
    score above 999999; hiding the form there follows decision 3 (the Worker
    would refuse it), not a written rule.
  - Name field written once per result. Rule: the typed name remains after a
    failure. Evidence: the retry cases keep `ANA` in the field, `ABCDEFGH` is
    kept after four steps, and the next result starts clean. The single write is
    proven by the code, not by Chromium.
  - Focus after a send. Rule: "Existing result confirmations MUST keep working
    outside the field" and returning to the menu works at any moment. Evidence:
    `document.activeElement.id` is `game-action` after `Pontuação enviada.`,
    Enter then shows `Novo Jogo`; removing the focus call fails it.
  - Nothing else changed: the texts table is untouched, the layout cases at 320
    and 1200 pass, and the ranking-off build makes no request and shows no
    ranking.

Commit this plan with its Progress filled in.

## Validation

During the work: `node scripts/kof-tests.mjs --target jvm` and `--target js`
(`0 failed`), and `node test/journeys/browser-ranking.ts` (exit 0).

Before the last commit, all must pass:

1. `npm run check:task`: exit 0, every step PASS or an expected SKIP
   (`worker:mutation` skips because nothing under `ranking-worker/` changed). The
   only accepted mutation limitation is the untraversed `SpawnStmt`; no mutant
   survives.
2. `bash tests/ci-contract.sh`: exit 0, including
   `PASS Pages build keeps the ranking off`. If `rg` or `yq` is missing, use
   `PATH="$PWD/.agent/tmp/bin:$PATH"`.
3. `git diff --stat main -- ranking-worker src/main/kof/sifuture/game
   src/main/kof/sifuture/RankingSetting.kf src/main/kof/sifuture/ControlKeys.kf
   src/main/kof/sifuture/KeyRouting.kf`: empty.
4. With the real Worker: read `.agent/tmp/ranking-send/real-worker-check.ts`,
   then run it with `RESET_RANKING_EVIDENCE=1`; it uses its own database under
   `.agent/tmp/ranking-send/real-d1`. Expect ANA sent, kept after a restart, the
   failure with the name kept while the Worker is down, and one entry after the
   retry. Record the browser version and the output in Progress.

Before delivery, recheck each expected result above against the specification
section "Behavior on the result screen", separately from whether its test passes,
and record in Progress the evidence for each finding: command, observed result,
assertion. Record any finding left unverified as a gap.
