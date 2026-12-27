# Enable KofMut's mutant schemata and show when it turns itself off

## Purpose and success

Mutation is the slowest step of the local gate. KofMut 0.5.0 can compile the
project once with every mutant inside and activate one at a time (mutant
schemata). After this work every KofMut run here uses it, and when KofMut turns
it off, `npm run check`, the pre-commit hook and the Codex Stop say so with the
reason, instead of only being slow:

```text
mutation  PASS (mutantSchemata=disabled: <reason>)
```

## Context and limits

How it works today:

- `kof-mut.json` is the only KofMut configuration. `configWithin` in
  `scripts/mutation-step.mjs` copies the whole file and replaces only
  `budgetMs`, so a new key reaches the pre-commit and the Stop by itself.
- `mutate` in `scripts/mutation-step.mjs` runs KofMut and returns
  `{ state, detail, ... }`. `scripts/check.mjs` prints `state (detail)` in its
  summary. `scripts/stop-mutation.mjs` turns the same result into the Stop
  report, and `isExplained` in `scripts/stop-verdict.mjs` leaves out the output
  of an ordinary `PASS`.
- The Stop decides whether to hand the turn back from `findings` and `passed`.

The contract is the section "Mutant schemata" in
`~/projects/kof-mut/docs/cli.md`. Read it before writing. What matters here:

- After the baseline, stdout has exactly one line: `mutantSchemata=ready` or
  `mutantSchemata=disabled: <reason>`. The reason is always on that line.
- With `warmTestCompiler` also on, schemata goes first. When it is `ready`, the
  warm compiler does not start and prints no line. When it is `disabled`, the
  run falls back to the warm compiler, then to the configured commands.
- This path can only record `Killed`, with `mutant schemata` in the evidence.
  Every other outcome goes through `checkCommand` and `testCommand` as before.
- KofMut before 0.5.0 ignores the key without an error. Here,
  `kof-mut --version` does show whether the installed copy has the feature.

Limits:

- Do not edit `src/`, `tests/`, `COMMIT_LIMITS`, `STOP_LIMITS`, any other key of
  `kof-mut.json`, `~/projects/kof-mut` or `~/projects/kof`. In particular, do
  not rewrite `WorldScene.kf` to avoid the KofMut defect described in Risks.
- Do not open a pull request. Push the branch and report a description text.
- Follow `AGENTS.md`: no explanatory comments in code, one behavior per TDD
  cycle, no hyphens that the language does not require.
- `SENSORS.md`, `docs/desenvolvimento.md` and `.agent/README.md` are in English;
  `docs/desenvolvimento.pt_BR.md` and `.agent/mutation-performance.md` are in
  Brazilian Portuguese.

## Decisions

- **Keep `warmTestCompiler: true`.** It is the fallback when schemata is
  disabled. Removing it would make that case slower.
- **The notice never changes a verdict.** Disabled schemata is slower, not
  wrong. It adds no finding, fails nothing and never hands the turn back.
- **The notice goes on `PASS` and `FAIL`, never on `SKIP`.** Without candidates
  KofMut also prints `disabled: no candidates to evaluate`, and nothing was slow
  there. Decide by the state, not by matching that reason. On `FAIL` it matters
  most when the time ran out.

## Milestones

### 1. Show the notice

Read the line in `scripts/mutation-step.mjs` and carry it in the result of
`mutate` as its own field, apart from the verdict. Parse the captured stdout for
every outcome of a KofMut process that started, including the partial stdout
that `spawnSync` returns when the outer limit stops it. Then show it in
`scripts/check.mjs` and in the Stop (`scripts/stop-mutation.mjs`,
`scripts/stop-verdict.mjs`). In the check, join it to an existing detail with
`; `. In the Stop, print it on its own line in the report.

Acceptance, where `X` is any reason text:

| # | Context and action | Observable result |
| --- | --- | --- |
| 1 | `check`; KofMut prints `disabled: X`, exits 0 | `mutation  PASS (mutantSchemata=disabled: X)`, `CHECK: PASS`, exit 0 |
| 2 | `check`; KofMut prints `ready`, exits 0 | `mutation  PASS` with nothing after it |
| 3 | `check`; `disabled: X` with only untraversed syntax in `limitations` | `PASS (limited: <limitation>; mutantSchemata=disabled: X)`, exit 0 |
| 4 | `check`; `disabled: X` and a survivor, exit 1 | `FAIL (KofMut exit 1: at least one mutant survived; mutantSchemata=disabled: X)`, exit 1 |
| 5 | `check --since HEAD`; KofMut prints `disabled: X`, then outlives the outer limit | `FAIL (scope-too-large: mutation did not finish within 180 s; split this commit; mutantSchemata=disabled: X)` |
| 6 | `check`; `no_mutants` with `disabled: no candidates to evaluate` | `SKIP (KofMut no_mutants: no applicable mutants)`, as today |
| 7 | Stop; everything passes and KofMut prints `disabled: X` | `passed` is true, no `decision`, and `systemMessage` has `mutation PASS` and `mutantSchemata=disabled: X` |
| 8 | Stop; `disabled: X` and a survivor | `findings` is only the `mutant-survived` one, and the report has the notice |

Source of the expectations: the decisions above, the rules in `SENSORS.md`, and
the KofMut line contract.

Tests go in `test/sensors/check.test.mjs` and `test/sensors/stop-hook.test.mjs`,
through the existing helpers (`checkWithKofMutReport`, `runSensorWith`,
`mutatedVerdict`, `stopAnswer`). Let their fake KofMut print an extra stdout
line given by an environment variable. Two traps:

- In 5 the fake must print the line **before** it waits, or the test does not
  prove that the partial output is read. Follow the test "check since HEAD stops
  a KofMut that outlives the outer time limit", with
  `SIFUTURE_MUTATION_TIMEOUT_MS`.
- 2 and 6 pass before any change. After the notice exists, show that each can
  fail: temporarily treat `ready` as a notice for 2 and show the notice on
  `SKIP` for 6, see the expected test fail, and undo it. Record both.

The first red of 1 and of 7 must fail because the notice is missing.

Document the notice in `SENSORS.md`, next to the `limited` example: what it
means, that results stay valid, that it never changes the verdict, that `SKIP`
does not show it, and that KofMut does not announce worker processes that stop
working during the run.

Validate with `npm run test:sensors` (0 failures). Review the design with the
`design-sensor` skill, then run the final validation and commit with the plan.

### 2. Turn the key on and prove it with the real KofMut

Add `"mutantSchemata": true` after `warmTestCompiler` in `kof-mut.json`.

Then prove it in a temporary clone, never in this checkout, with nothing heavy
running. Confirm first that `kof-mut --version` prints 0.5.0 or later.

```bash
root=$PWD
work=$(mktemp -d)
git clone -q "$root" "$work/repo"
ln -s "$root/node_modules" "$work/repo/node_modules"
cp kof-mut.json "$work/repo/kof-mut.json"
cd "$work/repo"
cat > "$work/run.mjs" <<'EOF'
const { mutate } = await import(`${process.cwd()}/scripts/mutation-step.mjs`);
console.log('RESULT', JSON.stringify(mutate(process.cwd(), process.argv.slice(2))));
EOF
node "$work/run.mjs" src/main/kof/sifuture/ControlKeys.kf
node "$work/run.mjs" src/main/kof/sifuture/WorldScene.kf
```

Each run prints one `reportPath=` line with the report to inspect.

| # | Context and action | Observable result |
| --- | --- | --- |
| 9 | `ControlKeys.kf` with the key | stdout has `mutantSchemata=ready` once and no `warmTestCompiler=` line; report `complete`, `counts.candidates` not zero and all `Killed`, at least one with `mutant schemata` in the evidence; `RESULT` is `PASS` without a notice |
| 10 | `WorldScene.kf` with the key | stdout has `mutantSchemata=disabled:` with `WorldScene.kf` and `PARSE041`, then `warmTestCompiler=ready`; `RESULT` carries the notice |
| 11 | `WorldScene.kf` again after setting the key to `false` in the clone | no `mutantSchemata=` line; the list of `id`, `status` and `phase` of every mutant is identical to 10 |

Compare 10 and 11 with
`jq -S '[.mutants[] | {id, status, phase}] | sort_by(.id)'` on both reports and
`diff`. The list must not be empty.

Criterion 10 describes a KofMut defect. If the installed KofMut already fixes
it, the expected line is `mutantSchemata=ready`: record that, take the
`PARSE041` example out of the documentation text, and go on.

Then measure what has no number yet, a mutant that hangs. In the clone, add this
probe and run it with the key on and with it `false`:

```text
src/main/kof/sifuture/ProbeHang.kf
package sifuture

Int probeHang(Int n) {
    var i = 1
    while (i < n) { i = i + i }
    return i
}

src/test/kof/sifuture/ProbeHangJourney.kf
package sifuture

import sifuture.ProbeHang

test "probe hang" {
    assert(probeHang(8) == 8)
}
```

The replacement `i - i` keeps `i` at zero, so the loop never ends. Expect
`Timeout` in both runs, exit 3, and record `durationMs` of that mutant in each.
Different states between the two runs are a failure to report.

Finish with `cd "$root"` and `rm -rf "${work:?}"`, and check that no process
with `kofmut` in its command line is left from these runs.

### 3. Tell the truth in the documentation

- `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`, same content in
  both, a new paragraph after the one about `warmTestCompiler`: what the key
  does; the `ready` and `disabled:` lines and the fallback order; that a mutant
  killed on this path uses neither configured command, so one that only the type
  check would reject can be `Killed` instead of discarded; that each mutant runs
  only the tests that reach it and stops at the first failure; that KofMut
  refuses suites with test hooks (`setup`, `beforeEach` and the others), which
  this project does not use; the need for KofMut 0.5.0 or later. Link to the
  measurement note. Adjust the `warmTestCompiler` paragraph so it says that it
  runs only when schemata is disabled.
- `SENSORS.md`, the paragraph that starts "The pre-commit hook gets 180 s": the
  limits were measured before both keys and did not change. Remove the mention
  of the Notion task "KofMut: medir um protótipo schemata", which is done, and
  the claim that KofMut compiles and runs the whole suite for every mutant,
  which is now true only for mutants that the faster path does not kill.
- `.agent/README.md`, bullet "The installed `kof-mut` is a separate copy":
  `mutantSchemata` needs 0.5.0 or later, which `kof-mut --version` shows.
- `.agent/mutation-performance.md`: a short section `mutantSchemata` in
  Portuguese after the `warmTestCompiler` one, and a title that covers the three
  keys. Use the measurements below, the result of the hang probe and the gaps.
  Keep it to the current state, with no run history.

Measurements to record, taken on 2026-12-27 with the installed KofMut 0.5.0 on a
temporary clone of `02be403`, one run each, machine not idle, so times are
indicative:

- 41 production files that have mutants and compile with schemata: 850 mutants,
  all `Killed`, 32.0 s in the report, 846 of them by schemata.
- Probe with 2 killed and 4 surviving mutants: same states with and without the
  key. The run took 21.7 s with it and 34.9 s without it, with
  `warmTestCompiler` on in both. Each survivor took 9.1 to 9.6 s with it and
  17.9 to 21.8 s without it.
- The first run of a new KofMut version adds about 30 s for a compatibility
  check that later runs do not repeat.
- KofMut does not check that each partial group of tests passes without a
  mutation. Checked by hand here: the 381 distinct groups, each of the 457 tests
  alone and the suite in reverse order all pass, so no false `Killed` was found.
  This holds for the tests of that commit.

Acceptance: `npm run docs:sensor` passes; both languages say the same; no text
says that schemata changes a verdict or that the limits changed.

Commit milestones 2 and 3 together with the plan, after the final validation.

## Risks

- **One file can disable schemata for the whole run.** KofMut 0.5.0 writes
  unbalanced parentheses for `(a / b) % c == d`. `WorldScene.kf:103` has that
  form, so any run with that file prints
  `mutantSchemata=disabled: schemata compilation failed: WorldScene.kf:104:152: error: Unexpected token in expression: ) [PARSE041]`
  and falls back to today's speed. It is tracked in Notion for KofMut.
- **The final check does not exercise the key.** No production `.kf` file
  changes, so `mutation` prints `SKIP`. Only criteria 9 to 11 prove the key; do
  not present the green check as that proof.
- **Machine load** can turn a mutant into `Timeout`. Rerun once on a quiet
  machine before calling it a defect.
- **Recovery** is setting `mutantSchemata` to `false`. The notice can stay.

## Progress

- [x] Milestone 1: criteria 1 to 8, `SENSORS.md` notice, design review, commit
- [x] Milestone 2: key on, criteria 9 to 11, hang probe, clone deleted
- [x] Milestone 3: documentation, commit
- [x] Evidence recorded below for every criterion; the push follows this commit

## Validation

Before each commit, after the last design review, with nothing heavy running:

```bash
npm run test:sensors
npm run docs:sensor
npm run check
```

Expected: exit 0 in all three; `CHECK: PASS`; `mutation  SKIP (no production Kof
file changed against main)`. The pre-commit hook then runs the gate again on the
commit and refuses it when a changed file, this plan included, is not staged.

Before finishing, recheck each expectation against its source, apart from
whether the test is green, and record here the command, the observed result and
the test name or report for criteria 1 to 11. List any criterion without
evidence as open. Do not remove this plan: the review happens first, and the
plan leaves the branch before the merge.

Observed while planning, on 2026-12-27: `kof-mut --version` prints
`KofMut 0.5.0`; the branch `main` is clean at `02be403`.

### Evidence for criteria 1 to 8

Tests of `npm run test:sensors`, 176 of 176 passing on 2026-12-27. Each one was
seen failing first. The expected and the observed failure were the same.

| # | Test | Observed failure |
| --- | --- | --- |
| 1 | check shows why KofMut turned mutant schemata off without failing mutation | `mutation  PASS`, no notice |
| 2 | check says nothing about mutant schemata when KofMut used them | with `ready` treated as a notice: `PASS (mutantSchemata=ready)`; undone |
| 3 | check shows the disabled schemata notice after the limitation that mutation already reports | the limitation without the notice |
| 4 | a survivor still decides the failure of check when mutant schemata was off | passed at once, because 1 and 3 had built it; with the notice withheld on `FAIL`: the survivor detail alone; undone |
| 5 | check since HEAD shows the disabled schemata notice that KofMut printed before the outer time limit stopped it | `scope-too-large` detail without the notice |
| 6 | check leaves the disabled schemata notice out when mutation is skipped for lack of mutants | with the notice shown on `SKIP`: `...; mutantSchemata=disabled: no candidates to evaluate`; undone |
| 7 | mutant schemata turned off lets the turn end and the user sees the reason | only the roll call, no notice |
| 8 | mutant schemata turned off adds no finding to a survivor and still shows the reason | the report without the notice |

In the Stop the notice comes before the output, because a long output is cut at
6000 characters and the notice must survive the cut.

`npm run test:sensors` leaves about 170 projects in the temporary directory on
each run, and `/tmp` ran out of inodes during this work. Later runs used a short
`TMPDIR` inside `/tmp`, deleted after each run. A long `TMPDIR` breaks the
browser tests of `tooling tests`: Chromium stops with `Socket path too long`.

### Evidence for criteria 9 to 11 and the hang probe

Real KofMut 0.5.0 in a temporary clone of `b688dcc` with the new `kof-mut.json`,
on 2026-12-27, through the `run.mjs` of milestone 2. Every run exited as
expected, the clone was deleted and no `kofmut` process was left.

| # | Observed |
| --- | --- |
| 9 | `mutantSchemata=ready` once, no `warmTestCompiler=`; `complete`, 70 candidates, 70 `Killed`, all 70 with `mutant schemata` in the evidence, 9.7 s; `RESULT {"state":"PASS"}` |
| 10 | `mutantSchemata=disabled: schemata compilation failed: WorldScene.kf:104:152: error: Unexpected token in expression: ) [PARSE041]`, then `warmTestCompiler=ready`; `RESULT` is `PASS` with that line as `notice`; 33 of 33 `Killed`, 42.5 s |
| 11 | no `mutantSchemata=` line; the `id`, `status` and `phase` list has 33 entries and `diff` found no difference from 10; 42.9 s |
| Hang | `Timeout` in both runs, exit 3: 37191 ms with the key, 45621 ms without it |

The KofMut defect of criterion 10 is still in 0.5.0, so the documentation keeps
the `PARSE041` example. No criterion is open.
