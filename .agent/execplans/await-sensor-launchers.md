# Await launch in every sensor launcher

## Purpose and success

`launch` in `scripts/kof-sensors/launcher.ts` became `async` in commit `cadb506`, and `scripts/kof-sensors/run.ts:93` awaits it. `scripts/kof-sensors/test.ts:6` and `scripts/kof-sensors/verify-kofmut.ts:107` still call it without `await`, leaving a floating promise. This change makes the three launchers call `launch` the same way.

Success: both call sites read `await launch(() => {`, nothing else in production changes, and the arguments, outputs and exit codes of `scripts/kof-sensors/test` and `scripts/kof-sensors/verify-kofmut` stay exactly as they are today.

## Context and limits

- Work on branch `refactor/project-command-typescript`, pull request 62. Do not create a branch.
- `.agent/specifications/remove-python-tooling.md`, section "Sensor launchers", requires the launchers to keep their arguments, outputs and exit codes. This change does not alter any of them.
- Observable behavior is the same with or without `await`. With a `Refusal`, `launch` writes the message and sets exit 1 in both cases. With an unexpected error, Node prints the stack and exits 1 in both cases: as an unhandled rejection today, and as a rejected top level `await` after the change. That is why no new test can turn red here. This is a consistency refactor, verified by the existing launcher tests staying green, not by a new test.
- Both files are ES modules imported by their shims (`scripts/kof-sensors/test`, `scripts/kof-sensors/verify-kofmut`), and `run.ts` already uses top level `await` the same way, so top level `await` is allowed.
- Change only these two lines. Do not touch `launcher.ts`, `run.ts` or anything else.
- Follow `AGENTS.md`: no explanatory comments, and the pull request removes this ExecPlan.

## Milestones

### Milestone 1: await both calls

Edits:

- `scripts/kof-sensors/test.ts:6`: `launch(() => {` becomes `await launch(() => {`.
- `scripts/kof-sensors/verify-kofmut.ts:107`: `launch(() => {` becomes `await launch(() => {`.

Before editing, run `npm run test:tooling` and record the pass count as the baseline. After editing, run it again. Expect the same count, 0 failures.

The following existing tests in `test/tooling/kof-sensors-launchers.test.ts` already exercise both launchers through their shims: missing Kof, missing Kof jar, missing KofMut, an installation without `image.json`, and a dirty checkout. They assert the exact stderr, the empty stdout and exit 1, so they demonstrate that the `Refusal` path is unchanged. Recheck that they still cover `test` and `verify-kofmut` before relying on them. If one launcher's `Refusal` path is not covered, record that gap in Progress and do not add a test for it.

Acceptance: `grep -n "launch(" scripts/kof-sensors/*.ts` shows `await launch(` in `run.ts`, `test.ts` and `verify-kofmut.ts`, plus the definition in `launcher.ts`.

### Milestone 2: validation, description, removal

1. Run the final validation below.
2. Commit the code change with the commit-the-changes skill. Then update `.agent/tmp/pr-description.md`, which is ignored by Git:
   - add a short "Launcher consistency" paragraph under "Review fixes" saying that `test.ts` and `verify-kofmut.ts` now `await launch` like `run.ts`, with no behavior change;
   - change the "Tested commit" line to the new commit SHA, saying the following commit only removes this ExecPlan;
   - add the validation commands and their results.
3. Remove this ExecPlan in its own commit, as the earlier ExecPlans on this branch were removed.

## Progress

- [x] Milestone 1: both calls awaited, launcher tests green. Baseline `npm run test:tooling`: 34 tests, 34 pass, 0 fail; after the edit: 34 tests, 34 pass, 0 fail. The `Refusal` path of `test` is covered by the missing Kof and missing Kof jar tests; the one of `verify-kofmut` by the missing KofMut, missing `image.json`, dirty checkout and failed expectation tests. No coverage gap. `grep -n "launch(" scripts/kof-sensors/*.ts` shows `await launch(` in `run.ts`, `test.ts` and `verify-kofmut.ts`, plus the definition in `launcher.ts`.
- [x] Final validation, every command exit 0: `npm run types:tooling`; `npm run test:tooling` 34 pass, 0 fail; `npm run test:sensors` 150 pass, 0 fail; `scripts/kof-sensors/test` 42 tests, 0 failures, BUILD SUCCESS; `scripts/kof-sensors/verify-kofmut ~/projects/kof-mut .agent/tmp/sensors-m1` printed the path of the summary it wrote; `npm run docs:sensor` PASS with 0 findings; `npm run check:task` PASS. No `ENOSPC`.
- [x] Behavior recheck, separate from the tests: on Node 24, an ES module that throws inside an `async` launch exits 1 with the stack on stderr and an empty stdout both with a floating call and with a top level `await`.
- [ ] Milestone 2: description updated, ExecPlan removed.

## Validation

Before delivery, recheck the expectation above, that behavior is unchanged, separately from whether the tests pass. Record each command and its observed result.

Final validation, from the repository root, every command exit 0:

```bash
npm run types:tooling
npm run test:tooling
npm run test:sensors
scripts/kof-sensors/test
scripts/kof-sensors/verify-kofmut ~/projects/kof-mut .agent/tmp/sensors-m1
npm run docs:sensor
npm run check:task
```

`scripts/kof-sensors/test` must report BUILD SUCCESS, and `verify-kofmut` must print the path of the summary it wrote. Together they prove that both launchers still run end to end after the change.

The `test/sensors` suites leave temporary projects in `/tmp`. If a run fails with `ENOSPC`, remove the `sifuture-*` directories under `/tmp` that no running process uses, say so in the description, and rerun.
