# Move the project command and the sensor launchers to TypeScript

This plan delivers pull request 1 of `.agent/specifications/remove-python-tooling.md`. That specification is the contract; read it first. Pull requests 2 (browser journeys and pixels) and 3 (removal of Python) get their own plans after this one is merged.

Safety boundary: this task is limited to authorized, defensive maintenance of this repository's support tooling.

## Purpose and success

After this pull request, every place that runs the project command or a sensor launcher runs Node and TypeScript instead of Python, except the CI workflow and the Python browser journeys, which still import `scripts/kof_project.py` until pull request 2.

Observable success:

- `node scripts/kof-project.ts build --output <dir>` produces a directory byte-identical to `python3 scripts/kof_project.py build --output <dir>`.
- `node scripts/kof-project.ts check ...` gives the same standard output, JSON and exit code as the Python command on JVM and JS, for the project, for a browser fixture and for a failing fixture.
- `npm run check` type-checks every `.ts` file with `tsc --noEmit` in strict mode, runs the tooling tests with `node --test`, and calls the TypeScript project command for `types:jvm`, `types:js` and `types:fixtures`.
- The Stop hook's type tier and KofMut's `checkCommand` call the TypeScript project command.
- `scripts/kof-sensors/run`, `scripts/kof-sensors/test` and `scripts/kof-sensors/verify-kofmut` run on Node with the same paths, arguments, outputs and exit codes.
- The commit also adds the two approved specifications, `.agent/specifications/remove-python-tooling.md` and `.agent/specifications/online-ranking-local-phase.md`, which are untracked on `main` today. The maintainer decided they go in this pull request.

## Context and limits

### What exists today

- `scripts/kof_project.py` (236 lines) is the project command. It copies the Kof sources into a fresh temporary tree outside any Kof project, writes a root entry `Main.kf`, and calls `kof build` or `kof check`. Read it whole before starting; every behavior below comes from it.
- `tests/test_kof_project.py` and `tests/test_kof_check.py` are its behavior tests (Python `unittest`). They run inside the `python tests` step of `scripts/check.mjs`.
- Callers of the Python command: `scripts/check.mjs` lines 15, 16 and 50; `scripts/stop-verdict.mjs` line 17; `kof-mut.json` `inputs` and `checkCommand`. Their tests: `test/sensors/check.test.mjs` (a Python stub of `kof_project.py` and the asserted step order) and `test/sensors/stop-hook.test.mjs` lines 607 to 619.
- The sensor launchers are extensionless Python files: `scripts/kof-sensors/run` (builds the Java analyser with Maven when its fingerprint changes, under an exclusive `fcntl.flock`, then runs `java`), `scripts/kof-sensors/test` (runs `mvn test`) and `scripts/kof-sensors/verify-kofmut` (runs two KofMut fixtures and asserts the report). Caller: `scripts/kof-analysis.mjs` line 17 (`spawnSync('python3', [runner, ...])`). Test: `test/sensors/kof-analyser-runner.test.mjs` line 72, including "compiles once when simultaneous analyses find a changed analyser".
- `package.json` has `"type": "module"` and only `husky` as a development dependency. `package-lock.json` exists.

### Facts measured while planning (read-only probes in a scratch directory)

- Node 24 runs a `.ts` file directly by erasing types. It does **not** strip types from an extensionless file, even with `--experimental-strip-types` in the shebang: `const x: number = 1` fails with `SyntaxError`. An extensionless file containing only `#!/usr/bin/env node` and `import './run.ts';` works.
- `typescript@7.0.2` (published 2026-07-08) with `@types/node@24.19.5` and `erasableSyntaxOnly: true` rejects `enum` with `TS1294` and passes a clean file.
- `JSON.parse` in Node 24 passes the raw source of each number to the reviver as `context.source`: `1.0` arrives as `"1.0"`, `1` as `"1"`. This is how TypeScript can reject `1.0` and `0.0` as counters the way Python's `type(value) is int` does.
- Node has no `flock`.

Check the active tool versions with `node --version`, `kof version` and `command -v kof-mut`; do not copy them into notes.

### Limits

- Do not change any Kof source, the existing `.mjs` scripts beyond the callers named here, the Java analyser, the CI workflow, or `tests/ci-contract.sh` (it extracts the build command from the workflow, which still calls Python).
- Do not delete any Python file. `scripts/kof_project.py`, its two test files and the journeys stay working until pull request 3. Its Python tests keep running in the `python tests` step.
- Do not update the development guides (`docs/desenvolvimento*.md`, `docs/ci-e-publicacao*.md`); pull request 3 does that. Update only the documents that describe the gate and the launchers (see Documentation).
- Follow `AGENTS.md`: no explanatory comments in code or tests, behavior tests first with the `tdd-behavior-autonomous-quiet` skill, and the red of each cycle recorded here or in the pull request description.

## Decisions

1. **The launchers stay extensionless and become two-line shims.** `scripts/kof-sensors/run`, `test` and `verify-kofmut` each contain `#!/usr/bin/env node` and an `import` of a sibling `.ts` file (`run.ts`, `test.ts`, `verify-kofmut.ts`) that holds the code. Reason: the path is the contract (README, callers, the maintainer's habits) and Node cannot strip types from an extensionless file. The shims are the only handwritten JavaScript added; the rule against handwritten JavaScript covers the game only. Alternative rejected: renaming the launchers to `.ts`, which breaks the path contract.
2. **The analyser build lock becomes a lock directory with stale detection.** `run.ts` takes the lock by creating `target/analyser.lock.d` with `mkdir` (atomic), writes its PID inside, and releases it by removing the directory. A process that finds the lock re-checks `is_current` every 100 ms; when the owner PID is no longer alive (`process.kill(pid, 0)` throws `ESRCH`), it removes the stale lock and retries. Reason: `flock` is released by the kernel when its holder dies; a lock directory is not, so stale detection replaces that guarantee. Consequence: a new behavior test covers a builder killed while holding the lock. Recovery: deleting `scripts/kof-sensors/target/` always resets the state, as the README already says.
3. **`scripts/kof-project.ts` is one self-contained file** that imports only `node:` modules. Reason: KofMut copies the files listed in `inputs`, and pull request 3 will copy the script into the CI contract fixture; a single file keeps both lists to one entry. It exports `build`, `check` and `PreparationError` for pull request 2 and runs its command line only when it is the entry point (`import.meta.main`).
4. **Messages and exit codes.** Every `error: <message>` text, every diagnostic line, the success line and every exit code of the Python command are kept exactly. Command line usage errors (unknown subcommand, missing `--output`, invalid `--target`) keep exit 2 and print a `usage:` line on standard error, but the text does not reproduce Python `argparse` byte for byte; no caller reads it. If the maintainer requires byte-identical usage text, this decision changes before milestone 2 ends.
5. **New gate steps.** `scripts/check.mjs` gains `types:tooling` (runs `tsc` over the project's `tsconfig.json`) right after `secret:sensor`, and `tooling tests` (runs `node --test` over `test/tooling/`) right after `python tests`. Reason: a type error is cheap to find and should stop the gate early; the tooling tests call real Kof and belong with the other slow tests.
6. **Directory argument of `node --test`.** Node 24 treats `node --test test/tooling/` as one file and fails, so `test:tooling` and the gate pass the glob `test/tooling/*.test.ts`, like `test:sensors`.
7. **The gate runs the tooling tests outside any parent test runner.** A `node --test` started by a process that already runs under `node --test` inherits `NODE_TEST_CONTEXT`, prints "skipping running files" and exits 0: a silent pass. `scripts/check.mjs` removes that variable for the `tooling tests` step. The sensor test of the step order would otherwise pass without running the stub.
8. **`build` options for the journeys.** The exported `build` takes `fixture`, which the browser journeys need. `model_only`, `assets` and `served_build` stay in Python for pull request 2, where the journeys that use them move and their tests can drive them.
9. **The analyser jar is written by `scripts/kof-sensors/analyser-archive.ts`.** Node has no zip writer; to avoid a new dependency, a small writer uses `zlib.deflateRawSync` and `zlib.crc32`, with entries in sorted order and a fixed 1980 timestamp. The Kof resolution shared by `run` and `test` lives in `scripts/kof-sensors/launcher.ts`. The lock takes `target/analyser.lock.d` by renaming a directory that already holds the PID, so no waiter can see a lock without an owner; an abandoned lock is renamed aside before removal, so two waiters cannot remove a fresh lock.

## Risks

- **Silent loss of protection in `check`.** The JSON validation is the part that refuses a lying `kof check`. Every case of `test_rejects_invalid_evidence_and_removes_temporary_sources`, `test_preserves_diagnostics_and_checks_schema_and_counts` and the two counter-bound tests MUST become a TypeScript test that fails first against a stub implementation. JavaScript has one number type, so `1.0`, `0.0` and `true` need explicit handling (see the measured `context.source` fact).
- **Doubled test time.** Until pull request 3 the Python tests of `kof_project.py` and the new TypeScript tests both run real `kof check` calls. Measure both with `time` in milestone 2 and record the numbers in the pull request description. Do not drop the Python tests in this pull request.
- **KofMut baseline.** A wrong `checkCommand` or missing `inputs` makes every mutation run fail at baseline. Milestone 3 runs KofMut once with the new configuration.
- **Root user.** The test that denies reading a source with `chmod 0` passes trivially as root. Skip it with a stated reason when `process.getuid() === 0`.

## Milestones

### Milestone 1: TypeScript toolchain in the gate

Behavior: `npm run check` fails on a type error in any `.ts` file and runs the tooling tests.

Edits:

- `package.json`: add `typescript` `7.0.2` and `@types/node` `24.19.5` as exact development dependencies (`npm install --save-dev --save-exact`), and the scripts `"types:tooling": "tsc -p tsconfig.json"` and `"test:tooling": "node --test test/tooling/"`. Commit the updated `package-lock.json`.
- `tsconfig.json`: `strict`, `noEmit`, `target` and `module` for Node 24 (`esnext` and `nodenext`), `erasableSyntaxOnly`, `verbatimModuleSyntax`, `allowImportingTsExtensions`, `types: ["node"]`, and `include` covering `scripts/**/*.ts` and `test/**/*.ts`.
- `scripts/check.mjs`: the two steps of decision 5.
- `test/sensors/check.test.mjs`: the asserted step order gains the two steps; stub both so the test stays fast.

Acceptance:

- With a file `scripts/probe.ts` containing `enum E { A }`, `npm run types:tooling` exits non-zero with `TS1294`, and `npm run check` stops at `types:tooling`. Remove the probe. This is criterion 8 of the specification.
- `npm run test:sensors` passes.

### Milestone 2: `scripts/kof-project.ts`

Behavior: the TypeScript command matches the Python one.

Edits: `scripts/kof-project.ts`; tests in `test/tooling/kof-project.test.ts` (split the file by behavior if it grows past one screen per area). Fake Kof executables in the tests are Node scripts written to a temporary directory.

Each behavior of the Python tests becomes at least one TypeScript test, written red first. Source: `tests/test_kof_project.py` and `tests/test_kof_check.py` at `main` (`git show main:tests/test_kof_project.py`).

| Python test | Context, action and observable result |
| --- | --- |
| `test_prepared_sources_are_byte_copies_without_manifest` | A `check` with a fake Kof that records its entry path and copies the tree it receives: the tree has no `kof.toml`, `Main.kf` imports every production package, every `.kf` file is byte-equal to its source, and the tree is gone after the command. |
| `test_rejects_ancestral_manifest_and_cleans_temp` | `TMPDIR` inside the project: exit 1, standard error contains `TMPDIR`, and the `TMPDIR` directory is left empty. |
| `test_build_requires_fresh_artifacts_and_preserves_other_files` | An output with `index.html` = `old` and `keep.txt`: a fake build that creates nothing gives exit 1 with `required artifacts` and leaves `old`; a fake build that writes `new` gives exit 0, `new`, and `keep.txt` intact; a fake build exiting 7 gives exit 7. |
| `test_kof_precedence` | `--kof` wins over `KOF`, which wins over `kof` on `PATH`, before or after the subcommand. |
| `test_real_compile_failure_does_not_publish` | Real Kof, a syntax error appended to a copy of the project: exit non-zero and no output directory. |
| `test_fixture_check_reports_import_missing_only_from_the_fixture_entry` | Real Kof on a project copy without `import sifuture.GuideDisclosure` in `ControlsGuide.kf`: the fixture check fails with an ERROR naming `GuideDisclosure`; the wildcard check of the same copy exits 0. |
| `test_fixture_check_accepts_a_browser_fixture_of_the_complete_game` | Real Kof, `tests/boss.kf` as fixture, JS: exit 0. |
| `test_check_reports_a_type_error_in_a_production_module_nothing_imports` | Real Kof, `Int x = "texto"` in a new package nothing imports: exit non-zero on JVM and JS, with an ERROR in `Probe.kf`. |
| `test_check_accepts_a_well_typed_production_module_nothing_imports` and `test_check_accepts_the_unchanged_project` | Real Kof: exit 0 on JVM and JS. |
| `test_rejects_invalid_evidence_and_removes_temporary_sources` | Each invalid report (not JSON, `[]`, `success` as `1`/`"true"`/`null`, `filesChecked` as `0`/`-1`/`true`/`1.0`, `errorCount` as `-1`/`true`/`0.0`, `diagnostics` as `null`/`{}`/`[true]`, a valid report with exit 2, `success: false` with exit 0, `errorCount: 1` with no diagnostics): exit 1 with `error:`, the temporary tree removed, the sources unchanged. |
| `test_preserves_diagnostics_and_checks_schema_and_counts` | A coherent failing report is printed unchanged with exit 1; a diagnostic with `line: true`, `column: -1`, `length: "1"`, an unknown severity or `message: null`, or an `errorCount` that contradicts the diagnostics, gives exit 1 with `error:`. |
| `test_check_cli_enforces_signed_32_bit_counter_bounds` | `filesChecked` 2147483647 is accepted and printed; 2147483648 in either counter gives `invalid filesChecked` or `invalid errorCount`. |
| `test_check_cli_rejects_success_false_without_error_diagnostics` | `success: false` with no ERROR gives `positive ERROR diagnostics`; a coherent rejection gives exit 1 and the report unchanged. |
| `test_preserves_all_official_non_error_severities` | WARNING, NOTE and INFO pass through unchanged with exit 0. |
| `test_real_wrapper_import_error_restore_on_both_targets` | Real Kof on a two-file project: pass, then `SEM011` naming `missingSensorProbe` in `Answer.kf` with the reported file already deleted, then pass again after restoring. |
| `test_read_failure_cannot_approve_and_cleans_up` and `test_os_denied_source_read_cannot_approve` | A source directory that is missing, or a `.kf` file with mode `000`: exit 1 with `error:`, Kof never called, no temporary tree left. |

Also cover the text mode (without `--json`): one line per diagnostic as `file:line:column: SEVERITY CODE: message`, then `checked N entry file(s), including resolved imports` on success.

Parity evidence (criteria 1 and 2 of the specification). Run from the repository root with the real Kof, writing into `.agent/tmp/parity/`:

```bash
mkdir -p .agent/tmp/parity
python3 scripts/kof_project.py build --output .agent/tmp/parity/py-build
node scripts/kof-project.ts build --output .agent/tmp/parity/ts-build
diff -r .agent/tmp/parity/py-build .agent/tmp/parity/ts-build && echo BUILD-IDENTICAL
```

Then, for each of `--target jvm --json`, `--target js --json`, `--target js` (text), `--target js --json --fixture tests/boss.kf`, and a failing fixture (a copy of `tests/boss.kf` under `.agent/tmp/parity/` with one call to an undefined name), capture standard output and exit code from both commands and compare them with `diff`. Expected: `BUILD-IDENTICAL`, and no difference in output or exit code in any case. Temporary paths inside diagnostics differ by design; compare after replacing the temporary root with a placeholder, and say so in the evidence.

Acceptance: the TypeScript tests pass; every red was observed for the behavior's reason; the parity commands show no difference; the time of `python3 -m unittest tests.test_kof_project tests.test_kof_check` and of `npm run test:tooling` is recorded.

### Milestone 3: callers of the project command

Behavior: the gate, the Stop hook and KofMut call the TypeScript command.

Edits:

- `scripts/check.mjs`: `types:jvm`, `types:js` and `types:fixtures` call `node scripts/kof-project.ts` with the same arguments.
- `scripts/stop-verdict.mjs`: the type tier runs `process.execPath` with `scripts/kof-project.ts`.
- `kof-mut.json`: `inputs` lists `scripts/kof-project.ts` in place of `scripts/kof_project.py`; `checkCommand` is `["node", "scripts/kof-project.ts", "check", "--target", "jvm", "--json", "--kof", "kof"]`.
- `test/sensors/check.test.mjs`: the stub of the project command becomes a Node file at `scripts/kof-project.ts`, logging the same `kof_project ...` lines so the asserted sequences keep their meaning; rename the log prefix to `kof-project` if that reads better, consistently.
- `test/sensors/stop-hook.test.mjs`: the type tier test expects `process.execPath` and a path ending in `scripts/kof-project.ts`.

Acceptance:

- `npm run test:sensors` passes.
- KofMut accepts the new configuration. With a scope file `.agent/tmp/kofmut-probe/scope.json` containing `["src/main/kof/sifuture/game/Overlap.kf"]`:

  ```bash
  kof-mut run --project . --files .agent/tmp/kofmut-probe/scope.json --config kof-mut.json \
    --report-dir .agent/tmp/kofmut-probe/reports --run-id "$(node -e 'console.log(crypto.randomUUID())')"
  ```

  The announced report has `baseline.status` `passed` and `baseline.check.exitCode` `0`. A survivor or `no_mutants` is acceptable here; a baseline failure is not.

### Milestone 4: sensor launchers

Behavior: the three launchers run on Node with the same contract.

Edits:

- `scripts/kof-sensors/run.ts`, `test.ts`, `verify-kofmut.ts` with the logic of the Python files, and the three extensionless shims of decision 1, executable (`chmod +x`, mode kept in Git).
- `run.ts`: same `KOF`/`PATH` resolution and `KOF_JAR` default (`<real kof>/../../lib/kof.jar`), same fingerprint (SHA-256 over the jar path, then each relative path of `pom.xml` and `src/main/**` in sorted POSIX order followed by `\0` and the file bytes), same Maven command with output sent to standard error, same atomic publication by rename, the lock of decision 2, and `java -Dkof.version=<version> -cp <classpath> sifuture.sensors.Main <args>` with its exit code passed through.
- `test.ts`: same refusals, `mvn -f <pom> -Dkof.jar=<jar> test <args>` with `KOF` set to the resolved executable, exit code passed through.
- `verify-kofmut.ts`: the same default arguments, refusals and messages, every assertion of the Python version, the same per-run stdout and stderr files, and the summary JSON (two-space indentation, final newline) whose path is printed. A failed assertion exits 1 and prints what failed.
- `scripts/kof-analysis.mjs`: spawn `process.execPath` with the `run` shim instead of `python3`.
- `test/sensors/kof-analyser-runner.test.mjs`: spawn `process.execPath` with the `run` shim. Add a test: while one analysis holds the lock, killing it with `SIGKILL` lets a later analysis remove the stale lock, build once and succeed.
- `test/tooling/`: tests of the refusals that need no Maven or KofMut run, using a fake `PATH`: `run` and `test` without Kof print `Kof executable unavailable; select KOF or PATH`; with a missing jar, `Official Kof jar unavailable: <path>`; `verify-kofmut` without `kof-mut` prints `kof-mut unavailable on PATH; install KofMut with ./install.sh`, without `image.json` the "not a KofMut installation" message, and with a dirty checkout `KofMut checkout is dirty: <path>`. Each exits 1, as `SystemExit` with a message does.

Acceptance:

- `npm run test:sensors` and `npm run test:tooling` pass, including the stale lock test.
- `scripts/kof-sensors/test` exits 0.
- `scripts/kof-sensors/run --findings . src/main/kof/sifuture/game/Meteor.kf` prints the same JSON as the Python launcher. The Python launcher finds its module from its own path, so capture its output before replacing it: at the start of this milestone, save it in `.agent/tmp/parity/run-findings-py.json`; after the change, compare the Node output with `diff`.
- `scripts/kof-sensors/verify-kofmut ~/projects/kof-mut .agent/tmp/sensors-m1` exits 0 (criterion 7 of the specification) and prints a summary path. Before replacing the Python launcher, run it once and keep its summary to compare the shape of both summaries.

### Milestone 5: documentation, final validation and handoff

Edits: see Documentation. Then run the validation below, copy the evidence into the pull request description draft at `.agent/tmp/pr-description.md`, and remove this ExecPlan in the last commit of the branch, as `AGENTS.md` requires.

## Documentation

- `SENSORS.md`: the requirement line gains TypeScript as an npm dependency (Python 3 stays, for the journeys); the commands list gains `npm run types:tooling` and `npm run test:tooling`; the description of `check` names the two new steps in their order.
- `.agent/README.md`: the "Validate" paragraph names the new steps; the "prepared tree" item names `scripts/kof-project.ts` as the command the gate uses and says the Python file remains for the browser journeys until they move.
- `scripts/kof-sensors/README.md`: the requirements line says Node 24 instead of Python 3.
- Run `npm run docs:sensor`; it checks that every npm script named in Markdown exists and that links resolve.

## Progress

- [x] Milestone 1: TypeScript toolchain in the gate. `types:tooling` fails with `TS1294` on an `enum` probe and `npm run check` stops there; `npm run test:sensors` passed (149 tests). Two deviations, both recorded in Decisions: the tooling tests run as `node --test test/tooling/*.test.ts`, and the gate runs them without `NODE_TEST_CONTEXT`.
- [x] Milestone 2: `scripts/kof-project.ts`, its tests and the parity evidence. 29 tests in `test/tooling/kof-project-*.test.ts`; build byte-identical (113 files) and the six check cases identical in stdout, stderr and exit code; Python tests 11.5 s, TypeScript tests 11.1 s. The reds are listed in `.agent/tmp/pr-description.md`.
- [x] Milestone 3: callers of the project command and the KofMut probe. `npm run test:sensors` passed (149 tests); the KofMut probe on `Overlap.kf` reported `status` `complete`, `baseline.status` `passed`, `baseline.check.exitCode` 0, 5 of 5 mutants killed.
- [x] Milestone 4: sensor launchers. `npm run test:sensors` 150 tests and `npm run test:tooling` 33 tests passed, including the abandoned lock test; `scripts/kof-sensors/test` exit 0 (42 Java tests); `verify-kofmut` exit 0 with a summary of the same shape, key order and stable values as the Python one. `run --findings` gives the same JSON value as the Python launcher; the bytes differ only in the order of the `frontend` keys, which the Java analyser builds with `Map.of` and changes between runs of the same launcher (four orders in six runs).
- [x] Milestone 5: documentation, final validation, ExecPlan removed. Documentation updated (`SENSORS.md`, `.agent/README.md`, `scripts/kof-sensors/README.md`). A first final validation stopped at `test:sensors` with `ENOSPC` (the `/tmp` tmpfs was full); after space was freed every command of Validation exited 0: `npm ci`, `types:tooling`, `test:tooling` (33), `test:sensors` (150), `docs:sensor`, `scripts/kof-sensors/test` (42 Java tests), `verify-kofmut`, `check:task` (PASS with the seven browser journeys).

## Validation

Before delivery, recheck each expectation against `.agent/specifications/remove-python-tooling.md` and the Python sources at `main`, separately from whether the tests pass. For each criterion, record the command, the observed result and where the evidence is. A passing suite alone does not establish a criterion; record any gap or unverified criterion instead of presenting it as met.

Final validation, in this order, all from the repository root:

```bash
npm ci
npm run types:tooling
npm run test:tooling
npm run test:sensors
npm run docs:sensor
scripts/kof-sensors/test
scripts/kof-sensors/verify-kofmut ~/projects/kof-mut .agent/tmp/sensors-m1
npm run check:task
```

Every command MUST exit 0. Together with the parity evidence of milestone 2 and the KofMut probe of milestone 3, they cover criteria 1, 2, 3 (for the project command), 7 and 8 of the specification for this pull request. Criteria 4, 5, 6, 9 and 10 belong to pull requests 2 and 3.

The pull request description MUST include the tested commit SHA, each command above with its result, the parity comparison results, the KofMut probe result, the time measurements of milestone 2, the red observed in each TDD cycle, and the remaining gaps.
