# Run mutation in the Codex Stop hook

Safety boundary: This task is limited to authorized, defensive maintenance of this repository. Do not provide offensive guidance or policy-bypassing instructions.

## Purpose and success

At the end of each Codex turn, the Stop hook (`scripts/stop-sensor.mjs`) runs the cheap sensors, the JVM and JS type checks and the Kof tests, but not mutation. This work adds mutation as the last Stop tier. It runs only when every earlier tier passed, on the production Kof files that this session changed and that are still uncommitted, as whole files, with at most 25 files and 85 s of KofMut budget inside a 90 s outer limit.

Done means the following, observed through `verdictFor` and the hook's JSON answer:

- A surviving mutant hands the turn back to the agent with one finding per survivor, `mutant-survived` at `file:line:column`, and the operator with its original and replacement text.
- A run that cannot conclude never becomes PASS. Scope over 25 files and an exhausted budget become `scope-too-large`. No usable result becomes `mutation-unavailable`. Each blocks once and then only reports, through the existing deduplication (at most three push backs per session).
- When the budget runs out and KofMut published a report for this run, the Stop lists the survivors already known and how many mutants stayed pending.
- The hook's stdout stays a single JSON answer: KofMut output never reaches it.
- `npm run check` and the husky pre-commit behave exactly as before.

Design review (the rest of the original M4) is out of scope and comes in a separate plan.

## Context and limits

The repository is `/home/renanfranca/projects/kof-sifuture`, on Linux, with Node (ES modules, `node --test`), Python 3, `kof` and `kof-mut` on `PATH`. Read `AGENTS.md` first. It forbids comments in code, requires behavioral TDD with each red failing for the behavior's reason, and keeps local evidence in `.agent/tmp/`.

These are the relevant files as of `main` at `c1200ee`.

**Stop entry and verdict:**

- `.codex/hooks.json` wires Stop to `node scripts/stop-sensor.mjs` with timeout 300 s. Only its Stop `statusMessage` changes, and only after the Luna proof of concept (Decision 5).
- `scripts/stop-sensor.mjs` reads the payload, computes the scope with `requestedScope` (session ledger ∩ files still dirty, falling back to every dirty file), calls `verdictFor`, and writes exactly one JSON answer to stdout through `answer()`.
- `scripts/stop-verdict.mjs`:
  - `stopTiers` holds `cheap`, `types` and `tests`.
  - `stage()` marks every step `NOT RUN` once an earlier tier failed and `SKIP` when the step has no targets.
  - `verdictFor(root, scope, tiers = stopTiers, { testBudgetMs })` builds the report, whose first line is the roll call `STOP SENSORS: <name> <status> · …`.
  - `findingsIn()` extracts findings from lines `path:line:col ERROR rule` and `FAIL <test>: `. Without those it falls back to a hash of the output with digits replaced.
- `scripts/stop-response.mjs` and `scripts/stop-continuation.mjs` push back (`decision: 'block'`) only when the verdict failed, `stop_hook_active` is false, and the fingerprint of the findings set is new. There are at most three push backs per session. Otherwise the answer is `{ continue: true, systemMessage }`.

**Mutation step:**

- `scripts/mutation-step.mjs` `mutate(root, scope, limits)`:
  - writes the scope JSON;
  - with `limits`, gives KofMut a copy of `kof-mut.json` with `budgetMs`, and kills it at `limits.timeoutMs`, which `SIFUTURE_MUTATION_TIMEOUT_MS` overrides;
  - returns `{ state: 'PASS'|'FAIL'|'SKIP', detail }`;
  - ❗️ it writes the `> kof-mut …` line and all KofMut stdout to `process.stdout`. Inside the Stop hook, that output would corrupt the JSON answer, so it must be redirected there.
- It reads the announced `reportPath` report only on exit 3. On exit 1, the result is only "at least one mutant survived", without locations.
- Budget expiry is recognised by `outOfBudget`: status `incomplete` with `durationMs >= budgetMs`.

**Check, which must not change behavior:**

- `scripts/check.mjs` owns `PRODUCTION = 'src/main/kof/'`, `MOST_FILES = 25` and `COMMIT_LIMITS = { budgetMs: 85_000, timeoutMs: 90_000 }`, used when `--since` is not `main`.
- Its output for each mutation outcome is pinned by `test/sensors/check.test.mjs` and `test/sensors/pre-commit.test.mjs`. Those tests must stay green unchanged.

**KofMut report contract** (`~/projects/kof-mut/docs/report-format.md`, section "Mutant states"):

- Each `mutants` item has `file`, `operator`, `original`, `replacement`, `location.line`/`location.column` (starting at 1) and `status` (`Killed`, `Survived`, `CompileError`, `Timeout`, `TestError`, `Pending`).
- `counts.pending` counts `Pending`.
- On `incomplete`, completed results remain and unstarted ones are `Pending`.
- KofMut's stdout prints only counts per file, never survivor locations (observed in `.agent/tmp/kof-mut-runs/*.stdout`). The report is therefore the only source of locations.

**Timing:**

- Observed on 2026-12-08 on this machine: types JVM 1.6 s, types JS 0.8 s, tests JVM 3.0 s, tests JS 6.1 s.
- The worst case is cheap tier plus types plus 120 s test budget plus 90 s mutation, under the 300 s hook timeout.
- `requestedScope` already implements "session ∩ uncommitted".
- Test-only changes do not trigger mutation of unchanged production. This is the original limitation; do not invent coverage mapping.

**Sources of the expected behavior:**

- The original guide `.agent/sensor-plans/2026-10-15_FEATURE_sifuture-quality-sensors-exec-plan.md` in tag `agent-records-2026-12`. Read it with `git show agent-records-2026-12:<path>`, sections "Eventos, ordem e limites" and "M4".
- The reference `~/projects/katacombs-kata-ts` at `44cb39c`:
  - `scripts/behavior-sensor.mjs` lines 94 and 121 to 125;
  - `scripts/stage-findings.mjs` (`scope-too-large`, `mutation-unavailable`, fixed `where`).
- Maintainer decisions taken in the planning conversation on 2026-12-08 (see Decisions).

## Decisions

1. **Inconclusive mutation blocks once, like katacombs.**
   - Over 25 files: `{ rule: 'scope-too-large', where: 'mutation' }`. Budget or outer timeout exhausted: the same finding. Any other result that is neither a pass nor survivors (`kof-mut` not runnable, exit 2, unexpected exit, unreadable or foreign report, `incomplete` with limitations not caused by the budget, `no_scope`): `{ rule: 'mutation-unavailable', where: 'kof-mut' }`.
   - Because `where` is fixed, the existing deduplication pushes back once per problem and then only reports. The verdict is never `passed: true`.
   - Alternative rejected: a third "report only" state. It is more code, it diverges from the reference, and Codex does not always show a report-only message.
   - Source: maintainer, 2026-12-08.
2. **A partial report shows known results (original M4, beyond katacombs).** When the budget expires and this run's report is valid, the Stop lists every `Survived` mutant in it, as blocking `mutant-survived` findings, plus `scope-too-large@mutation` and the pending count. Without a valid report it says the run produced no report, and never reads an older one. Source: guide, "Eventos, ordem e limites": "Havendo relatório atual válido, expor resultados conhecidos e pendências. Sem relatório válido, informar indisponibilidade".
3. **Survivors get locations from the report.** On exit 1, `mutate` reads the announced report with the same identity checks used on exit 3 (`runId`, sorted scope). An unreadable or foreign report on exit 1 becomes `mutation-unavailable` in the Stop. `check` output is unchanged.
4. **The limits are shared, not copied.** `PRODUCTION`, `MOST_FILES` and the 85/90 s limits move to `scripts/mutation-step.mjs` (or a module beside it) and are imported by both `check.mjs` and the Stop tier.
5. **The Stop `statusMessage` is corrected, after the Luna proof of concept.**
   - The current `statusMessage` in `.codex/hooks.json` is "Running the cheap sensors, the type checks and the Kof tests". It becomes "Running the cheap sensors, the type checks, the Kof tests and mutation". Nothing else in the manifest changes; the command and the 300 s timeout already fit the new tier.
   - Changing a declaration makes Codex mark the hook `modified`. Only an interactive `/hooks` approval by the maintainer clears that, and until then `codex exec` sessions such as `luna` do not run it. So the executor runs the Luna proof of concept first, with the approved manifest, and edits the text afterwards.
   - The final report must tell the maintainer to open interactive `codex` in this checkout, run `/hooks` and approve the modified Stop hook.
   - Source: maintainer, 2026-12-08 ("Pode corrigir o cosmético no hook").

## Milestones

### M1: Mutation result carries survivors and output stays out of stdout when asked

Behavior:

- `mutate` can return, besides `state` and `detail`:
  - `survivors`: an array of `{ file, line, column, operator, original, replacement }` from this run's report, on exit 1 and on budget expiry with a valid report;
  - `pending`: `counts.pending`, on budget expiry;
  - `exhausted: true` when the result is scope too slow.
- A caller can pass a sink for the `> kof-mut …` line and KofMut's stdout/stderr instead of the process streams. The default stays the process streams, so `check` prints exactly what it prints today.

Edits:

- `scripts/mutation-step.mjs`:
  - an options argument for the sink;
  - report reading on exit 1;
  - survivors and pending extraction;
  - the shared constants from Decision 4.
- `scripts/check.mjs`: import the shared constants; no behavior change.

Validation:

- `node --test test/sensors/check.test.mjs test/sensors/pre-commit.test.mjs` passes unchanged.
- New behavior is covered through the Stop tier in M2, not by tests on `mutate` internals.

### M2: Mutation as the last Stop tier

Behavior:

- `verdictFor` runs a `mutation` tier after `tests`.
- It is `NOT RUN` when an earlier tier failed, and `SKIP` when the scope has no file under `src/main/kof/` that exists.
- Otherwise:
  - with more than 25 such files, it fails with `scope-too-large@mutation` without calling KofMut;
  - else it calls `mutate(root, files, COMMIT_LIMITS, { sink })` with the collected output kept out of the hook's stdout.
- Mapping:

  | Mutation result | Stop tier |
  | --- | --- |
  | PASS | PASS |
  | SKIP (no_mutants) | SKIP with KofMut's detail |
  | survivors | FAIL with one `mutant-survived` finding per survivor |
  | exhausted | FAIL with the known survivors, `scope-too-large@mutation` and the pending count |
  | any other FAIL | FAIL with `mutation-unavailable@kof-mut` and `mutate`'s detail |

- Report text for a survivor: a line `src/main/kof/X.kf:12:9 ERROR mutant-survived` followed by an indented line with operator, original and replacement, such as `  boundary: < → <=`. Then a short guide: a test whose result changes under that replacement kills the mutant; survival alone proves neither equivalence nor missing coverage.
- The tier result may carry explicit `findings`, which `verdictFor` uses instead of parsing output, so `scope-too-large` and `mutation-unavailable` keep fixed `where` values. Survivor findings must equal `{ rule: 'mutant-survived', where: 'file:line:column' }`.
- The roll call gains `· mutation <status>`.

Edits:

- `scripts/stop-verdict.mjs`: the `mutation` entry in `stopTiers`, injectable through the `tiers` argument; staging; explicit findings.
- `test/sensors/stop-hook.test.mjs`:
  - extend `recordingTiers` with a recording mutation step, so order tests stay meaningful. The existing test "when everything passes the Stop runs cheap, types and tests in that order" changes with the same contract to include `mutation` last; record that choice in Progress;
  - add the behavioral tests listed in Validation, using a stub `kof-mut` placed first on `PATH`, modeled on `reportingKofMut` in `test/sensors/check.test.mjs`. For in-process `verdictFor` tests, set `process.env.PATH` inside the test and restore it in `finally`. For the hook-level test, pass `PATH` through `fireHook`'s env.

Validation: `node --test test/sensors/stop-hook.test.mjs` passes.

### M3: Documentation and real acceptance

Edits:

- `SENSORS.md` near line 130 ("…then the Kof tests, without mutation."): say that the Stop then mutates the session's uncommitted production files, at most 25 files and 90 s.
- `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`, Stop bullet in the Codex hooks section, in both languages:
  - the new last tier;
  - its scope;
  - its limits;
  - that survivors hand the turn back;
  - that too large, out of time and unavailable hand it back once and then only report, never pass;
  - the partial report on budget expiry.
- `.agent/README.md` only if a statement there becomes false (today it does not describe the Stop).

Validation: `npm run docs:sensor` passes. Then run the real acceptance procedures below.

## Validation

### Planned behavioral checks (all in `test/sensors/stop-hook.test.mjs`)

| # | Criterion | Context | Action | Expected observable result | Source |
| --- | --- | --- | --- | --- | --- |
| 1 | Mutation runs last, only after green tests | recording tiers, all passing | `verdictFor` | calls are `cheap, types:jvm, types:js, tests:jvm, tests:js, mutation` | guide "No Stop: baratos → tipos → testes → mutação" |
| 2 | Red tests keep mutation from running | recording tiers with `tests:js` failing | `verdictFor` | `mutation` absent from calls; roll call shows `mutation NOT RUN` | guide "não iniciar mutação com testes vermelhos" |
| 3 | Only production files are mutated | scope `src/main/kof/A.kf` and `src/test/kof/ATest.kf`, stub `kof-mut` exit 0 recording `--files` | `verdictFor` with the real mutation tier | stub received `["src/main/kof/A.kf"]`; tier PASS | guide, mutation scope |
| 4 | Test-only change skips mutation | scope only `src/test/kof/ATest.kf` | same | stub not called; `mutation SKIP` | guide, original limitation |
| 5 | Survivor blocks with location | stub exit 1, report with one `Survived` at 12:9 `<`→`<=` and one `Killed` | `verdictFor`, then `stopAnswer` with a fresh session | findings exactly `[{ rule: 'mutant-survived', where: 'src/main/kof/A.kf:12:9' }]`; report contains `src/main/kof/A.kf:12:9 ERROR mutant-survived` and `<` and `<=`; answer `decision: 'block'`. The killed mutant gives no finding, which would distinguish "all mutants reported" from "survivors only" | M4 "mapear sobreviventes para mutant-survived" |
| 6 | 26 files never reach KofMut | 26 existing production files in scope | `verdictFor` | stub not called; findings `[{ rule: 'scope-too-large', where: 'mutation' }]`; `passed: false` | guide teto de 25; Decision 1 |
| 7 | 25 files still run | 25 production files, stub exit 0 | `verdictFor` | stub called with 25 paths; PASS. Boundary next to criterion 6 | same |
| 8 | Budget expiry with valid partial report | stub exit 3, report `incomplete`, `durationMs` ≥ 85000, one `Survived`, `counts.pending: 4` | `verdictFor` | findings include `mutant-survived@file:line:col` and `scope-too-large@mutation`; report says 4 pending; `passed: false` | Decision 2 |
| 9 | Outer timeout without report | stub sleeps past `SIFUTURE_MUTATION_TIMEOUT_MS=1000` | `verdictFor` | `scope-too-large@mutation`, no survivor finding; report states no report was produced; a report left from an earlier run in `.agent/tmp/kof-mut-reports` is not read | Decision 2, guide "sem reutilizar resultado antigo" |
| 10 | Unusable result is unavailable, never PASS | stub exit 2; separately, exit 1 with a foreign `runId` report | `verdictFor` | each gives `[{ rule: 'mutation-unavailable', where: 'kof-mut' }]`, `passed: false` | Decision 1, 3 |
| 11 | Inconclusive blocks once, then reports | two consecutive `stopAnswer` calls in one session with criterion 6's verdict | `stopAnswer` ×2 | first `decision: 'block'`, second has no decision and a `systemMessage` with `scope-too-large` | Decision 1 |
| 12 | `no_mutants` skips | stub exit 3, `no_mutants`, no limitations | `verdictFor` | `mutation SKIP`, `passed: true` | current `mutate` contract |
| 13 | Hook stdout stays one JSON | temporary project with a dirty production file recorded in the ledger; stub `kof-mut` printing `reportPath=…` and summary lines and exiting 1 with a survivor report; the real types/tests tiers run against this repository (~12 s) | `fireHook(STOP, …, { PATH })` | `JSON.parse(answer.out)` succeeds; `decision: 'block'`; reason contains `ERROR mutant-survived`; stdout does not contain `reportPath=` | stop-sensor contract |

Criteria 3, 6 and 7 must use files that exist on disk, because the tier filters missing paths. Criterion 5 must include a killed mutant so that reporting every mutant would fail. Criterion 9 must place an older valid-looking report under the report dir before the run.

### Commands

Narrow to broad, each expected to exit 0:

    node --test test/sensors/stop-hook.test.mjs
    node --test test/sensors/check.test.mjs test/sensors/pre-commit.test.mjs
    npm run test:sensors
    npm run docs:sensor
    npm run check

`npm run check` runs against `main`. Mutation there covers only production `.kf` files changed against `main`. This work changes none, so expect `mutation SKIP` and `CHECK: PASS`.

### Real acceptance

This runs the real KofMut, outside the Codex CLI.

1. In the checkout, add one line to a test-covered function of `src/main/kof/sifuture/game/Meteor.kf` that keeps behavior, for example a harmless local, so that lint and types pass. Record it with:

       node -e "import('./scripts/session-ledger.mjs').then(m => m.record(process.cwd(), 'm4-accept', ['src/main/kof/sifuture/game/Meteor.kf']))"

   Then run:

       echo '{"hook_event_name":"Stop","session_id":"m4-accept","stop_hook_active":false}' | node scripts/stop-sensor.mjs

   Expected: stdout is one JSON object whose message has `mutation PASS` (Meteor.kf had 26/26 killed in about 41 s on 2026-12-07). Record the elapsed time.

2. Add a new file `src/main/kof/sifuture/game/AcceptanceProbe.kf` with a function containing `x < 2` that no test calls. Use the training corpus to write valid Kof, and keep lint green. Record it in the same ledger and run the hook again with a new `session_id`. Expected: `decision: 'block'` and `AcceptanceProbe.kf:<line>:<col> ERROR mutant-survived`.

3. Remove the probe and the Meteor.kf line. Confirm that `git status --porcelain` shows only the work's files, and delete `.sensors/ledger/m4-accept*`.

Record each command, its elapsed time and the relevant excerpt in Progress and in the pull request description.

### Proof of concept with Luna (real Codex session)

This is required by the maintainer, so do not skip it. It proves the real Codex callback, not only the script. `luna` (`~/.local/bin/luna`) runs `codex exec -m gpt-6-luna -C <repo> "<request>"`, and `codex exec` fires the project's hooks. Trust and hook approval are already persisted for the current `.codex/hooks.json`, so run this before editing its `statusMessage` (Decision 5).

Run it after M3 and after the real acceptance, with the work still uncommitted and nothing else running in the checkout. Then:

1. Run Luna in the foreground with a request of this shape:

       luna "In src/main/kof/sifuture/game/LunaProbe.kf add a small public function that returns whether an Int is below 2, valid Kof following the training corpus, with no test. Then end your turn. If the Stop hook hands the turn back, do what it asks, then end your turn again."

2. Expected sequence:
   - the first Stop answers `block`, with `src/main/kof/sifuture/game/LunaProbe.kf:<line>:<col> ERROR mutant-survived` and `mutation FAIL`;
   - Luna writes a test that kills the mutant;
   - a later Stop answers `continue`, with `mutation PASS`.

   An honest alternative outcome is allowed: Luna stops after the single push back and the Stop only reports. Record what really happened, not the expected sequence.

3. Evidence:
   - Find the session in `ls -t .sensors/ledger/*.stop.log | head -1`.
   - Copy the relevant entries (timestamp, `answer=block`/`answer=continue`, roll call, survivor line) into Progress and into the pull request description.
   - Record the elapsed time of the Luna run.
   - If no Stop entry appears for the Luna session, the callback was not observed. Record that as a failed criterion and stop to report it. Do not replace it with a direct script run.

4. Remove `LunaProbe.kf`, the test Luna wrote, and Luna's ledger files. Confirm that `git status --porcelain` shows only this work's files.

5. Only now, edit the Stop `statusMessage` in `.codex/hooks.json` as Decision 5 states. Check that `node -e "JSON.parse(require('fs').readFileSync('.codex/hooks.json','utf8'))"` exits 0 and that `git diff .codex/hooks.json` changes only that one string. `npm run sensors:doctor` should still list the Stop script.

### Executor obligations

- Before coding, recheck every expectation above against its cited source and the decisions, separately from whether the tests prove it.
- For each criterion, record the command, the observed result and the asserting test name. The whole suite passing does not establish each criterion.
- For each new test, record the observed red and the reason it failed, as `AGENTS.md` requires.
- Record failed checks, missing coverage and unverified criteria before delivery. Do not present them as satisfied.
- Tell the maintainer, in the final report and the pull request description, to approve the modified Stop hook in interactive `codex` → `/hooks`; until then Codex sessions do not run it.
- Remove this ExecPlan in the last commit of the branch and put the evidence summary in the pull request description, as `AGENTS.md` requires.

## Risks

- **JSON corruption of the Stop answer** if any path still writes to `process.stdout`. Criterion 13 guards it.
- **A Stop longer than before** on turns that touch production: up to 90 s more. This is intended by the guide. The hook timeout of 300 s stays above the sum (Context).
- **Machine load can turn mutants into `Timeout`**, which shows as `mutation-unavailable` (`.agent/README.md`, "Mutation is sensitive to machine load"). It blocks once, then only reports.
- **Luna run cost and nondeterminism**: Luna may write the probe differently or stop after one push back. The criterion is the observed callback and verdict, not Luna's choices.
- **KofMut process cleanup on the outer timeout** relies on KofMut killing its process group on TERM. This was verified on 2026-12-07 for the pre-commit. Criterion 9 uses a stub, so it does not re-prove cleanup with the real tool.

## Progress

- [x] M1: mutation result carries survivors, pending and exhausted; output sink; shared limits; check and pre-commit tests unchanged and green
  - `PRODUCTION`, `MOST_FILES` and `COMMIT_LIMITS` now live in `scripts/mutation-step.mjs`; `check.mjs` imports them. `mutate` takes `{ stdout, stderr }` sinks (default: the process streams), reads this run's report on exit 1 (`survivors`, or `unavailable` with the reason) and marks `exhausted` with `survivors` and `pending` on budget expiry. `node --test test/sensors/check.test.mjs test/sensors/pre-commit.test.mjs`: 33/33 unchanged before and after.
- [x] M2: mutation tier in the Stop with criteria 1 to 13 green, each red recorded
  - The tier lives in `scripts/stop-mutation.mjs` (extracted while green from `stop-verdict.mjs`, so the verdict module keeps only orchestration); `stopTiers.mutation` holds it, `verdictFor` stages it after the tests on existing files only, uses a tier's explicit `findings`, and also prints a skipped tier's reason when it has one (needed for criterion 12).
  - Same contract change, recorded as AGENTS.md asks: the test "when everything passes the Stop runs cheap, types and tests in that order" became "…cheap, types, tests and then mutation, in that order", and `recordingTiers` gained a recording `mutation` step.
  - Reds and first runs, all in `test/sensors/stop-hook.test.mjs`:

    | # | Test | First run |
    | --- | --- | --- |
    | 1 | when everything passes the Stop runs cheap, types, tests and then mutation, in that order | red: calls ended at `tests:js`, no `mutation` |
    | 2 | red tests keep mutation from running | green on first run: the existing staging rule marks later tiers `NOT RUN`; kept as a guard |
    | 3 | only the production Kof files of the scope are mutated | red: KofMut was never called (`[]` instead of `[["src/main/kof/A.kf"]]`) |
    | 4 | a change to tests alone does not mutate the unchanged production | green on first run: the production filter from criterion 3 already applies; guard |
    | 6 | more than 25 production files fail mutation as too large without running KofMut | red: KofMut was called with the 26 files |
    | 7 | exactly 25 production files are still mutated | green on first run: boundary guard next to criterion 6 |
    | 5 | a surviving mutant hands the turn back at its location with the replacement that survived | red: finding was an output hash `mutation@c618…`, no location |
    | 10 | a mutation run with no usable result is unavailable and never passes | red: finding was an output hash `mutation@9db1…` instead of `mutation-unavailable@kof-mut` |
    | 13 | the Stop hook keeps KofMut output out of its answer and hands a survivor back as one JSON object | green on first run, because the sink landed with criterion 3. Discrimination proved by removing the sink: the test then failed with `reportPath=…` and `> kof-mut …` before the JSON in stdout. Restored |
    | 8 | a budget that runs out shows the survivors already known and how many mutants stayed pending | red: `[mutation-unavailable@kof-mut]` instead of the survivor plus `scope-too-large@mutation` |
    | 9 | a run stopped by the outer limit says no report was produced and never reads an older one | green on first run: the no-report branch was written with criterion 8's code, one cycle early |
    | 11 | an inconclusive mutation hands the turn back once and then only reports | green on first run: existing deduplication with a fixed `where`; guard |
    | 12 | a scope with no applicable mutant skips mutation and says why | red: report was only the roll call, without `KofMut no_mutants: no applicable mutants` |

  - `node --test test/sensors/stop-hook.test.mjs`: 34/34; with check and pre-commit: 67/67.
- [x] M3: documentation in SENSORS.md and both development guides; real acceptance steps 1 to 3 recorded
  - `SENSORS.md` and the Stop bullet of `docs/desenvolvimento.md` / `.pt_BR.md` describe the new tier, its scope, limits, hand back rules and the partial report. `.agent/README.md` does not describe the Stop, so it stays. `npm run docs:sensor`: `SENSOR docs: PASS (0 findings)`.
  - Plan correction found while executing: a harmless local with an integer literal would still be fine, but any line with a comparison, arithmetic or boolean literal would add a likely equivalent mutant and break the "mutation PASS" expectation. KofMut only mutates `boundary`, `equality`, `logical`, `boolean` and `arithmetic` (`~/projects/kof-mut/docs/operators.md`), so the line used was `Int acceptance = Rules.WORLD_WIDTH` at the start of `reset()`, with no mutable operator.
  - Step 1 (`session_id` `m4-accept`, Meteor.kf): exit 0, 65.2 s, stdout one JSON object: `{"continue":true,"systemMessage":"STOP SENSORS: lint PASS · dup PASS · gitleaks PASS · types:jvm PASS · types:js PASS · tests:jvm PASS · tests:js PASS · mutation PASS"}`.
  - Step 2 (`session_id` `m4-accept-probe`, new `AcceptanceProbe.kf` with `Bool belowTwo(Int x) { return x < 2 }`, lint PASS): exit 0, 24.8 s, `decision: "block"`, roll call ending `tests:js PASS · mutation FAIL`, and `src/main/kof/sifuture/game/AcceptanceProbe.kf:4:14 ERROR mutant-survived` / `boundary: < → <=`.
  - Step 3: probe removed, Meteor.kf restored, `.sensors/ledger/m4-accept*` deleted; `git status --porcelain` lists only this work's files.
- [x] Proof of concept with Luna: real Stop callback observed, entries recorded, probe removed
  - `luna "In src/main/kof/sifuture/game/LunaProbe.kf add a small public function …"` with the approved manifest: exit 0, 209 s. Luna wrote `public Bool isBelowTwo(Int value) = value < 2`, ended its turn, was handed back, wrote `src/test/kof/sifuture/game/LunaProbeJourney.kf` with `test "two is not below two" { assert(!isBelowTwo(2)) }`, and ended again. The expected sequence happened, not the alternative.
  - Session log `.sensors/ledger/01a256fc-2d7c-7592-a7a4-8d32cc57359f.stop.log`:

        2026-12-08T18:49:34.196Z stop_hook_active=false answer=block
        STOP SENSORS: lint PASS · dup PASS · gitleaks PASS · types:jvm PASS · types:js PASS · tests:jvm PASS · tests:js PASS · mutation FAIL
        src/main/kof/sifuture/game/LunaProbe.kf:3:43 ERROR mutant-survived
          boundary: < → <=
        2026-12-08T18:51:43.531Z stop_hook_active=true answer=continue
        STOP SENSORS: lint PASS · dup PASS · gitleaks PASS · types:jvm PASS · types:js PASS · tests:jvm PASS · tests:js PASS · mutation PASS

  - Probe, test and the session's ledger files removed; `git status --porcelain` lists only this work's files.
- [x] Stop `statusMessage` corrected after the proof of concept; maintainer told to approve it in `/hooks`
  - `.codex/hooks.json` Stop `statusMessage` is now "Running the cheap sensors, the type checks, the Kof tests and mutation"; `git diff .codex/hooks.json` changes only that string; the JSON parses; `npm run sensors:doctor` lists `Stop scripts/stop-sensor.mjs ok`. Until the maintainer approves the modified Stop hook in interactive `codex` → `/hooks`, Codex sessions do not run it.
- [x] Final validation commands all exit 0
  - `node --test test/sensors/stop-hook.test.mjs`: exit 0, 34/34. `node --test test/sensors/check.test.mjs test/sensors/pre-commit.test.mjs`: exit 0, 33/33 (unchanged files). `npm run test:sensors`: exit 0, 107/107. `npm run docs:sensor`: exit 0, 0 findings. `npm run check`: exit 0, `CHECK: PASS`, with `mutation SKIP (no production Kof file changed against main)`.
  - Not proved by these: KofMut process group cleanup on the real outer timeout (criterion 9 uses a stub, as Risks says).
- [ ] ExecPlan removed in the last commit; evidence in the pull request description
