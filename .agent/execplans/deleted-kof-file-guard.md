# Guard against deleted Kof files in the gate scope

## Purpose and success

Review finding on the branch `feat/ranking-worker`. Commit `d2240ca` made `changedAgainstBase` in `scripts/git-changes.mjs` report deleted files (so a deleted Worker test triggers the Worker mutation) and moved the existence filter to `changedKofFiles`:

```js
return { files: changes.files.filter((file) => file.endsWith('.kf') && existsSync(path.join(root, file))) };
```

That filter is now the only thing that keeps a deleted `.kf` file away from KofMut, `lint:sensor` and `dup:sensor` (before, `--diff-filter=d` also excluded it). No test covers it: with `&& existsSync(path.join(root, file))` removed, `node --test test/sensors/*.test.mjs` still passed 159 of 159 (measured during review on 2026-12-20, in a throwaway clone).

After this fix, a sensor test fails if that filter is removed. Behavior stays the same; only a test is added.

## Context and limits

- Read `AGENTS.md` (no explanatory comments, TDD with `tdd-behavior-autonomous-quiet`, evidence in `.agent/tmp/`, the pull request removes this ExecPlan).
- `scripts/git-changes.mjs` (`changedAgainstBase`, `changedKofFiles`), `scripts/check.mjs` (`mutationStep`, which passes `changedKofFiles` filtered by `src/main/kof/` to KofMut).
- `test/sensors/check.test.mjs`: `aCheckedProject()` commits `src/main/kof/Game.kf` on `main`; `withScopeEchoingKofMut(root)` writes the files KofMut receives into `calls.log`; the test `mutation runs on changed production Kof files and its verdict decides check` shows the pattern (`calls(root).slice(-3)` equals `['kof-mut run', '[...scope...]', 'config kof-mut.json']`).
- Out of scope: any change to production code, the Worker, documentation, opening the pull request.

## Milestones

### 1. A deleted production Kof file never reaches KofMut

Behavior, in `test/sensors/check.test.mjs`, next to the mutation tests:

- Context: `aCheckedProject()`; delete `src/main/kof/Game.kf` from the working tree (it is in `main`), and add `src/main/kof/New.kf` with `main() {\n    println(1)\n}\n`.
- Action: `runSensorWith(withScopeEchoingKofMut(root), 'check.mjs', root)`.
- Result: exit 0; the last three calls are `['kof-mut run', '["src/main/kof/New.kf"]', 'config kof-mut.json']`, so the deleted `Game.kf` is not in the scope.

Suggested name: `mutation leaves a deleted production Kof file out of the KofMut scope`.

This test passes at once, because the filter already exists. The red comes from removing it on purpose. Remove `&& existsSync(path.join(root, file))` from `changedKofFiles`, run the new test and record the failure: the scope is expected to be `["src/main/kof/Game.kf","src/main/kof/New.kf"]`. Then restore the line with `git checkout -- scripts/git-changes.mjs` and see the test pass. If the failure happens for another reason, for example because the stubbed Kof test or check steps go red over the missing file before mutation runs, adjust the scenario so it reaches the mutation step and record why.

Edits: `test/sensors/check.test.mjs` only.

Acceptance: the new test fails without the filter for the reason above, passes with it, and `npm run test:sensors` passes (160 tests).

## Progress

- [x] Milestone 1: deleted Kof file guard test, `mutation leaves a deleted production Kof file out of the KofMut scope`
  - Red, `npm run test:sensors` with `&& existsSync(path.join(root, file))` removed from `changedKofFiles`: 159 of 160 pass, only the new test fails. Expected and observed scope: `["src/main/kof/Game.kf","src/main/kof/New.kf"]` instead of `["src/main/kof/New.kf"]`.
  - Green, same command with the line restored by `git checkout -- scripts/git-changes.mjs`: 160 of 160 pass. `git diff 94ea994 --stat` lists only `test/sensors/check.test.mjs`.
- [ ] Final validation, on the commit that removes this ExecPlan; the result goes into the delivery report and the pull request description
- [ ] Remove this ExecPlan in the last commit of the branch

## Validation

Executor obligations: recheck the expectation against this plan, separately from whether the test demonstrates it; record the command, the observed result and the test name; record gaps and failures before delivery. Record the expected and observed red.

| Criterion | Planned evidence |
| --- | --- |
| A deleted `.kf` file is left out of the KofMut scope | New test in `test/sensors/check.test.mjs` |
| The test guards the filter | Red observed with the filter removed, in `Progress` |
| No behavior change | `git diff 94ea994 --stat` lists only `test/sensors/check.test.mjs` before the plan removal; `npm run check` passes |

Final validation from the repository root on the final commit:

```bash
npm run test:sensors
npm run check
git status --porcelain --untracked-files=all
```

Expected: `test:sensors` passes with 160 tests; `CHECK: PASS` (`worker:mutation` `PASS`, since the branch changes `ranking-worker/` against `main`); `git status` clean. `npm run check:task` is not needed: no game, journey or Worker file changes.
