# Give the commit gate 180 s of mutation, keep the Stop at 90 s

## Purpose and success

Every `git commit` runs `npm run check -- --since HEAD`, which mutates the whole
production `.kf` files changed since HEAD and refuses the commit with
`scope-too-large` when KofMut does not finish within 90 s. The Stop hook of an
agent session uses the same 90 s. Both read one constant,
`COMMIT_LIMITS = { budgetMs: 85_000, timeoutMs: 90_000 }` in
`scripts/mutation-step.mjs:9`.

That 90 s was copied from katacombs-kata-ts, where Stryker costs about 0.03 s
per covered mutant (`~/projects/katacombs-kata-ts/SENSORS.md`, section on cost:
700 mutants in 24.8 s). KofMut compiles and runs the whole Kof suite for every
mutant (`~/projects/kof-mut/.agent/performance.md`, "Where the time goes":
`checkCommand` 36.9%, `testCommand` 62.5% of each candidate), about 3 to 5 s per
mutant here. With four mutants at a time, 90 s holds roughly 70 mutants, about
one medium file. katacombs itself says the two bounds "are the first thing to
reconsider if you copy this".

Observed on 2026-12-23, machine idle (load average 1.1 before the run), with the
commit configuration on `src/main/kof/sifuture/ControlKeys.kf` alone after
deleting its five presentation methods (branch `feat/ranking-menu-screen`):

```
KofMut 5ccad83b-…: incomplete
candidates=67 killed=56 survived=0 compileError=0 timeout=4 testError=0 pending=7
```

It exited 3 after 88 s. No commit that touches `ControlKeys.kf` can pass the
gate, not even one that only deletes code. This blocked ranking delivery 4.

Success after this work:

- `npm run check -- --since HEAD` (the pre-commit hook) gives KofMut
  `budgetMs` 175000 in its copy of `kof-mut.json` and stops it after 180 s. Its
  refusal reads `scope-too-large: mutation did not finish within 180 s; split this commit`.
- The Stop hook keeps `budgetMs` 85000 and 90 s, with its current message
  (`… within the 90 s the Stop gives it. Commit part of the work or split it, then finish again.`).
  Committing part of the work then works, because the commit has twice the time.
- `npm run check` without `--since` keeps no limit, as today.
- The 25-file limit is unchanged in both.
- A commit-shaped run that mutates the whole `ControlKeys.kf` on `main` passes
  within 180 s (milestone 3).

The speed problem itself belongs to KofMut. The Notion page "Pendências de
desenvolvimento" already holds "KofMut: medir um protótipo schemata" (updated on
2026-12-23 with the measurement above) and "KofMut: propor ao Kof recursos que
reduzem o custo dos testes por mutante". This plan does not touch KofMut.

## Context and limits

- `scripts/mutation-step.mjs`: `COMMIT_LIMITS` (line 9), `tooSlow` builds the
  commit message from `limits.timeoutMs` (line 89), `exhaustedBudget` compares
  `durationMs` with `limits.budgetMs` (line 92), `configWithin` writes the
  budget into a copy of `kof-mut.json` (line 133), `outerTimeout` lets
  `SIFUTURE_MUTATION_TIMEOUT_MS` replace `limits.timeoutMs` (line 139). The
  environment variable exists for tests and must keep working for both limits.
- `scripts/check.mjs:80` calls `mutate(root, scope, COMMIT_LIMITS)` for
  `--since`.
- `scripts/stop-mutation.mjs:31` and `:47` use `COMMIT_LIMITS` for the Stop.
- `.codex/hooks.json` gives the whole Stop hook 300 s (line 33). The Stop runs
  type checks and tests before mutation, so it must stay at 90 s of mutation.
- Tests: `test/sensors/check.test.mjs:619-668` assert 85000 and "within 90 s"
  for `--since HEAD`. No test in `test/sensors/stop-hook.test.mjs` asserts the
  Stop's budget today (`grep -n 'budgetMs\|85000' test/sensors/stop-hook.test.mjs`
  finds nothing); the Stop's 90 s message is asserted only through
  `scope-too-large` findings (lines 195, 276, 288, 303).
- Documentation that names the commit numbers: `SENSORS.md:102-105`,
  `docs/desenvolvimento.md:185`, `docs/desenvolvimento.pt_BR.md:177`. The Stop
  numbers stay as they are: `SENSORS.md:171`, `docs/desenvolvimento.md:233`,
  `docs/desenvolvimento.pt_BR.md:223`.
- Out of scope: KofMut, `kof-mut.json` (its `budgetMs: 0` is the closing check's),
  the 25-file limit, the Worker's StrykerJS mutation, and the branch
  `feat/ranking-menu-screen`, which waits for this change and must not be
  touched.
- Machine load changes mutation time (`.agent/README.md`, "Mutation is sensitive
  to machine load"). Run milestone 3 with nothing else heavy running, and record
  the load average before it.

## Decisions

1. **Two named limits instead of one.** `COMMIT_LIMITS = { budgetMs: 175_000, timeoutMs: 180_000 }`
   and `STOP_LIMITS = { budgetMs: 85_000, timeoutMs: 90_000 }`, both exported
   from `scripts/mutation-step.mjs`. `check.mjs` keeps `COMMIT_LIMITS`;
   `stop-mutation.mjs` switches to `STOP_LIMITS`, including its message. The
   budget stays 5 s under the outer limit, as today. The maintainer chose 180 s
   on 2026-12-23 over 150 s (too little margin under load) and 240 s (too long a
   wait). Consequence: a change that is too large for the Stop can still be
   committed in one piece up to about 140 mutants on an idle machine.
2. **The Stop stays at 90 s.** The Stop runs at the end of every agent turn and
   inside a 300 s hook limit; its job is to be quick. Its advice to commit part
   of the work becomes reachable, because the commit gate is now larger.
3. **Rationale lives in `SENSORS.md`.** One short paragraph next to the commit
   limits says why the commit gets 180 s: the KofMut cost per mutant, the
   `ControlKeys.kf` measurement, and the Notion tasks that would remove the
   need. This is the versioned record of the measurement; no separate note.

## Milestones

### 1. The commit gate gets 180 s (TDD)

Invoke `tdd-behavior-autonomous-quiet`. The existing tests change with the same
contract, which the plan records here: the commit numbers are the contract that
changes.

- Red: in `test/sensors/check.test.mjs`, change the expectations of the three
  `--since HEAD` tests (lines 619, 638, 653 and their assertions at 632, 648,
  665) to `budgetMs: 175000` and `within 180 s`. In the test at line 638, move
  the out-of-budget report to `durationMs: 175012` and keep a second report at
  `durationMs: 95000` under `--since HEAD` that must now fail only as
  `KofMut incomplete; quality not approved`, because 95000 is past the old
  budget and under the new one. That report is the one a wrong value (still
  85000) would turn into `scope-too-large`. Rename the tests from "85 s" to
  "175 s" so the names say what they check. Expected red: the received config
  shows `budgetMs: 85000` and the messages say `90 s`. Record the observed
  failure in Progress.
- Green: set `COMMIT_LIMITS` to `{ budgetMs: 175_000, timeoutMs: 180_000 }`.
- Commands: `node --test test/sensors/check.test.mjs`, then
  `npm run test:sensors`.
- Acceptance: the three tests pass. `npm run test:sensors` fails in the Stop
  tests if the Stop also reads the new numbers; that failure is expected and
  settled in milestone 2, so do not commit between milestones 1 and 2.

### 2. The Stop keeps 90 s (TDD)

- Red: in `test/sensors/stop-hook.test.mjs`, add one test that runs the Stop's
  mutation on one production file with a stub KofMut that records the config it
  receives (reuse the stub helpers already in that file, or the
  `received-config.json` approach from `check.test.mjs:615-617` if the Stop
  tests have no equivalent) and asserts `budgetMs: 85000`. Add one assertion to
  an existing out-of-budget Stop test that its output contains
  `within the 90 s the Stop gives it`. With milestone 1 applied, both fail
  because the Stop reads `COMMIT_LIMITS` (175000 and 180 s). Record the
  observed failure.
- Green: add `STOP_LIMITS` in `scripts/mutation-step.mjs` and use it in
  `scripts/stop-mutation.mjs` at lines 31 and 47.
- Commands: `node --test test/sensors/stop-hook.test.mjs`, then
  `npm run test:sensors` and `npm run types:tooling`.
- Acceptance: all sensor tests pass; `grep -n COMMIT_LIMITS scripts/stop-mutation.mjs`
  finds nothing.

### 3. Real proof on `ControlKeys.kf`

- With nothing else heavy running, record `uptime`, then make a temporary
  change to `src/main/kof/sifuture/ControlKeys.kf` that does not change
  behavior and that `git diff` reports, such as one blank line added between two
  methods. `git add` it, then run `time npm run check -- --since HEAD` and keep
  the output in `.agent/tmp/mutation-commit-limit/controlkeys.log`.
- Expected: the `mutation` line is `PASS`, the KofMut report is `complete` with
  every candidate killed (about 74 candidates, the whole file), and the
  mutation step takes under 180 s. Record the load average, the candidate
  counts, KofMut's `durationMs` and the wall time in Progress.
- Restore the file and the index with `git restore --staged --worktree src/main/kof/sifuture/ControlKeys.kf`
  and confirm `git status --porcelain` shows only this work.
- If it does not pass within 180 s on an idle machine, stop and report the
  numbers; do not raise the limit on your own.

### 4. Documentation

- `SENSORS.md:102-105`: `budgetMs` 175000, stopped after 180 s, and the new
  message. Add the paragraph of decision 3 right after that list, in at most
  about six lines, with the `ControlKeys.kf` numbers from this plan and from
  milestone 3. Keep `SENSORS.md:171` (the Stop, 90 s) unchanged and make sure
  the two numbers cannot be confused: the commit paragraph names the pre-commit
  hook, the Stop paragraph names the Stop.
- `docs/desenvolvimento.md:185` and `docs/desenvolvimento.pt_BR.md:177`: 180 s
  for the commit. Lines 233 and 223 (the Stop) stay at 90 s and 85 s.
- `.agent/README.md`: no change unless a sentence there names the commit's 90 s;
  check with `grep -n '90 s' .agent/README.md` (the Luna bullet describes what
  happened in delivery 3 and stays as it is).
- Command: `npm run docs:sensor`.

## Progress

- [x] Milestone 1: commit gate at 180 s. Red as expected: the `--since HEAD`
  budget test received `budgetMs: 85000` instead of 175000; the out-of-budget
  report at 175012 ms and the outer-limit stop both said `within 90 s` instead
  of `within 180 s`. The new 95000 ms report under `--since HEAD` is the one a
  stale 85000 budget would turn into `scope-too-large`. Green after raising
  `COMMIT_LIMITS`: `node --test test/sensors/check.test.mjs` 42 pass; as
  predicted, `npm run test:sensors` then failed only in the Stop's
  out-of-budget test (85000 ms no longer reached the budget).
- [x] Milestone 2: Stop kept at 90 s. The Stop tests had no config recorder,
  so their stub KofMut now writes the config it receives to
  `received-config.json`. Red as expected: the new test received
  `{ budgetMs: 175000 }` instead of `{ budgetMs: 85000 }`, and the
  out-of-budget test lost its `scope-too-large` finding. Green with
  `STOP_LIMITS` in `scripts/stop-mutation.mjs`: `npm run test:sensors` 168
  pass, `npm run types:tooling` exit 0, `grep -n COMMIT_LIMITS
  scripts/stop-mutation.mjs` finds nothing.
- [x] Milestone 3: real proof on `ControlKeys.kf`. One blank line added after
  the constructor, staged, `time npm run check -- --since HEAD`. Load average
  before the run: 2.33 (falling from the sensor tests just run; 1 min / 5 min /
  15 min 2.33, 6.42, 4.53). Result: `mutation PASS`, `CHECK: PASS`, KofMut
  `complete` with candidates=74 killed=74 survived=0 timeout=0 pending=0,
  `durationMs` 162706, wall time of the whole check 3m28s. The margin under the
  175 s budget is about 12 s. File and index restored; `git status --porcelain`
  showed only this work.
- [x] Milestone 4: documentation. `SENSORS.md` commit list at 175000/180 s with
  the rationale paragraph after it; `docs/desenvolvimento.md` and
  `docs/desenvolvimento.pt_BR.md` say 180 s for the commit; the Stop lines stay
  at 90 s and 85 s. `.agent/README.md` unchanged: its only `90 s` is the Luna
  bullet about delivery 3. `npm run docs:sensor` PASS.
- [x] Final validation, after the last change:
  1. `npm run test:sensors`: exit 0, 168 pass, 0 fail.
  2. `npm run types:tooling`: exit 0.
  3. `npm run check:task`: `CHECK:TASK: PASS`; mutation SKIP against `main`.
  4. `bash tests/ci-contract.sh`: exit 127 first (`rg: command not found`);
     rerun with `.agent/tmp/bin` (which holds `rg` and `yq`) prepended to
     PATH: exit 0.
  5. `git diff main --stat -- src/ kof-mut.json ranking-worker/`: empty.
  6. Success items: commit 175000/180 s, shown by the three `--since HEAD`
     tests in `test/sensors/check.test.mjs` and by milestone 3 (a 162.7 s
     complete run, past the old 85 s budget); Stop 85000/90 s, shown by
     "the Stop gives KofMut an 85 s budget in a copy of kof-mut.json" and the
     `within the 90 s the Stop gives it` assertion; no limit without
     `--since`, shown by the unchanged assertions that `check` alone passes
     `kof-mut.json` and waits for a slow KofMut; 25 files unchanged, shown by
     the unchanged 25/26-file tests in both suites; `ControlKeys.kf` within
     180 s, shown by milestone 3. No item lacks evidence.

## Validation

Run in this order after the last change, and record each command with its
result in Progress:

1. `npm run test:sensors` passes.
2. `npm run types:tooling` passes.
3. `npm run check:task` passes. It changes no `.kf` file, so mutation reports
   SKIP or PASS against `main`.
4. `bash tests/ci-contract.sh` passes. If `rg` or `yq` is missing from PATH,
   rerun with the directory that has them prepended, as earlier plans did, and
   record that.
5. `git diff main --stat -- src/ kof-mut.json ranking-worker/` is empty.
6. Recheck each success item of "Purpose and success" against the final
   workspace, separately from the tests: the expectation (commit 175000/180 s,
   Stop 85000/90 s, no limit without `--since`, 25 files unchanged) against this
   plan's decisions, and the proof (which test or command shows it, and its
   observed result). Record any item left without evidence before delivering.

Commit the work with the commit-the-changes skill; the pre-commit hook itself
exercises the new limit. Commit this ExecPlan with Progress filled in; the pull
request removes it.
