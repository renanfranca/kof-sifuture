# Ranking delivery 2: tolerate KofMut syntax gaps and fix the design

## Purpose and success

Delivery 2 of the online ranking (branch `feat/ranking-result-list`, commit
`a09a403`) shows the ten best scores on the result screen. Its review found
two problems that this plan fixes on the same branch, before the pull request:

1. KofMut cannot traverse `spawn` (the compiler's `SpawnStmt` node), which
   `src/main/kof/sifuture/RankingView.kf` needs. KofMut still evaluates the
   rest of the scope, but reports `incomplete` with the limitation
   `Unsupported AST node: dev.kof.compiler.SpawnStmt`, and our mutation step
   turns every `incomplete` into FAIL. To get past it, the executor of
   delivery 2 added `scripts/mutation-scope.ts`, a per-file exclusion list,
   without a decision; the Stop does not use it and `SENSORS.md` still says no
   suppressions exist. The maintainer decided on 2026-12-21 to remove that list
   and instead trust KofMut's own report: an `incomplete` whose only reasons
   are syntax KofMut does not traverse becomes a visible, non-blocking result,
   in `check` and in the Stop alike.
2. Design shortcuts taken to satisfy `lint`: `RankingControls.layout` builds the
   whole game root; `RankingControls.view` is unset while the ranking is off and
   only a check in another file (`GameControls.updateRanking`) keeps it from
   being used; `RankingControls.root` is never used; `RankingView` repeats ten
   statements per label; `RankingModel` announces a load through two channels
   (the `Int` returned by `update`, with `0` meaning "none", and
   `loadRequested`/`takeLoadRequest()`). The first model test also asserts
   internal fields step by step, and no test shows that a new match
   (`Screen.Play`) after a shown result requests a new load.

Success: the player-visible behavior of delivery 2 is unchanged (the eight
browser journeys pass, including `browser-ranking`); changing `RankingView.kf`
no longer fails `check` or the Stop, and both print the KofMut limitation;
survivors, errors, timeouts and every other incomplete reason still fail; the
review's design points no longer hold.

## Context and limits

- Read `AGENTS.md` first. Every Kof decision goes through
  `~/projects/kof/training/` (start at `training/README.md`; for this work
  `idioms/ui.md`, `idioms/classes.md`, `idioms/collections.md`,
  `idioms/concurrency.md` and `anti-patterns/fake-idioms.md`).
- The flag contract is in `.agent/specifications/online-ranking-local-phase.md`,
  section "Feature flag": while off, the game MUST show no ranking element and
  make no ranking request. So while `RankingSetting.ON` is false the ranking
  list must not be in the page at all; hiding it with a style is not enough
  (`test/journeys/browser-ranking.ts` asserts that the off build has no text
  "Ranking").
- KofMut facts (read `~/projects/kof-mut/docs/report-format.md` and
  `docs/operators.md`, section "Limitations"): a limitation is "an explicit
  reason the tool cannot claim a complete evaluation"; unsupported syntax
  "yields a limitation and prevents `complete`, even if other mutations were
  evaluated". The text for untraversed syntax comes from
  `~/projects/kof-mut/src/main/kof/kofmut/Frontend.kf:504`:
  `limitations.add("Unsupported AST node: " + kind)`; the report prefixes the
  file (`src/main/kof/sifuture/RankingView.kf: Unsupported AST node: ...`).
  `limitations` also carries other reasons (errors, ambiguous tokens), which
  must keep failing. The report has `counts`, `mutants` (with `status`) and
  `baseline.status`. On delivery 2, one run listed both the five survivors of
  `RankingModel.kf` and the `SpawnStmt` limitation, and ended `incomplete`
  (exit 3), so survivors can arrive inside an `incomplete` report.
- Verdict code: `scripts/mutation-step.mjs` (`NOT_APPROVED`,
  `unapprovedVerdict`, `exitThreeVerdict`, `survivorsIn`). Both consumers use
  `mutate()` from it: `scripts/check.mjs` `mutationStep` (also run by the
  pre-commit hook and CI) and `scripts/stop-mutation.mjs` `mutationTier`.
  Putting the rule in `mutation-step.mjs` gives both the same behavior.
- Unknown to measure first (milestone 1): whether KofMut, on meeting a
  `SpawnStmt`, skips only that statement and keeps mutating the rest of the
  file, or abandons the file. `RankingView.kf` has no mutable operator, so
  delivery 2 does not tell. The result goes into `SENSORS.md` as the cost of
  the rule.
- The KofMut fixes are tracked in the Notion page "Pendências de
  desenvolvimento" ("KofMut: percorrer `spawn` (`SpawnStmt`)" and "KofMut:
  percorrer declarações `record`"); they are out of scope here.
- Lint limits that drove the shortcuts (`SENSORS.md`, "Rules and limits"):
  at most 150 non-blank lines per file, 17 statements and complexity 10 per
  function, nesting 2. `GameControls.kf` has 142 non-blank lines on `main` and
  148 on this branch; its constructor on `main` has 16 statements. The fixes
  must pass `lint` by improving structure, not by moving a responsibility into
  a class that does not own it. If a lint limit cannot be met without that,
  stop and report instead of choosing.
- Do not change `RankingSetting.ON`, the request address, the Worker, the
  journeys' expectations, or `scripts/kof-project.ts`.
- Unknown to prove on JS during the work: the element type that a list passed
  to `Column(...)` must have when it is built in one class and filled in
  another. `Column(listOf(...))` with mixed widgets works in `GameControls`
  today; the compiler types the argument loosely
  (`kof-compiler/.../BuiltinUiCallTyper.java:49`). Confirm with `types:js`
  and the browser journey, not by assumption.

## Decisions

- **Trust KofMut's report instead of a per-file list** (maintainer,
  2026-12-21). Alternative considered: keep `scripts/mutation-scope.ts` as an
  approved list applied by `check` and the Stop. Rejected because it copies by
  hand what the report already says, needs an entry for every future `spawn`
  or `record` file, and must be remembered when KofMut learns the syntax; the
  rule clears itself. Consequence, accepted: any untraversed syntax stops
  blocking, so a file made only of such syntax passes with no mutation, with a
  visible notice. `SENSORS.md` changes its "incomplete never passes" promise
  accordingly.
- **The exact rule.** An `incomplete` report is accepted as a limited result
  only when all of these hold: every entry of `limitations` matches
  `<path>: Unsupported AST node: <kind>`; `baseline.status` is `passed`; no
  mutant has status `Survived`, `Timeout`, `TestError` or `Pending`; and the
  run is not out of budget (the existing `outOfBudget` check keeps priority).
  Then the step prints `PASS` when at least one mutant was evaluated, or `SKIP`
  when none was, and in both cases the detail lists each limitation, for
  example `PASS (limited: src/main/kof/sifuture/RankingView.kf: Unsupported AST
  node: dev.kof.compiler.SpawnStmt)`. Survivors in such a report fail as
  survivors (the same output as exit 1), not as "incomplete". Everything else
  keeps today's FAIL.
- **Layout ownership returns to `GameControls`.** `GameControls` builds its
  own root `Column`, as on `main`. `RankingControls` only contributes its list
  node to the children `GameControls` passes in, and only when the ranking is
  on. All `RankingSetting.ON` checks for the controls live in
  `RankingControls`; `GameControls` calls `ranking.update(game)` without a
  guard, and `RankingControls` creates its `RankingView` unconditionally so no
  field is ever unset (creating it while off adds nothing to the page because
  it is never attached). The unused `RankingControls.root` field goes away.
- **One load channel.** `RankingModel.update(Screen, Bool)` returns nothing.
  A load is announced only by `loadRequested`, and `takeLoadRequest()` returns
  the request number and clears it. Tests observe loads through those two
  members and the rows through `line(i)` and `rowShown(i)`.

## Milestones

### 1. Mutation accepts KofMut's syntax gaps, in check and Stop

Behavior: a KofMut report that is `incomplete` only because of untraversed
syntax no longer fails `check` or the Stop, and the limitation is printed;
every other incomplete reason, and every survivor, still fails.

Steps:

- Measure the unknown above with a throwaway project under `.agent/tmp/` (not
  committed): one production file with a `spawn { }` statement and, outside
  it, one comparison such as `a < b` covered by a test; run `kof-mut run` with
  a UUID `--run-id` (`cat /proc/sys/kernel/random/uuid`) and read the report.
  Record in Progress whether the comparison was mutated.
- Tests first (red before each change), through the existing fakes of KofMut
  in `test/sensors/check.test.mjs` and `test/sensors/stop-hook.test.mjs`:
  - `incomplete` with only an `Unsupported AST node` limitation and killed
    mutants → `mutation PASS` with the limitation in the detail (check) and in
    the Stop report;
  - the same with no mutant → `SKIP` with the limitation;
  - the same with a survivor → FAIL listing the survivor (`mutant-survived` in
    the Stop findings);
  - `incomplete` with any other limitation, with a mix of an
    `Unsupported AST node` and another limitation, or with a `Timeout`,
    `TestError` or `Pending` mutant → FAIL as today.
  Reuse existing tests where one already covers a FAIL case; do not duplicate.
- `scripts/mutation-step.mjs`: implement the rule in the exit 3 path; keep
  `outOfBudget` first.
- `scripts/stop-mutation.mjs`: show the limited PASS/SKIP detail and route
  survivors from such a report to the existing `survived` output.
- Delete `scripts/mutation-scope.ts` and `test/tooling/mutation-scope.test.ts`;
  `scripts/check.mjs` goes back to filtering production files as on `main`
  (`git diff main -- scripts/check.mjs` must show no exclusion left).
- `SENSORS.md`: in the `check` paragraph, replace "`incomplete`, `no_scope`, a
  report that ..." with the new rule and its cost, including the measured
  answer to the unknown; keep "No suppression comments or baselines exist"
  true (it will be, since the list is gone). Update the Stop paragraph if its
  wording about mutation changes. `docs/desenvolvimento.md` and its
  `.pt_BR.md` only if they describe the incomplete verdict (search for
  `incomplete`).

Validation: `npm run test:sensors`, `npm run test:tooling`,
`npm run types:tooling`, `npm run docs:sensor`; all exit 0.

### 2. Ranking design fixes with unchanged behavior

Behavior: identical to `a09a403` for the player, on and off.

Edits:

- `src/main/kof/sifuture/RankingModel.kf`: `update` returns nothing; nothing
  else changes in its rules.
- `src/test/kof/sifuture/RankingModelJourney.kf`: rewrite the first test to
  observe through `loadRequested`, `takeLoadRequest()`, `line(i)` and
  `rowShown(i)` instead of `shown`, `lines` and the return of `update`; add the
  case "a new match after a shown result requests a new load":
  Result (complete) → load requested and taken → `Screen.Play` → Result
  (complete) → a new load is requested with a higher number. Respect the test
  lint rules (no branching or loops in tests; `testRows` for tables).
  Record that this test changes with the same contract (AGENTS.md TDD rule).
  Do not assert `lines` or `shown` directly in the other tests either.
- `src/main/kof/sifuture/RankingView.kf`: build and update the ten rows with
  loops over `entries` instead of ten repeated statements; keep the element
  ids, styles and texts that `browser-ranking` reads.
- `src/main/kof/sifuture/RankingControls.kf`: per the decision above (no
  `layout`, no `root` field, view always created, ON checks here).
- `src/main/kof/sifuture/GameControls.kf`: build the root as on `main`, asking
  `RankingControls` only for its contribution; remove `updateRanking` and the
  `RankingSetting` import if unused. If the constructor would exceed 17
  statements, extract a focused private method with a name that says what it
  does (for example the keyboard listeners on the root), not a ranking method.
- After green, invoke the `refactor-design` skill on these five files, then
  answer the twelve questions of `.agents/skills/design-sensor/SKILL.md` and
  record them with `npm run design:review -- -` before committing. The Stop
  does not ask for it when the tree is clean, so do it explicitly.

Validation: `npm run check` and `npm run check:task` (the eight journeys,
including `browser-ranking` on and off); both exit 0. The `check` mutation
line must read PASS with the `RankingView.kf` limitation in its detail, and
the run must have no survivor in `RankingModel.kf`, `RankingControls.kf` or
`GameControls.kf`.

## Progress

- [x] Milestone 1. Measured on 2026-12-21 with a throwaway project: a class
      with `a < b`, then a `spawn { if (a > b) ... }`, then `a + b`. KofMut
      mutated and killed `<` and `+`, created no mutant for the `>` inside the
      block, and ended `incomplete` (exit 3) with one `SpawnStmt` limitation. So
      it skips only the `spawn` block. Rule in `mutation-step.mjs`; list removed;
      `scripts/check.mjs` equals `main`.
      - Red then green, one behavior at a time: limited PASS (red:
        `FAIL (KofMut incomplete: ...SpawnStmt; quality not approved)`), SKIP
        without mutants (red: PASS), survivor in check and Stop (red: PASS),
        `Timeout`/`TestError`/`Pending` (red: accepted), baseline not passed or
        evidence missing (red: accepted), notice in the Stop (red: the message
        had `mutation PASS` and no limitation).
      - Found on the way: the Stop report dropped the text of every passing
        step, so `scripts/stop-verdict.mjs` now also explains a limited one.
      - The check test that used `Unsupported AST node: X` as its failing
        example changed with the contract; it now uses another limitation, alone
        and mixed.
      - The survivor detail reads `KofMut exit 3: at least one mutant survived`,
        not `exit 1`, because 3 is the exit KofMut returned.
      - `test:sensors` 167 pass, `test:tooling` 61 pass, `types:tooling` and
        `docs:sensor` exit 0.
- [x] Milestone 2. `RankingModelJourney.kf` changed with the same contract. The
      new match case was already satisfied; keeping `shown` on `Screen.Play` on
      purpose made it fail on JVM and JS. A list from `listOf(...)` extended by
      `addAll` works in `Column(...)` on JS (`types:js` and `browser-ranking`).
      - The first real `check` failed on a survivor: the initial `shown = false`
        of `RankingModel` changed to `true`. The rewritten tests no longer
        observed it; asserting that the first completed result requests a load
        kills it.
- [x] Design review recorded with `npm run design:review -- -`: 0 findings.
      `refactor-design` removed one redundant styling loop from `RankingView`.
- [ ] Final validation. On the working tree `npm run check:task` passed: eight
      journeys PASS, 16 of 16 mutants killed, `mutation PASS (limited:
      src/main/kof/sifuture/RankingView.kf: Unsupported AST node:
      dev.kof.compiler.SpawnStmt)`. The real Stop sensors on `RankingView.kf` and
      `RankingModel.kf` passed and printed the same limitation. It runs again on
      the clean tree, and then the last commit removes this ExecPlan.

## Validation

Final, from a clean tree before the last commit:

```bash
npm run check
npm run check:task
bash tests/ci-contract.sh
```

All three must exit 0. If `rg` is missing for the CI contract, run it as
`PATH="$PWD/.agent/tmp/bin:$PATH" bash tests/ci-contract.sh` only if that
directory provides it; otherwise report the gap.

Acceptance, with the evidence to record in Progress before delivery:

| Criterion | Planned check | Expected evidence |
| --- | --- | --- |
| Only untraversed-syntax limitations: check and Stop pass (or skip) and print them | new tests in `check.test.mjs` and `stop-hook.test.mjs` | red first (today: `FAIL (KofMut incomplete: ...; quality not approved)`), then green |
| Survivor inside such a report still fails as a survivor | same tests | `mutant-survived` finding in the Stop, `FAIL` in check |
| Any other limitation, mixed limitations, timeout, test error or pending still fail | existing or new tests | FAIL unchanged |
| No per-file exclusion remains | `git diff main -- scripts/check.mjs`; `mutation-scope.ts` absent | no exclusion code |
| `SENSORS.md` states the rule, its cost and the measured behavior | `npm run docs:sensor` and reading the diff | paragraph updated |
| Real run on this branch | `npm run check` | `mutation PASS (limited: src/main/kof/sifuture/RankingView.kf: Unsupported AST node: dev.kof.compiler.SpawnStmt)` or equivalent wording |
| New match after a shown result requests a new load | new Kof test | red first if the rule is broken on purpose (for example by not resetting `shown` on Play), then green |
| Ranking off shows nothing and requests nothing; on shows the list | `browser-ranking` in `check:task` | journey PASS |
| No ranking layout in `RankingControls`, no unset or unused field, no ten-fold repetition, one load channel | reading the final files; `lint` PASS | quote the final `RankingControls` and `GameControls` constructor in the PR description |

Executor obligations: recheck each expectation against the cited sources
separately from whether the test proves it; record command, result and the
relevant assertion for each criterion; record any criterion left unverified
instead of presenting it as satisfied. Commit this ExecPlan in the first
commit and remove it in the last one, so its Progress stays in history.
