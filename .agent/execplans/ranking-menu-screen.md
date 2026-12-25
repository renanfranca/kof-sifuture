# Ranking delivery 4: the Ranking option in the menu

## Purpose and success

With the local ranking on, the main menu gets a third option, `Ranking`. It opens
a screen with the ten best scores and a `Voltar` button that returns to the menu
with `Ranking` still selected. Today the list appears only on the completed
result. This is delivery 4, the last one, of
`.agent/specifications/online-ranking-local-phase.md` (the specification);
deliveries 1 to 3 (Worker, list on the result, sending the score) are on `main`.

Success: with entries stored, Down twice and confirm on the menu shows them on the
ranking screen, without a name field; `Voltar` returns with `Ranking` selected; the
published game (ranking off) keeps exactly its two menu options.

## Context and limits

Read `AGENTS.md` and the specification first, above all "Ranking option in the
menu", "Feature flag", "Game boundaries" and acceptance items 1, 13 and 14. For
Kof, start at `~/projects/kof/training/README.md`; `idioms/ui.md`,
`idioms/classes.md`, `idioms/game.md`, `idioms/architecture.md` and
`language/classes.md` apply.

Out of scope: any change under `ranking-worker/`, `RankingSetting.kf`, the result
screen's form (`RankingFormView.kf`, `RankingFormState.kf`, `RankingSendKeys.kf`,
`RankingEntryRule.kf`), the pause menu, scoring and match rules, and the sensors.
Removing the specification is left to the pull request, after the review.

Current code, in `src/main/kof/sifuture/`:

- `game/Game.kf`: the screen rules. `Screen` (in `game/State.kf`) is
  `Credits, Menu, Controls, Ranking, Play, Pause, Result`. `rankingOffered`
  defaults to `false`; `Main.kf` sets it from `RankingSetting.ON` before the
  page is built. `game/MenuRules.kf` holds top-level functions that take the
  `Game`: `menuChoiceCount` (3 when the ranking is offered, otherwise 2),
  `moveMenuSelection`, which clamps `menuSelection` to that count, and
  `confirmMenu`, which starts a match, opens `Controls`, or opens `Ranking` only
  when it is offered. Confirming on `Controls` or `Ranking` returns through
  `enterMenu(menuSelection)`, keeping the selection without replaying credits.
- `MenuChoice.kf`: `menuChoices()` lists the five DOM options (two of the menu,
  three of the pause menu). `MenuOptions.kf` creates one `MenuOption` button
  for each, at fixed positions over the canvas (menu: `top` 120 and 139, height
  19).
- `Scenes.kf`: `menuScene` draws the labels `Novo Jogo` (y 120) and `Controles`
  (y 139) and the selector at `120 + menuSelection * 19`. The canvas is 176x220.
- `ControlKeys.kf`: key, focus and held-key state. `ScreenPresentation.kf`
  provides the top-level screen rules used by the page for action labels
  (`Voltar` on `Controls` and `Ranking`), guide and credits layouts, and pad
  locks.
- `GameControls.kf`: builds the page; `update()` picks the guide, credits or game
  layout, and on the `Controls` layout hides the pad and Especial.
- `RankingControls.kf`: holds every `RankingSetting.ON` check and updates the
  model and view. `RankingModel.kf` decides what the list shows: it appears on a
  completed result or the Ranking screen, loads once per appearance
  (`requestNumber`, `loadRequested`/`takeLoadRequest()`), and ignores late
  responses. The result form is available only on a completed result.
  `RankingView.kf` draws the heading `Ranking` and ten rows and
  loads with `http.get` inside `spawn`.

Facts measured while planning (2026-12-22):

- `game/Game.kf` has exactly 150 non-blank lines, the `long-file` limit of
  `lint` (`SENSORS.md`). `GameControls.kf` has 146; `ControlKeys.kf` 132;
  `RankingModel.kf` 128.
- At plan creation, both the pre-commit gate and the Stop hook gave mutation
  90 s. Merged change `71c0267` now gives the pre-commit gate 180 s (KofMut
  budget 175 s); the Stop hook remains at 90 s. Measured alone with the former
  budget
  (`kof-mut run --project . --files <json list> --config <kof-mut.json with
  budgetMs 85000>`, the JSON list and config given as file paths):
  `game/Game.kf` has 44 candidates, all killed, `complete` in 67 s;
  `ControlKeys.kf` has 74 candidates and ended `incomplete` at 87 s with 56
  killed, 4 `Timeout` and 14 `Pending`. A commit that changes `ControlKeys.kf`
  as it is today cannot pass the gate.
- Nothing under `game/` imports the `sifuture` package.

## Decisions

These fill gaps in the specification or answer the measurements above.

1. **The game rules learn only whether the ranking is offered.** The menu has
   two options unless `Game.rankingOffered` is true; `game/` never reads
   `RankingSetting`. The composition root, `Main.kf`, decides the offer from
   `RankingSetting.ON`; `RankingControls` checks the setting only for its own
   parts of the page. With the ranking off no `Ranking` option exists in the
   page, not even hidden.
2. **The ranking screen is a screen of its own** (`Screen.Ranking`), not a variant
   of `Controls`. Confirming on it, or `Voltar`, returns as `Controls` does.
3. **Screen layout:** the canvas shows the title art of the menu without options
   or selector; the pad and Especial are hidden; the action button says
   `Voltar`; the list (heading `Ranking` and ten rows) sits below it, in the same
   place as on the result. No name field, button or message.
4. **Make room before adding behavior.** Behavior-preserving refactors come
   first, each in its own commit:
   - move the menu transition rules out of `game/Game.kf` into `MenuRules`; keep
     the selected index on `Game` so existing callers remain compatible and
     do not enlarge `ControlKeys.kf` or `Scenes.kf` in the same mutation scope;
   - move the screen questions (`actionLabel`, `guideLayout`, `creditsLayout`,
     the pad locks) out of `ControlKeys.kf` into top-level functions in
     `ScreenPresentation.kf`. These functions express stateless screen rules
     using the `Game` passed by each caller. Do it in steps that each pass the
     gate: first add the functions and move the page and tests to them, then
     delete the moved methods from `ControlKeys.kf`. Before committing the step
     that changes `ControlKeys.kf`, time it with the `kof-mut` command above. If
     it still does not fit, stop and report; do not move unrelated code to
     escape the limit.

## Milestones

Use `tdd-behavior-autonomous-quiet` for milestones 3 to 5. Record each red with
its expected and observed failure in Progress. A test that passes before any
production change is existing behavior, not a red.

### 1. Menu rules in their own class

Behavior-preserving. Keep every field, method and call that tests and other
classes use on `Game` working, or update those callers in the same commit.
Validate: `node scripts/kof-tests.mjs --target jvm` and `--target js`
(`0 failed`), `node test/journeys/browser.ts` and
`node test/journeys/browser-controls.ts` exit 0, before and after. Accept when
`Game.kf` has room under 150 non-blank lines and the commit passes the gate.

### 2. Screen questions out of ControlKeys

Behavior-preserving, in the steps of decision 4. Same validation as milestone 1,
plus `node test/journeys/browser-stage.ts` (it checks the action labels). Record
the measured time of the `ControlKeys.kf` step in Progress.

### 3. The third option and the ranking screen in the rules

Kof tests on JVM and JS, through the public game API, with the third option
enabled and disabled:

| Situation | Expected |
| --- | --- |
| Menu, third option disabled, Down three times | selection stays on `Controles` (index 1), as today |
| Menu, enabled, entering it | `Novo Jogo` (index 0) selected |
| Enabled, Down twice, Down again | index 2, then still 2 |
| Enabled, index 2, Up three times | index 0 |
| Enabled, index 2, confirm | `Screen.Ranking`, movement cleared |
| `Screen.Ranking`, confirm | `Screen.Menu`, index 2, credits not replayed |
| Enabled, index 1, confirm | `Screen.Controls`, as today |
| `Screen.Ranking`, step | nothing changes (no match, no credits) |

### 4. What the list shows on the ranking screen

Extend `RankingModel` and test it on JVM and JS, without network:

| Situation | Expected |
| --- | --- |
| `Screen.Ranking` entered | list shown, `Carregando...`, one load requested; no form |
| Load answers with entries / empty / fails | entries / `Nenhuma pontuação ainda.` / `Não foi possível carregar o ranking.` |
| Still on the screen after 30 ms updates | no second load |
| Leave while loading, then the answer arrives | nothing changes; the list stays hidden |
| Open again after leaving | a new load; the old answer, arriving now, is ignored |
| Menu, Pause, Play, Credits, Controls | list hidden |
| Completed result | unchanged from delivery 3, form included |

### 5. The option and the screen in the page

- `MenuChoice`/`MenuOptions`: the `Ranking` option, id `game-ranking`, below
  `Controles` at `top` 158, same height, style and touch area, created only when
  the third option is enabled.
- `Scenes.kf`: the menu draws the `Ranking` label at y 158 when enabled and the
  selector reaches it; the ranking screen draws the title art only.
- The layout of decision 3, and `Voltar` as the action label on
  `Screen.Ranking`.
- `RankingControls`: enables the third option when the ranking is on; shows and
  loads the list on `Screen.Ranking` as on the result.

Extend `test/journeys/browser-ranking.ts`, with the Worker intercepted:

- Keyboard: from the menu, Down twice and Enter opens the screen; the list shows
  the intercepted entries; no `#ranking-name`, `#ranking-send` or
  `#ranking-message` is visible; the action says `Voltar`; a third Down on the
  menu changes nothing; Enter on `Voltar` returns to the menu with the selector
  and focus on `Ranking`.
- Held key: holding Enter through the opening does not return to the menu; only
  a new press does.
- Touch and click: tapping `#game-ranking` opens the screen directly; clicking
  it does too.
- One load per opening: one GET per opening, none while the screen stays open.
- Failure: a failed GET shows `Não foi possível carregar o ranking.` and `Voltar`
  still returns.
- Late answer: with the GET delayed, `Voltar`, then release it: the menu shows no
  ranking element; opening again shows the new answer, not the old one.
- Pad and Especial hidden on the screen; credits do not play again on return.
- Layout: at 320 and 1200 px with ten `WWWWWWWW` entries of 999999, no overlap,
  everything inside the viewport, no horizontal scroll.
- Off: the build without `--ranking` has no `#game-ranking`, Down stops at
  `Controles`, no request to `/ranking`. The other journeys pass unchanged.

### 6. Documentation and the real Worker

Update the Ranking Worker section of `docs/desenvolvimento.md` and
`docs/desenvolvimento.pt_BR.md`: the local game shows the ranking from the menu.

Then check with the real Worker, without touching the maintainer's data in
`.agent/tmp/ranking-d1/`. Adapt the throwaway script
`.agent/tmp/ranking-send/real-worker-check.ts` (calls `startRankingLocal` from
`scripts/ranking-local.ts` with its own database under `.agent/tmp/`) into
`.agent/tmp/ranking-menu/`. Keep ports 8766 and 8787, which CORS requires. In a
real browser: store an entry with `curl`, open `Ranking` from the menu and see it;
`Voltar` returns with `Ranking` selected; stop the Worker, open it and see the
failure text, `Voltar` still works. Record the browser version and the results in
Progress.

## Risks

- **Pressure from the size and time limits.** The pre-commit gate allows 180 s
  for mutation; the Stop hook still allows 90 s. Keep both in mind, as well as
  `lint`, and preserve cohesive responsibilities. If a sensor fails and the
  only way out is to change the sensor or move unrelated code, stop and report.
- **A test that cannot fail.** A late answer or a missing request is easy to
  assert too early. Release the delayed answer, wait for an observable effect or
  a short real delay, then assert. Break the rule once to see the check fail.
- **The off build.** Every new element must be absent, not hidden, when the
  ranking is off; the existing journeys must pass without edits.

## Progress

- [x] Milestone 1: menu transition rules in their own class. Initial JVM run exposed the missing explicit import (`SEM015`/`SEM011`); after adding it and moving confirmation, JVM/JS passed (`0 failed of 438`), and `browser.ts` and `browser-controls.ts` passed in Chrome. The first commit gate exceeded 90 seconds after selection references also changed in `ControlKeys.kf` and `Scenes.kf` (131 candidates, 56 killed, 72 pending), so the extraction was narrowed to preserve `Game.menuSelection`. A later gate exposed two surviving upper-bound mutants. The existing menu journey now releases and presses Down twice at the last option; changing the bound to `optionCount + 1` made JVM fail (`1 failed of 438`), then JVM and JS passed after restoring it. Removed `MenuRules.select` because its only caller supplies an already validated internal selection; `Game.enterMenu` now assigns that value directly. Focused mutation of `MenuRules.kf` completed with 3/3 killed. Full scope mutation with all 45 candidates completed with 45/45 killed in 105,013 ms, above the 90-second gate. A temporary mutation-only test runner was tried and removed because it did not reduce that duration. Changed multi-screen dispatch in `Game.kf` to Kof `switch` statements, which are the documented idiom for several branches; `Game.kf` has 148 non-blank lines. JVM and JS each pass all 438 tests. The latest Stop sensor run reports mutation PASS and all other code sensors PASS; milestone 1 is complete.
- [x] Milestone 2: screen questions out of `ControlKeys`. First moved the page
  and `ControlsLayoutJourney` to the top-level functions in
  `ScreenPresentation.kf`, then removed the five methods from `ControlKeys.kf`.
  The first commit's `npm run check:task` passed with 40/40 mutants and all
  browser journeys on Chrome 159.0.8154.6. On the second commit,
  `npm run check -- --since HEAD` passed, and KofMut killed all 67 `ControlKeys`
  candidates in 102,201 ms (0 survivors, timeouts or pending). JVM/JS each had
  438 passing tests; fixtures, lint, duplication and the other gate steps
  passed. The recalibrated 180 s pre-commit budget accommodated this step; it
  remains above the Stop hook's 90 s limit, so the code was committed directly
  through the pre-commit gate without leaving this source change pending.
- [x] Milestone 3: third option and ranking screen in the rules. Added
  `Game.menuOptionCount` with the two-option default and bounded navigation by
  that count. With three options, selection reaches index 2 and clamps at both
  ends; confirmation opens `Screen.Ranking`; confirmation there returns to the
  same menu index, and `step()` does not advance another screen. With the
  default count, repeated Down remains at `Controles`. TDD evidence: the
  navigation test first failed to compile (`SEM025`: `menuOptionCount` not
  found); the screen-opening test then failed to compile (`SEM025`: `Ranking`
  not found); the return journey failed its assertion while the Ranking case
  was a no-op. A design review found the third-option count was checked both by
  `MenuRules` and `Game`; routing index 2 directly to `Game.openRanking` left
  the single availability guard in `Game`. After implementation, both Kof
  targets passed all 444 tests. The return journey asserts a fresh menu
  entrance and unchanged credits; the ranking step journey asserts no screen,
  game-step or credits change.
- [x] Milestone 4: the list on the ranking screen. Renamed the model's update
  API to `updateScreen` and made `Screen.Ranking` share the existing single-load
  and response-token behavior, with the result form disabled on that screen.
  Extended the existing `RankingModelJourney` rather than creating a suite for
  the extracted production method. A direct completed-Result to Ranking journey
  first failed on JVM because the prior validation message remained visible;
  clearing the result-only form and message on every non-result screen fixed
  it. JVM and JS then pass all 452 tests. Coverage
  checks loading once across repeated screen updates, entry ordering, empty and
  failed loads, hiding outside the Ranking and completed Result screens, and
  rejecting late responses both after leaving and after reopening. An initial
  repeated-load assertion incorrectly expected `takeLoadRequest()` to return
  zero after consumption; Kof showed the current token is returned
  unconditionally, so the test now checks `loadRequested` after another screen
  update.
- [x] Milestone 5: option and screen in the page, browser journey. The first
  browser red waited for `#game-ranking` and timed out because the enabled menu
  still had only two DOM choices. Added the option only when
  `RankingSetting.ON` sets the game count to three; retained the existing pause
  option indexes. The menu canvas draws and selects the third line, while the
  Ranking canvas contains title art only. Its layout uses `Voltar`, hides the
  pad and Especial, and shows the shared list without the form. A keyboard
  return exposed a browser default click after focus moved: the action would
  confirm twice and reopen Ranking. Deferring focus to the selected menu item
  until the next screen update fixes that; a fresh Enter press returns to the
  selected Ranking option. Browser checks cover the held Enter, touch and click,
  one GET per opening, failure, late response after reopening, no credits replay,
  and ten long entries at 320 and 1200 px. The off build has no Ranking option,
  clamps Down at Controles, and makes no request. JVM and JS each pass all 457
  tests; `node test/journeys/browser-ranking.ts` exits 0. The first combined
  pre-commit mutation ran 180 s over 93 candidates before the limit: it had one
  surviving `<` to `<=` mutant in `ControlKeys.kf`, 4 timeouts and 11 pending.
  Split the behavior into separate commits. The keyboard routing slice then
  passed 23/23; adding a Kof journey that checks the Ranking choice at menu
  counts two and three killed the bound mutant, and the `ControlKeys` plus
  `MenuChoice` slice passed 75/75. The UI slice then had 11 surviving mutants
  in `MenuOptions.kf`; extracting the focus state allowed the combined gate to
  complete but left five survivors in `MenuFocusState.kf` and `MenuOptions.kf`.
  Added an initial-menu focus behavior to the Kof journey and removed the
  positional lookup and its unreachable-index guard. A subsequent run killed
  all seven `MenuFocusState` mutants, while three equality mutants remained in
  the generic menu-choice search. Since the deferred focus can only happen
  after Ranking, it now focuses the Ranking button directly. Both Kof targets
  pass all 457 tests, and the browser Ranking journey exits 0. The final commit
  gate passed with 32/32 mutants killed, no timeouts and no pending candidates.
- [x] Milestone 6: documentation and the real Worker. Both development guides
  now say the local game shows the top ten on the completed result or the menu's
  Ranking screen. Ran `.agent/tmp/ranking-menu/real-worker-check.ts` on real
  Chromium 159.0.8154.6 with the Worker on 8787 and the game on 8766, using only
  `.agent/tmp/ranking-menu/real-d1/`. `curl` stored ANA 3300; the game showed
  `1. ANA 3300`; `Voltar` returned with Ranking selected; a Worker restart kept
  the entry; after stopping the Worker, the Ranking screen showed the load
  failure and `Voltar` returned to the menu. After restarting, `curl` confirmed
  exactly one ANA 3300. Both ports were free before and after the run; the
  maintainer's `.agent/tmp/ranking-d1/` was not used. Repeated after the final
  code change with `RESET_RANKING_EVIDENCE=1 node
  .agent/tmp/ranking-menu/real-worker-check.ts`: Chromium 159.0.8154.6 again
  showed `1. ANA 3300`, retained it across a Worker restart, showed the load
  failure while the Worker was stopped, returned with Voltar, and confirmed one
  entry by curl after restart.
- [x] Final validation. `npm run check:task` passed every step, including 202/202
  mutants and all eight browser journeys; `worker:mutation` was the expected
  skip because `ranking-worker/` was unchanged. `bash tests/ci-contract.sh`
  first reported missing `yq`; the planned fallback
  `PATH="$PWD/.agent/tmp/bin:$PATH" bash tests/ci-contract.sh` passed, including
  `PASS Pages build keeps the ranking off`. The specified `git diff --stat main
  -- ranking-worker src/main/kof/sifuture/RankingSetting.kf
  src/main/kof/sifuture/RankingFormView.kf
  src/main/kof/sifuture/RankingFormState.kf
  src/main/kof/sifuture/RankingSendKeys.kf
  src/main/kof/sifuture/RankingEntryRule.kf` produced no output. The real Worker
  check above passed after the final code change. Acceptance items 1, 13 and 14
  were rechecked in `node test/journeys/browser-ranking.ts` during
  `check:task`: the off build has no Ranking option or GET and stops at
  Controles; the on build opens Ranking from the third menu position, displays
  entries without the result form, returns with Ranking focused, and handles
  touch, click, failure and delayed responses; ten long entries fit at 320 and
  1200 px without overlap or horizontal scrolling. No in-scope acceptance gap
  remains.

Acceptance recheck against the specification: `node test/journeys/browser-ranking.ts`
passes. Item 1: the default build has no `#game-ranking`; after three Down
presses and Enter it reaches Controls, and no GET occurs; the result fixture
also shows no ranking UI or GET. Item 13: the same journey checks Down twice
and Enter, stored entries without a form, Enter on Voltar, focus and selection
on Ranking, a third Down in the off build, tap, failed load, and return. Item
14: with ten `WWWWWWWW` entries of 999999, the journey checks that the ranking
list stays within the viewport and does not overlap the canvas or action at 320
and 1200 px; the result layout checks the list, form, and controls at those
widths. No acceptance item in this scope remains unverified.

- [x] Design fixes after review (`.agent/execplans/ranking-menu-design-fixes.md`).
  Milestones 3 and 5 above record `Game.menuOptionCount`, the `MenuRules` class
  and `RankingControls` setting the count as they were then. The count became
  `Game.rankingOffered`, decided in `Main.kf`; `MenuRules` became top-level
  functions and `Game.openControls`/`Game.openRanking` were removed. Context
  and decision 1 describe the current shape.

Commit this plan with its Progress filled in. The pull request removes it later,
in a commit of its own, after the review.

## Validation

Once per checkout: `npm install` and `npm ci --prefix ranking-worker`. During the
work, use the narrowest command that covers the change:

- `node scripts/kof-tests.mjs --target jvm` and `--target js`: `0 failed`.
- `node test/journeys/browser-ranking.ts`: exit 0.

Before the last commit, all must pass, after the last code change:

1. `npm run check:task`: exit 0, every step PASS or an expected SKIP
   (`worker:mutation` skips because nothing under `ranking-worker/` changed). The
   only accepted mutation limitation is the untraversed `SpawnStmt`; no mutant
   survives.
2. `bash tests/ci-contract.sh`: exit 0, including
   `PASS Pages build keeps the ranking off`. If `rg` or `yq` is missing, use
   `PATH="$PWD/.agent/tmp/bin:$PATH"`.
3. `git diff --stat main -- ranking-worker src/main/kof/sifuture/RankingSetting.kf
   src/main/kof/sifuture/RankingFormView.kf
   src/main/kof/sifuture/RankingFormState.kf
   src/main/kof/sifuture/RankingSendKeys.kf
   src/main/kof/sifuture/RankingEntryRule.kf`: empty.
4. The real Worker check of milestone 6, run after the last code change.

Before delivery, recheck each expected result above against the specification
section "Ranking option in the menu" and acceptance items 1, 13 and 14 (ranking
screen part), separately from whether its test passes, and record in Progress the
evidence for each: command, observed result, assertion. Record any criterion left
unverified as a gap.
