# Fix two review findings on the Stop mutation tier

## Purpose and success

The review of PR #56 (branch `feat/stop-hook-mutation`, which adds mutation as the last tier of the Codex Stop hook) found two small defects. This work fixes them on the same branch and PR.

1. **Misleading pointer.** When `kof-mut` cannot even be started (for example, it is not on `PATH`), the Stop says "KofMut's output is kept in .agent/tmp/kof-mut-runs/", but nothing was written there.
   - After the fix, that pointer appears only when KofMut ran.
   - When it did not start, the message says so and tells how to check the tool: `command -v kof-mut`.
2. **Broken paragraph.** In `docs/desenvolvimento.pt_BR.md`, the Stop paragraph has a short broken line, "falha, o Stop" (line 176). After the fix, the paragraph is reflowed with the same words.

Nothing else changes: findings, `where` values, hand back rules, `check` output.

## Context and limits

Repository: `/home/renanfranca/projects/kof-sifuture`. Work on the existing branch `feat/stop-hook-mutation` (PR #56, open). Do not create a new branch. Read `AGENTS.md`: no comments in code, behavioral TDD, and each red must fail for the behavior's reason.

**Code involved:**

- `scripts/stop-mutation.mjs`:
  - `unavailableMutation(detail)` (around line 36) builds `mutation-unavailable: ${detail}. A mutation run that could not conclude has not passed; KofMut's output is kept in .agent/tmp/kof-mut-runs/.`
  - Its finding is `{ rule: 'mutation-unavailable', where: 'kof-mut' }`.
- `scripts/mutation-step.mjs`, function `mutate`:
  - when `spawnSync` reports an error other than a timeout, it returns `{ state: 'FAIL', detail: 'kof-mut did not run: <code>; unavailable' }`;
  - it returns before `evidence(root, runId, result)` writes `.agent/tmp/kof-mut-runs/<runId>.{stdout,stderr,exit}`;
  - every other non-timeout path writes the evidence first.
- `test/sensors/stop-hook.test.mjs`:
  - `mutatedVerdict(root, scope, kofMut)` runs `verdictFor` with the real mutation tier;
  - it sets `process.env.PATH` to a stub directory first, through `withEnvironment`;
  - the test "a mutation run with no usable result is unavailable and never passes" covers exit 2 and a foreign report.

`check` must keep printing exactly what it prints today. Its tests in `test/sensors/check.test.mjs` and `test/sensors/pre-commit.test.mjs` stay unchanged and green. Any change to `mutate`'s return value must be additive and must not touch `state` or `detail`.

## Milestones

### M1: The unavailable message points only at evidence that exists

**Behavior:**

| Situation | What the Stop report shows | What it must not show |
| --- | --- | --- |
| `kof-mut` cannot be started | `mutation-unavailable`; the reason, including `kof-mut did not run: ENOENT`; a hint to check `command -v kof-mut` | `.agent/tmp/kof-mut-runs/` |
| KofMut ran and gave no usable result (exit 2, foreign report) | as today, including the `.agent/tmp/kof-mut-runs/` pointer | |

The finding is `{ rule: 'mutation-unavailable', where: 'kof-mut' }` in both cases.

**Edits:**

- `scripts/stop-mutation.mjs`:
  - choose the sentence by whether KofMut ran;
  - the smallest way is an additive flag from `mutate`, such as `started: false` on the spawn error path, or a check on that path's result.
- `scripts/mutation-step.mjs`: only if the flag is added there.
- `test/sensors/stop-hook.test.mjs`:
  - a new test with `PATH` pointing at an empty directory, so `kof-mut` cannot be found;
  - extend the existing unavailable test to assert that the exit 2 report still contains `.agent/tmp/kof-mut-runs/`. This is the same contract, made explicit; record it in Progress.

**Validation:** `node --test test/sensors/stop-hook.test.mjs` passes. For the new test, record the red: before the fix, the report contains `.agent/tmp/kof-mut-runs/`.

### M2: Reflow the Portuguese Stop paragraph

**Edit:** in `docs/desenvolvimento.pt_BR.md`, rejoin the words "Se algo falha, o Stop devolve o turno…" so that no line is cut short. Keep the indentation of the list item and roughly the same width as the neighboring lines. Do not change wording.

**Validation:**

- `git diff --word-diff docs/desenvolvimento.pt_BR.md` shows no word changes, only line breaks.
- `npm run docs:sensor` passes.

## Validation

### Acceptance

| # | Criterion | Planned check | Expected evidence |
| --- | --- | --- | --- |
| 1 | Missing `kof-mut` is unavailable, never PASS, and does not point at missing evidence | new test in `stop-hook.test.mjs` with `PATH` set to an empty temporary directory | findings `[{ rule: 'mutation-unavailable', where: 'kof-mut' }]`; `passed: false`; report matches `kof-mut did not run: ENOENT` and `command -v kof-mut`; report does not contain `kof-mut-runs` |
| 2 | Exit 2 still points at the kept evidence | existing unavailable test, one more assertion on the `failed` case | report contains `.agent/tmp/kof-mut-runs/`, and that directory exists in the temporary project |
| 3 | `check` unchanged | `check.test.mjs` and `pre-commit.test.mjs` unchanged | green |
| 4 | Doc paragraph only reflowed | `git diff --word-diff` | no word added or removed |

Criterion 1 must use a `PATH` with no `kof-mut`. The developer machine has a real `kof-mut` in `~/.local/bin`, so leaving `PATH` alone would let the real tool run and the test would prove nothing.

### Commands

Each must exit 0:

    node --test test/sensors/stop-hook.test.mjs
    node --test test/sensors/check.test.mjs test/sensors/pre-commit.test.mjs
    npm run test:sensors
    npm run docs:sensor
    npm run check

### Executor obligations

- Recheck both expectations against the code cited above before editing.
- Record each red and its reason, each command's result, and any criterion left unverified.
- Remove this ExecPlan in the last commit.
- Add a short "Review fixes" section to the PR #56 description, with the tested commit SHA and the results, using `gh pr edit 56 --body-file`. Keep the existing body.

## Progress

- [x] M1: unavailable message points only at existing evidence; new red recorded
  - Expectations rechecked: `mutate` returned on the spawn error path (`scripts/mutation-step.mjs:141`) before `evidence` wrote anything, and `unavailableMutation` always named `.agent/tmp/kof-mut-runs/`.
  - Red: the new test "a kof-mut that cannot start is unavailable and does not point at output it never wrote" failed because the report was `mutation-unavailable: kof-mut did not run: ENOENT; unavailable. … KofMut's output is kept in .agent/tmp/kof-mut-runs/.`, with no `command -v kof-mut` hint.
  - Green: `mutate` adds `started: false` on that path only (`state` and `detail` untouched); `stopMutation` picks the sentence from it. `node --test test/sensors/stop-hook.test.mjs`: 35 pass, 0 fail.
  - The existing unavailable test now also asserts the kept output pointer and that `.agent/tmp/kof-mut-runs` exists. It passed at once, as expected for a contract made explicit. It asserts this for both the exit 2 and the foreign report cases, since both write the evidence before the verdict.
- [x] M2: Portuguese Stop paragraph reflowed without word changes
  - `git diff --word-diff docs/desenvolvimento.pt_BR.md` shows no added or removed word.
- [x] Final validation commands all exit 0
  - `node --test test/sensors/stop-hook.test.mjs`: 35 pass, 0 fail.
  - `node --test test/sensors/check.test.mjs test/sensors/pre-commit.test.mjs`: 33 pass, 0 fail, files unchanged.
  - `npm run test:sensors`: 108 pass, 0 fail.
  - `npm run docs:sensor`: exit 0.
  - `npm run check`: `CHECK: PASS`.
- [ ] ExecPlan removed in the last commit; PR #56 description extended
