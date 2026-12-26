# Enable KofMut's warm test compiler

## Purpose and success

Mutation is the slowest step of the local gate. After this work, every KofMut
run in this repository (the manual recipe, `npm run check`, the pre-commit hook
and the Codex Stop hook) uses the warm test compiler, prints
`warmTestCompiler=ready`, and kills the same mutants as before in less time. The
documentation says what the key does, what it changes and what it costs.

## Context and limits

- `kof-mut.json` is the only configuration. `scripts/mutation-step.mjs:129`
  (`configWithin`) copies the whole file and replaces only `budgetMs`, so the
  key reaches the pre-commit and the Stop with no script change.
- Change no other key: keep `fastJvmCommands`, `commandTimeoutMs` and
  `maxParallelMutants`. Do not edit `COMMIT_LIMITS`, `STOP_LIMITS`, any script,
  `src/`, `test/`, `tests/`, `~/projects/kof-mut` or `~/projects/kof`. If the
  limits look wrong, report it.
- Do not open a pull request. Push the branch and report a description text.
- No behavior is implemented test-first here, so no TDD cycle applies. The proof
  is the real KofMut run.
- The design review of `AGENTS.md` covers `src/`, `test/`, `tests/` and
  `scripts/`. This plan changes none of them, so no review is due. If that
  changes, stop and ask, because it is outside this plan.
- Languages: `docs/desenvolvimento.md`, `SENSORS.md` and `.agent/README.md` are
  in English; `docs/desenvolvimento.pt_BR.md` and
  `.agent/mutation-performance.md` are in Brazilian Portuguese. No em dashes and
  no unnecessary hyphens.

The contract is the section "Warm test compiler" in
`~/projects/kof-mut/docs/cli.md`. Read it before writing. What matters here:

- After the baseline, KofMut starts one long lived compiler process per parallel
  slot (up to four here) and makes a trial. stdout shows exactly one line,
  `warmTestCompiler=ready` or `warmTestCompiler=disabled: <reason>`. A disabled
  run uses the configured commands.
- Each mutant is tried on this path before `checkCommand`. The path can only
  record `Killed`, with `warm test compiler` in the evidence. Every other
  outcome goes through `checkCommand` and `testCommand` as before.
- Two differences affect only `Killed`: `checkCommand` does not run for that
  mutant, so one that only the check rejects can be `Killed` instead of
  discarded; and all test files share one JVM, which already happens here
  because `scripts/kof-tests.mjs` groups the suites.
- KofMut before 0.4.0 (merge `2e7f739`, renanfranca/kof-mut#19) ignores the key
  without an error. Merge `33ba8b5` (renanfranca/kof-mut#20) limits each
  compiler process to `-Xmx768m`, unless `JAVA_TOOL_OPTIONS` already sets a heap
  limit. It kept the version 0.4.0, so `kof-mut --version` cannot tell whether
  the limit is installed. The documentation must ask for that merge or later.

Measurement supplied by the maintainer, taken on 2026-12-25 with the installed
KofMut 0.4.0 on a temporary clone of `45a6459`, one run each, scope
`BossShot.kf` and `ControlKeys.kf`:

| | Without the key | With the key |
| --- | ---: | ---: |
| `durationMs` | 155287 | 62474 (40%) |
| `Killed` | 86 of 86 | 86 of 86 |
| Slowest mutant | 9089 ms | 11789 ms |

States and phases were identical. The machine was not idle, so the time is
indicative. The section "Warm test compiler" in
`~/projects/kof-mut/.agent/performance.md` has more runs, also not clean.

## Risks

- **Mutants that are not killed cost more.** Measured on 2026-12-25 in a
  temporary clone of `45a6459` with probe files, one run each, machine not idle:
  a survivor went from about 5.6 s to 6.7 to 8.2 s, a discarded candidate from
  0.8 s to 3.3 s, and a mutant that hangs from 32.1 s to 41.7 s. The attempt
  does not use the 30 s `commandTimeoutMs` for the tests: its limit is 5 s plus
  five times the trial, 7.6 s here. The probe run, with 4 killed, 4 survivors, 1
  hang and 1 discard, took 50.7 s with the key and 37.5 s without it.
- **Memory.** Without the heap limit, the four compiler processes added up to
  3.9 GB of resident memory in a run of 18 candidates. With it, the same run on
  2026-12-26 reached 2.6 GB, with 0.7 GB in the largest process and the same
  states. KofMut's own measurement, with 70 and 112 mutants, found 2.5 to 3.0 GiB
  in total and no growth over the run. Document "about 2.5 to 3 GiB in total".
- **States.** They were identical with and without the key in the probes too,
  including survivors, a timeout, and a candidate that only `checkCommand`
  rejects in a file that no test imports, which stayed discarded.
- **Machine load.** Heavy parallel work can cause `Timeout`. Validate with
  nothing heavy running.

## Milestones

### 1. Enable the key and prove it

Add `"warmTestCompiler": true` after `fastJvmCommands` in `kof-mut.json`.

Run the first recipe of `docs/desenvolvimento.md` ("Run these Bash recipes from
the SiFuture checkout root"), then the inspection recipe, in the same shell.
Then, with `report_path` and `run_id` from them:

```bash
grep -c '^warmTestCompiler=ready$' ".agent/tmp/kof-mut-runs/$run_id.stdout"
grep '^warmTestCompiler=' ".agent/tmp/kof-mut-runs/$run_id.stdout"
jq '{status, counts, limitations, discarded: (.discardedCandidates | length), durationMs, warm: ([.mutants[] | select(.evidence | contains("warm test compiler"))] | length), slowest: ([.mutants[].durationMs] | max)}' "$report_path"
```

Acceptance: exit 0; status `complete`; `counts.killed` equals
`counts.candidates` and is not zero; every other count is zero; `warm` is
greater than zero; the first `grep` prints `1` and the second prints only that
line. `warm` proves the path was used, which `ready` alone does not. A
`disabled:` line is a failure to report, not something to work around.

### 2. Tell the truth in the documentation

- `docs/desenvolvimento.md` (paragraph of `fastJvmCommands`, about line 327) and
  `docs/desenvolvimento.pt_BR.md` (about line 317), same content in both, as a
  new paragraph next to it: what the key does, the `ready` and `disabled:`
  lines, the fallback, that the path only records `Killed`, the `checkCommand`
  difference, the memory of up to four compiler processes, that mutants not
  killed pay for the attempt too, and the need for a
  KofMut installed from merge `33ba8b5` (renanfranca/kof-mut#20) or later. Link
  to the measurement note. The opening sentence of the section says that
  KofMut uses the check and test commands; make sure the new paragraph states
  that a mutant killed on the warm path uses neither.
- `.agent/README.md`, bullet "The installed `kof-mut` is a separate copy":
  `warmTestCompiler` needs a KofMut installed from merge `33ba8b5` or later, and
  `--version` does not show it. In "Mutation is sensitive to machine
  load", keep the 7.1 s and 17 s as they are, since that scope was not measured
  with the new key.
- `.agent/mutation-performance.md`: new short section in Portuguese, after
  "Decisão", with the table above, the date, commit, scope, one run each, the
  machine not idle, and the probe results under "Risks". State that it is another scope and must
  not be compared with the 630 mutants. Make the title cover both keys. The file
  says not to append a log: one section, no run history.
- `SENSORS.md`, about lines 109 to 116: the `ControlKeys.kf` numbers (67
  candidates in 90 s, 74 in 163 s) justify the 180 s and were measured before
  this key. Say that in the text and keep the limits as they are.
- Search for other text that the key makes false and fix it:
  `git grep -nIiE 'kof-?mut|fastJvm|checkCommand|mutant' -- '*.md' NOTICE`.
  Dated records, such as `.agent/luna-real-tasks.md`, stay as they were.

Acceptance: `npm run docs:sensor` exits 0, and the English and Portuguese guides
state the same facts.

### 3. Close

Run the final validation, commit, then remove this ExecPlan in a last commit,
because the branch completes the work. The pull request description text in the
final report replaces it: what changed, why, the tested SHA, the commands and
results, and the limits above.

## Validation

Final validation, with no other heavy work running, after the last edit:

1. The run of milestone 1. Reuse its result only if `kof-mut.json`,
   `kof-mut-scope.json` and the configured inputs did not change since.
2. `npm run check`: exit 0. It mutates only `.kf` files changed against `main`,
   so mutation prints SKIP here and does not replace item 1.
3. `git diff --check`, and `git diff --check main...HEAD` after the commits:
   exit 0.
4. `git diff --stat main...HEAD` after the last commit: only `kof-mut.json`, the
   two guides, `SENSORS.md`, `.agent/README.md`,
   `.agent/mutation-performance.md`, and any file that the search of milestone 2
   showed to be false.

If any of them fails, stop and report the output. The pre-commit hook must run;
do not bypass it.

Before starting, this command must exit 0, which proves that the installed copy
has the heap limit; otherwise stop:

```bash
grep -q 'Xmx768m' "$(dirname "$(readlink -f "$(command -v kof-mut)")")/src/main/kof/kofmut/TestCompiler.kf"
```

Recovery: removing the key from `kof-mut.json` restores the previous behavior.

## Progress

- [x] Milestone 1: key enabled and run accepted (exit 0, `ready` once, 27 of 27 killed, `warm` 27, 23342 ms, slowest 5494 ms)
- [x] Milestone 2: documentation
- [ ] Milestone 3: final validation passed (`npm run check` exit 0, mutation SKIP); commits and plan removal pending
