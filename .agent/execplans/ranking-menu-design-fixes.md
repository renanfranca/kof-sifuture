# Fix the design of the ranking menu option before its pull request

## Purpose and success

Ranking delivery 4 (branch `feat/ranking-menu-screen`, head `1b79dc7`) works: the
menu offers `Ranking` when `RankingSetting.ON` is true, the ranking screen shows
the list, and `Voltar` returns. A design review found that the rule "the menu
offers the ranking" is switched on by a page object as a side effect of its
constructor, has no name, and is repeated as `menuOptionCount > 2` in four
places; that `MenuRules` is a class without state that only calls back into
`Game`; and that `game/Game.kf` has two methods laid out as `{ switch ... } }` to
fit the line limit. This work fixes those four points without changing what a
player sees, and commits the maintainer's evaluation of that delivery.

Success, observable after the work:

- The decision to offer the ranking is made in one place, `Main.kf`, from
  `RankingSetting.ON`, before the page is built. No page class writes game
  state to enable it.
- The game names the concept: a `Bool` on `Game` that says whether the ranking
  is offered. No source file compares an option count with `2`.
- `game/MenuRules.kf` holds top-level functions that take the `Game`, like
  `game/Match.kf` (`resetMatch(Game g)`, `advancePlay(Game g)`); the class
  `MenuRules` and the `Game.menuRules` field no longer exist.
- `step` and `confirmPause` in `game/Game.kf` use the ordinary layout of the
  rest of the file, and `Game.kf` stays within the `long-file` limit.
- Every existing behavior still holds on JVM, JS and in the browser, with the
  ranking on and off.
- `.agent/luna-real-tasks.md` contains the evaluation of Luna's real task 3.

## Context and limits

Repository root: `/home/renanfranca/projects/kof-sifuture`. Work continues on the
existing branch `feat/ranking-menu-screen` (it is the same delivery; it already
tracks `origin/feat/ranking-menu-screen`). Do not create another branch.

Read first: `AGENTS.md`, `SENSORS.md`, and the delivery plan
`.agent/execplans/ranking-menu-screen.md` (decisions 1 and 4 and Progress
explain why the code is shaped as it is now). Before each Kof decision, read the
relevant files in `~/projects/kof/training/` as `AGENTS.md` requires; for this
work at least `language/classes.md` and `idioms/classes.md` (public fields and
direct write; `switch`).

Current code, at `1b79dc7`:

- `src/main/kof/sifuture/game/Game.kf` (149 non-blank lines): field
  `Int menuOptionCount = 2` and `MenuRules menuRules = MenuRules()`;
  `navigate` calls `menuRules.move(menuSelection, offset, menuOptionCount)`;
  `confirm(Int seed)` calls `menuRules.confirm(this, menuSelection, seed)`;
  `openControls()` and `openRanking()` (the latter guarded by
  `menuOptionCount > 2`) are only called from `MenuRules` and from tests;
  `confirmPause` and `step` are written as `name() { switch (...) {` ... `} }`.
- `src/main/kof/sifuture/game/MenuRules.kf`: `class MenuRules` with
  `move(selection, offset, optionCount)` and `confirm(game, selection, seed)`,
  which calls `game.start`, `game.openControls` or `game.openRanking`.
- `src/main/kof/sifuture/RankingControls.kf:17`: the constructor runs
  `controls.game.menuOptionCount = if (RankingSetting.ON) 3 else 2`. Because
  `MenuOptions` reads the count when it is built, `GameControls` builds
  `RankingControls` (`initializeActions()`) before `keyboardSurface(canvas)`.
- Readers of the count: `Scenes.kf:46` (`menuOptionCount > 2`, draws the third
  label), `MenuOptions.kf:21` (`> 2`, adds the `game-ranking` button),
  `ControlKeys.kf:141` (`choice.index < game.menuOptionCount` in
  `optionShown`), `Game.openRanking`.
- Tests that set the count by hand: `CreditsMenuSceneJourney.kf:78,92`,
  `game/MenuJourney.kf:142,177,189,204`, `MenuOptionsJourney.kf:15`,
  `ControlFocusJourney.kf:176,178`. `MenuJourney.kf` "ranking screen cannot
  open with the default two-option menu" calls `g.openRanking()` directly.
- `src/main/kof/sifuture/Main.kf` builds `Game()`, then `GameControls(game, ...)`.
  `RankingSetting.ON` is `false` in the repository; the browser journey
  `test/journeys/browser-ranking.ts` builds with it on, and
  `tests/ci-contract.sh` checks that the Pages build keeps it off.

Limits:

- Behavior-preserving work. No change to what the page shows, to key handling,
  to `RankingModel`, `RankingView`, the ranking form, the Worker or the sensors.
- Out of scope, recorded in `.agent/luna-real-tasks.md` and not to be fixed
  here: the positional indices `choices[5]`, `items[5]` and `selection == 2`;
  the `Bool` parameter of `RankingModel.enterScreen`; the frame-sequence test
  of `MenuFocusState`.
- `game/` must not import the `sifuture` package or read `RankingSetting`.
- The pre-commit gate mutates every changed production `.kf` file within 180 s
  (KofMut budget 175 s). Measured on 2026-12-23: `ControlKeys.kf` alone has 74
  candidates and took 163 s; `game/Game.kf` alone has about 44 candidates and
  took 67 s. A commit that changes `ControlKeys.kf` must change no other
  production Kof file, and must run with no other heavy command in parallel.
  If a commit is refused with `scope-too-large`, split it as the message says;
  if a commit that changes only `ControlKeys.kf` is still refused, stop and
  report instead of moving code to escape the limit.
- No explanatory comments in code (`AGENTS.md`).

## Milestones

### 1. Commit the evaluation of task 3

The maintainer's evaluation was written while the tree had to stay clean, and
is parked in `.agent/tmp/luna-real-tasks.md` (ignored by Git). Copy it over
`.agent/luna-real-tasks.md`, check it is byte for byte the parked file, and
commit it alone.

    cp .agent/tmp/luna-real-tasks.md .agent/luna-real-tasks.md
    sha256sum .agent/luna-real-tasks.md
    npm run docs:sensor

Expected: the hash is
`878a45375f3a2a95872b36d5a082e36e64457a1b7c39251a05ebb6192ce523a8`;
`SENSOR docs: PASS`; `git diff --stat` shows only `.agent/luna-real-tasks.md`
with a new section "Tarefa 3" and a section "Decisão". Commit as a `docs:`
commit. If the parked file is missing or the hash differs, stop and report.

### 2. Name the ranking offer and decide it in `Main.kf`

Replace the count with a named flag and move the decision to the composition
root.

- `game/Game.kf`: replace `Int menuOptionCount = 2` with
  `Bool rankingOffered = false` (public field, the idiom for mutable state in
  `language/classes.md`).
- `game/MenuRules.kf`: provide the number of menu options derived from that
  flag (3 when offered, otherwise 2) for navigation.
- `Main.kf`: set `game.rankingOffered = RankingSetting.ON` after `Game()` and
  before `GameControls(...)`.
- `RankingControls.kf`: remove the write to the game.
- `Scenes.kf`, `MenuOptions.kf`, `Game` (the ranking guard) read
  `rankingOffered`; `ControlKeys.optionShown` keeps its meaning (a menu choice
  is shown when its index is below the number of options).
- Tests: replace each `menuOptionCount = 3` with `rankingOffered = true` and
  each `= 2` with `= false`; rename test titles that mention "three choices" or
  "three options" only where the title would now lie.
- Optional: once nothing depends on the order, `initializeActions()` in
  `GameControls` may go back after the movement row as before `364bacc`; do it
  only if it does not push the commit over the gate.

Sequence the commits so each passes the gate; `ControlKeys.kf` goes in a commit
of its own (see Context and limits). A temporary compatibility member between
two commits is acceptable if no commit leaves it unused at the end of the
milestone.

Validation:

    node scripts/kof-tests.mjs --target jvm
    node scripts/kof-tests.mjs --target js
    node test/journeys/browser-ranking.ts
    grep -rn "menuOptionCount\|OptionCount > 2\|> 2)" src/main/kof src/test/kof
    grep -rn "rankingOffered *=" src/main/kof

Expected: `0 failed` on both targets; the journey exits 0 (it covers the option
present with the ranking on, the screen, `Voltar`, focus, and the off build with
no option); the first grep finds no comparison of an option count with 2 (a
derived count inside `game/MenuRules.kf` is fine); the second grep finds the
assignment only in `src/main/kof/sifuture/Main.kf`.

Acceptance: with the ranking on, the menu has `Novo Jogo`, `Controles`,
`Ranking`, and confirming `Ranking` opens the ranking screen; with it off, the
menu has two options, Down clamps at `Controles`, and no request is made. These
are already asserted by `browser-ranking.ts`, `MenuJourney.kf`,
`CreditsMenuSceneJourney.kf`, `MenuOptionsJourney.kf` and
`ControlFocusJourney.kf`; they must keep passing with only the setup renamed.

### 3. Menu rules as functions, like `Match.kf`

- `game/MenuRules.kf`: replace `class MenuRules` with top-level functions that
  take the `Game`, in the style of `game/Match.kf`: the option count, the moved
  selection, and the confirmation of the selected option (0 starts the match
  with the seed, 1 opens Controls, 2 opens Ranking only when offered). The
  transitions out of the menu (`menuEntrance.finish()`, set the screen,
  `clearMovement()`) live here, so `Game.openControls` and `Game.openRanking`
  can be removed.
- `game/Game.kf`: remove the `menuRules` field; `navigate` and `confirm` call
  the functions. Keep `import sifuture.game.MenuRules` (Kof needs the explicit
  import; the first run of milestone 1 of the delivery plan hit `SEM015`).
- `game/MenuJourney.kf` "ranking screen cannot open with the default
  two-option menu": observe it through the public path instead of
  `openRanking()`: with the ranking not offered, set `menuSelection = 2` on the
  menu and confirm; the screen stays `Menu`. This keeps the guard observable.
- Lay out `step` and `confirmPause` like the other methods:

      step() {
          switch (screen) {
              ...
          }
      }

Validation: the four commands of milestone 2, plus

    grep -n "class MenuRules\|menuRules\|openControls\|openRanking\|) { switch" src/main/kof src/test/kof -r
    npm run lint:sensor

Expected: tests and journey as in milestone 2; the grep finds nothing;
`SENSOR lint: PASS` (`Game.kf` within 150 non-blank lines; the expected count
after the change is about 146).

### 4. Reconcile the delivery plan and validate

Update `.agent/execplans/ranking-menu-screen.md` where it now describes the old
shape (decision 1 "learns only the number of menu options", the `Game` and
`MenuRules` descriptions in Context, the Progress of milestones 3 and 5 only if
they state the count as current), and record in this plan's Progress what
changed. Then run the final validation.

## Progress

- [x] Milestone 1: evaluation committed. The hook refuses any file outside the
  commit, untracked ones included, so this plan was committed first on its own
  (`674e0b1`); the evaluation followed alone (`30947f1`). `sha256sum` gave
  `878a4537...e523a8`, equal to the parked file; `SENSOR docs: PASS`.
- [x] Milestone 2: ranking offer named and decided in `Main.kf`, in three
  commits that each passed the gate. `35605fd`: top-level
  `menuChoiceCount(Game g)` in `game/MenuRules.kf`, still reading the old
  field, used by `navigate` so its mutants are covered. `5b37cea`:
  `ControlKeys.optionShown` reads `menuChoiceCount(game)`; `ControlKeys.kf`
  alone, whole commit 3 min 32 s. `3eb95b1`: `Bool rankingOffered = false`
  replaces the count; `menuChoiceCount` derives 3 or 2 from it; `Main.kf` sets
  it from `RankingSetting.ON`; `RankingControls` no longer writes the game;
  `Scenes`, `MenuOptions` and the `Game` guard read the flag. The function is
  named `menuChoiceCount`, not `menuOptionCount`, so the validation grep tells
  it apart from the removed field. Tests changed only in setup
  (`menuOptionCount = 3` to `rankingOffered = true`, `= 2` to `= false` in
  `CreditsMenuSceneJourney`, `MenuJourney`, `MenuOptionsJourney`,
  `ControlFocusJourney`); one title now said "three options are enabled" and
  became "only when the ranking is offered" (`MenuOptionsJourney`). The other
  titles still describe behavior and were kept. The optional reordering of
  `initializeActions()` in `GameControls` was not done, to keep that file out
  of the mutation scope; nothing depends on the order any more.
- [x] Milestone 3: menu rules as functions; `Game.kf` layout (`97fd694`).
  `game/MenuRules.kf` holds `menuChoiceCount`, `moveMenuSelection`,
  `confirmMenu` and `leaveMenu`; the class, `Game.menuRules`,
  `Game.openControls` and `Game.openRanking` are gone. Besides the planned
  `MenuJourney` change (selection 2 with the ranking not offered, then
  `confirm`; screen stays `Menu`), two tests not named in this plan called
  `openControls()` directly: `KeyRoutingJourney.keysOnControls` and
  `CreditsMenuSceneJourney` "the controls screen draws nothing". Both now take
  the public path, `navigate(Direction.Down)` then `confirm()`. `step` and
  `confirmPause` use the ordinary layout; `Game.kf` has 146 non-blank lines.
- [x] Milestone 4: delivery plan reconciled; final validation. Context and
  decision 1 of `ranking-menu-screen.md` describe the current shape; its
  Progress keeps milestones 3 and 5 as history and gains one item pointing here.

Final validation, after the last code change (`97fd694`):

1. `npm run check:task`: exit 0, every step PASS, `worker:mutation` SKIP (no
   Worker file changed). KofMut `complete`, 194/194 killed, 0 survived, no
   limitation reported (the `SpawnStmt` one did not occur, since
   `RankingView.kf` was not in scope). All eight browser journeys PASS.
2. `bash tests/ci-contract.sh`: exit 0, including
   `PASS Pages build keeps the ranking off`.
3. The `git diff --stat 1b79dc7 -- ranking-worker ... SENSORS.md` command:
   empty.
4. Greps: `menuOptionCount\|OptionCount > 2\|> 2)` finds nothing;
   `rankingOffered *=` finds the assignment in `Main.kf:9` and the field
   declaration `Bool rankingOffered = false` in `game/Game.kf:10` (a default,
   not a write); `class MenuRules\|menuRules\|openControls\|openRanking\|) {
   switch` finds nothing; `SENSOR lint: PASS`.

Success items rechecked against the final code:

- Decision in one place: `rankingOffered *=` grep above; `RankingControls.kf`
  has no write to the game (`git diff 1b79dc7` removes the only one).
- Named concept, no count compared with 2: `Game.rankingOffered`; first grep
  empty.
- Menu rules as top-level functions taking `Game`: `game/MenuRules.kf`; third
  grep empty.
- `step` and `confirmPause` layout: third grep finds no `) { switch`; 146
  non-blank lines, `SENSOR lint: PASS`.
- Behavior on JVM, JS and browser with the ranking on and off: `check:task`
  (both Kof targets, `browser-ranking` covering the on and off builds).
- Evaluation committed: `30947f1`, hash equal to the parked file.
- `game/` does not import `sifuture` nor read `RankingSetting`: grep of
  `import sifuture\.[A-Z]\|RankingSetting` under `game/` empty.

No success item is left unverified.

## Validation

Once per checkout: `npm install` and `npm ci --prefix ranking-worker`.

This is a refactor: there is no new behavior, so there is no red. Record in
Progress, per milestone, which tests changed and that the change was only the
setup or the observation path named above. If a test fails after a change,
that is a regression to fix, not a new red.

Before the last commit, all must pass, after the last code change:

1. `npm run check:task`: exit 0, every step PASS or an expected SKIP
   (`worker:mutation` skips because nothing under `ranking-worker/` changed).
   The only accepted mutation limitation is the untraversed `SpawnStmt`; no
   mutant survives.
2. `bash tests/ci-contract.sh`: exit 0, including
   `PASS Pages build keeps the ranking off`. If `rg` or `yq` is missing, use
   `PATH="$PWD/.agent/tmp/bin:$PATH"`.
3. `git diff --stat 1b79dc7 -- ranking-worker src/main/kof/sifuture/RankingModel.kf
   src/main/kof/sifuture/RankingView.kf src/main/kof/sifuture/RankingFormView.kf
   src/main/kof/sifuture/RankingSetting.kf src/main/kof/sifuture/KeyRouting.kf
   test/journeys scripts SENSORS.md`: empty.
4. The greps of milestones 2 and 3 give the expected results.

Before delivery, recheck each success item of "Purpose and success" against the
final code, separately from whether the suite passes, and record in Progress the
evidence for each: command, observed result. Record any item left unverified as
a gap. Do not open the pull request; the maintainer reviews this work first.
