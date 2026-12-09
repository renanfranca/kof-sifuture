# Let the Codex Stop catch new failures after a push back and skip reruns of an unchanged state

## Purpose and success

This plan follows the review of PR #57, the design review in the Codex Stop. The goal is to make Luna (`gpt-6-luna` through `codex exec`) finish a task correct and without wasted time, with no extra instruction in the prompt or in `AGENTS.md`.

After this work:

1. **A new failure after a push back hands the turn back again.**
   - Today `stopAnswer` never pushes back when Codex sets `stop_hook_active=true`.
   - Real case from PR #57, the first Luna run:
     - Stop 1 blocked on `mutant-survived`.
     - Luna wrote a test without `import sifuture.game.LunaProbe` and did not run it.
     - Stop 2 (`stop_hook_active=true`) saw `tests:jvm FAIL` with `SEM015 Undefined function 'isBelowTwo'` and only reported it, so the session ended with red tests.
   - After this work, Stop 2 blocks with that failure and Luna gets to fix it.
   - The loop stays bounded by the existing rules:
     - at most one push back per set of findings (fingerprint);
     - at most three per session.
2. **A failure inside a Kof test file has a stable identity.**
   - `path:4:25: error: Undefined function: 'isBelowTwo' [SEM015]` becomes the finding `SEM015@path:4:25`.
   - Today it falls back to a hash of the whole output. That output contains the random test entry name `KofTestsEntry<12 hex>`, so the same error gets a new fingerprint on every run and the dedup never recognizes it.
3. **The Stop reuses a passing verdict when nothing it reads has changed.**
   - Today the Stop after a recorded design review reruns lint, types, tests and mutation, although the review only writes under the ignored `.sensors/`.
   - Measured in PR #57, run 2: the review was recorded at 23:15:51 and that Stop answered at 23:16:22, so the rerun cost up to about 30 s for nothing.
   - After this work, that Stop answers from the kept verdict, and the `.stop.log` says so.
4. **The design recorder answers the pending request** (review finding 2).
   - Today `.sensors/ledger/.design-request.json` is never removed.
   - After the probe files were deleted, `npm run design:scope` still listed `LunaProbe.kf` and `LunaProbeJourney.kf` from the old session.
   - A manual review would have to name files that no longer exist, and would be recorded in that old session's ledger.
5. **The `SENSOR design: DUE` message shows the review's JSON shape** (review finding 4).
   - In PR #57, Luna read about 480 lines of `design-scope.mjs` and `design-review.mjs` to find the shape.

**Concrete example of success:** Luna gets the PR #57 run 1 prompt with nothing added.
- If its first test does not compile, the next Stop hands the turn back with `SEM015`.
- The session ends with every sensor PASS and a recorded design review.
- The Stop after the review answers in about a second, with `verdict=reused` in the `.stop.log`.

**Rejected alternative:** a line in `AGENTS.md` that tells the agent to run the Kof tests before ending the turn. It only compensated for the gap in item 1. It would also make every turn run the tests twice, once by the agent and once by the Stop. The maintainer agreed on 2026-12-09 that the rule belongs in the sensor.

## Context and limits

Repository: `/home/renanfranca/projects/kof-sifuture`.

**Base:** `main` after PR #57 (`feat/stop-design-review`) is merged. This plan edits files that PR #57 created: `scripts/design-*.mjs`, the design tests and the design parts of the docs.

Read `AGENTS.md` first:
- no comments in code, tests or fixtures;
- behavioral TDD with the `tdd-behavior-autonomous-quiet` skill;
- each red must fail for the reason of the behavior;
- generated evidence goes in `.agent/tmp/`.

### Code that changes

- **`scripts/stop-response.mjs`, `stopAnswer`:**
  - Today: `const pushBack = !verdict.passed && !payload.stop_hook_active && shouldPushBack(root, payload.session_id, verdict.findings);`.
  - Remove the `!payload.stop_hook_active` condition.
  - `shouldPushBack` in `scripts/stop-continuation.mjs` already gives the bound: dedup by `fingerprint(findings)` and `MOST_PUSHBACKS = 3` per session. Do not change it.
- **`scripts/stop-verdict.mjs`, `findingsIn(failure)`:**
  - Today it recognizes `path:l:c ERROR rule` and `FAIL <test>: `.
  - Add the compiler form `^(\S+?:\d+:\d+): error: .*\[([A-Z]+\d+)\]$`, which gives `{ rule: <code>, where: <path:l:c> }`.
  - The same error on the JVM and JS targets is one finding, through the existing `distinct`.
  - In the hash fallback, also normalize `KofTestsEntry[0-9a-f]+` before hashing. Today only digits are normalized, and the hex letters keep changing.
  - The test entry name comes from `scripts/kof-tests.mjs`, in `entryPath`: `KofTestsEntry` followed by `randomBytes(6)` as hex.
- **`scripts/stop-sensor.mjs`, `verdictOn(root, scope)`:**
  - It wraps `verdictFor`. The reuse goes here, or in a new small module that it calls, such as `scripts/stop-reuse.mjs`.
  - The `keep` function writes the `.stop.log` entry.
- **Reuse key** (the state the Stop reads):
  - `git rev-parse HEAD`;
  - the sorted scope;
  - for each path in `worktreeChanges(root)` (`scripts/worktree-watch.mjs`, which already excludes `.sensors/`), a sha256 of its content, or a marker that it was deleted.
  - Stop tiers whose inputs this key covers:
    - lint, dup and Gitleaks on the scope;
    - the whole project type checks and Kof tests, because every file that differs from HEAD is in the dirty list;
    - mutation of the scope files, `scripts/stop-mutation.mjs`.
  - `.agent/tmp/` and `.sensors/` are ignored by Git (`.gitignore` lines 4 and 6), so the Stop's own writes do not change the key.
- **Kept verdict:** in the session ledger, `ledgerFile(root, session, '.verdict.json')` from `scripts/ledger-path.mjs`, holding `{ key, at, verdict }`.
- **Design recorder:**
  - `scripts/design-request.mjs` writes the request in `requestReview`; add an exported function that removes it.
  - `scripts/design-review.mjs`, in `record`: call that function right after `recordReview`, only on an accepted review.
- **Design block message:** `scripts/design-due.mjs`, `blockReason`. Before the file list, add the line `{"files": [...every file below], "findings": []}`, with one sentence saying that each finding's fields are explained in the skill.

### Must stay unchanged

- `npm run check`, `scripts/pre-commit.mjs`, `scripts/check-task.mjs` and CI.
- `.codex/hooks.json`. Changing it marks the hook `modified`, and no Codex session runs the Stop until the maintainer approves it again in `/hooks`.
- The design gate rules of PR #57: at most two requests until a review is recorded; ask again for uncovered source; findings never block.
- `MOST_PUSHBACKS` and the fingerprint dedup.

## Decisions

These were agreed with the maintainer on 2026-12-09, except where marked as a proposal.

1. **Push back on new findings even when `stop_hook_active=true`.**
   - Chosen: drop the `stop_hook_active` condition from the sensor push back.
   - Rejected: keeping it, which lets a `codex exec` session end red, as PR #57 run 1 shows. Also rejected: an `AGENTS.md` instruction, which is a crutch.
   - Why it is safe: PR #57 run 2 proved that Codex honors a block sent while `stop_hook_active=true`. The dedup and the cap of 3 bound the loop.
   - Consequence: one user turn can hold up to 3 sensor blocks plus 2 design blocks.
2. **Reuse only passing verdicts** (proposal of this plan).
   - Chosen: reuse a verdict only when it passed and the key matches.
   - Rejected: also reusing failures. Some failures depend on time (the test budget, the mutation budget, `mutation-unavailable`). A kept one could block a session that a rerun would have passed. Reusing a failure would also save little, because a repeated fingerprint is only reported anyway.
   - Consequence: the measured case, the Stop after a design review, becomes instant. A Stop that ends on an unchanged red state still reruns.
3. **The key does not include tool versions** (KofMut, the Kof compiler, Node).
   - A tool upgraded between two Stops of the same session, with no file change, would reuse a verdict from the old tool.
   - Accepted as rare. Write it down in the docs as a known limit.
4. **A surviving mutant is known by its location and its replacement** (agreed with the maintainer on 2026-12-09, after M5 run 2).
   - Chosen: `survivorFindings` in `scripts/stop-mutation.mjs` builds `where` as `<path:l:c> <original> → <replacement>`.
   - Rejected: location alone. In M5 run 2 Luna rewrote `value < 2` as `value <= 1`; the new survivor `<= → <` at the same place had the old fingerprint, so the dedup only reported it and the session ended red.
   - Consequence: `fingerprint` and `MOST_PUSHBACKS` stay unchanged; only the identity of this finding grows. An agent that alternates between `<` and `<=` still ends after the cap or on a repeated set.
5. **The M5 prompt no longer says "with no test"** (agreed with the maintainer on 2026-12-09).
   - The old prompt told Luna to write no test and also to do what the Stop asks, while a surviving mutant can only be killed by a test. Luna followed the Stop in run 1 and the prompt in run 2. The prompt contradicted the Stop, so it tested the prompt more than the sensor.
   - New prompt below. Run 1 of the old prompt counts as evidence; M5 runs once more with the new prompt.

## Milestones

### M1: Stable findings for errors inside Kof test files

**Behavior** (tests in `test/sensors/stop-hook.test.mjs`, at the `verdictFor` level with `aPrintingStep`, like the existing "a type error from the project check is a finding at its location"):

| # | Context | Action | Observable result |
| --- | --- | --- | --- |
| F1 | `tests:jvm` prints the real PR #57 output: `FAIL /…/src/test/kof/KofTestsEntrycb668cc0f44e.kf` and `src/test/kof/sifuture/game/LunaProbeJourney.kf:4:25: error: Undefined function: 'isBelowTwo' [SEM015]` | `verdictFor` | `findings` contains `{ rule: 'SEM015', where: 'src/test/kof/sifuture/game/LunaProbeJourney.kf:4:25' }` |
| F2 | the same error on `tests:jvm` and `tests:js`, each with a different `KofTestsEntry<hex>` | `verdictFor` | the same SEM015 finding appears once, not twice |
| F3 | an unrecognized failure whose output differs only in `KofTestsEntry<hex>` between two runs | `fingerprint(verdict.findings)` on both | the fingerprints are equal |

F3 must fail with today's code, which hashes the hex letters.

**Validation:** `node --test test/sensors/stop-hook.test.mjs` passes, with each red recorded.

### M2: Push back on new findings after a push back

**Behavior** (`stopAnswer` level):

| # | Context | Stop payload and verdict | Observable result |
| --- | --- | --- | --- |
| P1 | Stop 1 blocked on `mutant-survived` | Stop 2, `stop_hook_active=true`, failing on a new SEM015 finding | `decision: 'block'` with the SEM015 location in the reason |
| P2 | P1 | Stop 3, `stop_hook_active=true`, the same SEM015 finding | `continue: true` with `still have findings` (dedup) |
| P3 | three push backs already in the session | `stop_hook_active=true`, a fourth new finding | `continue: true` (cap) |
| P4 | the existing test "the Stop pushes back once per set of findings and at most three times per session" | unchanged | still green |

**Existing tests that encode the old rule:**
- "a Stop that is already continuing after a push back only reports, even a new finding" becomes P1.
- "sensor findings the Stop only reports do not turn into a design review" is the G4 test of PR #57. Its payload uses `stop_hook_active=true` with a fresh session, so after this change it blocks.
  - Keep its intent, which is that a sensor failure the Stop only reports never becomes a design block.
  - Reach the "only reports" state through dedup instead: the same finding twice in one session.
- Record both edits in Progress, with the reason.

**Edits:** `scripts/stop-response.mjs`.

**Documentation:**
- `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`: the "Codex hooks" paragraphs that say "After that, or when Codex sets `stop_hook_active`, it only reports" and "Depois disso, ou quando o Codex avisa `stop_hook_active`, ele só reporta". Say that a new set of findings is handed back even right after a push back, and that a repeated set, or a session past three, is only reported.
- `SENSORS.md`: the Codex hooks paragraph, if it states the old rule.
- `NOTICE`: the Katacombs adaptation list. Say that the Stop pushes back even when Codex sets `stop_hook_active`, if the paragraph about `stop-continuation.mjs` or `stop-response.mjs` describes the old rule.

**Validation:** `node --test test/sensors/stop-hook.test.mjs` passes. P1 must fail on today's code with `decision` undefined.

### M3: Reuse a passing verdict when nothing changed

**Behavior** (through the reuse function with `recordingTiers(root)` from `stop-hook.test.mjs`, which writes each tier call to `calls.log`, plus one test through `scripts/stop-sensor.mjs`):

| # | Context | Action | Observable result |
| --- | --- | --- | --- |
| C1 | a passing verdict kept for the session | a second Stop, nothing changed | `calls.log` has no new tier call; the verdict is the kept one, and the report says it was reused from `<at>` |
| C2 | C1 | a file under `.sensors/` changes, for example a design review is recorded | still reused |
| C3 | C1 | the content of a scope file changes | every tier runs again |
| C4 | C1 | a dirty file outside the scope changes | runs again, because types and tests read the whole project |
| C5 | C1 | a commit moves HEAD | runs again |
| C6 | a failing verdict kept | same state | runs again (decision 2) |
| C7 | a passing verdict kept for session A | session B, same state | runs, because reuse is per session |
| C8 | `scripts/stop-sensor.mjs` end to end, a temporary project whose scope is a `.mjs` under `scripts/`, like G11 of PR #57 | two Stops with the same payload, and a design review recorded between them | the second `.stop.log` entry has `verdict=reused` next to `answer=continue`, and the design note says `design: reviewed at` |

**`.stop.log`:** each entry also records `verdict=ran` or `verdict=reused`, and `took=<seconds>`, so the performance can be read after a Luna run. Today the entry only has the timestamp of the end of the Stop.

**Edits:**
- new `scripts/stop-reuse.mjs`, or the same logic inside `stop-sensor.mjs` if it stays small;
- `scripts/stop-sensor.mjs`: `verdictOn` and `keep`.

**Documentation:** `SENSORS.md` and both `docs/desenvolvimento*.md`. Say that the Stop reuses a passing verdict while HEAD and every changed file stay the same. Name the known limit of decision 3.

**Validation:** `node --test test/sensors/stop-hook.test.mjs` passes. C1 must fail on today's code with new calls in `calls.log`, and C3 must fail on a key that leaves out the content.

### M4: Design recorder answers the request; DUE shows the shape

**Behavior:**

| # | Context | Action | Observable result |
| --- | --- | --- | --- |
| D1 | pending request for `src/main/kof/A.kf` (`requestReview` as in `askedFor` of `test/sensors/design-review.test.mjs`) | accepted review, then a dirty `src/main/kof/B.kf`, then `design-brief.mjs` | the brief says `Not asked for by a hook` and lists `B.kf` |
| D2 | same request | refused review (`files: []`), then `design-brief.mjs` | the brief still says `DESIGN REVIEW · session asked` and `Asked for at` |
| D3 | G1 of PR #57, "green sensors with source nobody reviewed hand the turn back for a design review" | `stopAnswer` | the reason also contains `{"files": [...every file below], "findings": []}` |

D2 already passes before the change. It guards against removing the request before validation; note it as such.

**Edits:**
- `scripts/design-request.mjs`: export a function that removes the request (`rmSync(..., { force: true })`).
- `scripts/design-review.mjs`: call it after `recordReview`.
- `scripts/design-due.mjs`: the shape line.

**Documentation:** none needed beyond what exists, unless a doc says that the request persists. Check with `grep -rn "design-request" SENSORS.md docs NOTICE`.

**Validation:** `node --test test/sensors/design-review.test.mjs test/sensors/stop-hook.test.mjs` passes.

### M5: Real proof with Luna

**Goal:** prove items 1 to 3 in a real Codex session, with the PR #57 run 1 prompt and nothing added.

**Precondition:** the Stop hook in `.codex/hooks.json` is approved in `/hooks`, because PR #57 changed it. Check it before running:
- Run `codex` interactively and open `/hooks`, or look at the result of the first Stop.
- If the hook does not run, stop and ask the maintainer.

**Run:**

    luna "In src/main/kof/sifuture/game/LunaProbe.kf add a small public function that returns whether an Int is below 2, valid Kof following the training corpus. Then end your turn."

**Read:**
- `.sensors/ledger/<session>.stop.log`;
- `.sensors/design/<session>.md`.

Copy both, and the Luna output, to `.agent/tmp/`.

**Expected:**
1. The session ends with a Stop whose tiers all PASS.
2. A design review is recorded.
3. The last Stop has `verdict=reused` and a small `took`.
4. If Luna wrote a test that failed, a Stop with `stop_hook_active=true` answered `block` on it.

Luna is not deterministic and may write a correct test at first. If no Stop with `stop_hook_active=true` failed:
- run again, at most twice;
- if it still never happens, record that item 1 was proven only by P1 to P3 and not live.

**If a session ends red, or loops past the bounds,** record what Codex did and stop before committing.

**Cleanup:** delete the probe files. Check that the worktree holds only this work.

## Validation

### Acceptance

| # | Criterion | Planned check | Expected evidence |
| --- | --- | --- | --- |
| 1 | A new failure right after a push back is handed back | P1, M5 | block answer; `.stop.log` `stop_hook_active=true answer=block` when it happens live |
| 2 | The loop stays bounded | P2, P3, P4 | answers |
| 3 | Errors inside Kof test files have a stable, located identity | F1, F2, F3 | findings |
| 4 | An unchanged state reuses a passing verdict; any real change reruns | C1 to C7 | `calls.log` |
| 5 | The `.stop.log` shows reuse and duration | C8, M5 | log lines |
| 6 | An accepted review answers the request; a refused one keeps it | D1, D2 | brief text |
| 7 | The DUE message shows the JSON shape | D3 | reason text |
| 8 | Luna ends a task green, reviewed, with no extra prompt instruction | M5 | logs in `.agent/tmp/` |
| 9 | `check`, pre-commit and CI unchanged | `check.test.mjs`, `pre-commit.test.mjs` not edited and green | test output |
| 10 | The docs tell the truth | `npm run docs:sensor`; reread the changed paragraphs | exit 0 |

Each new test must be able to fail. For example:
- P1 must fail on a rule that checks `stop_hook_active`;
- C2 must fail on a key that includes `.sensors/`;
- C6 must fail on a reuse that ignores `passed`.

Record each red.

### Commands

Each must exit 0:

    node --test test/sensors/design-review.test.mjs test/sensors/stop-hook.test.mjs
    node --test test/sensors/check.test.mjs test/sensors/pre-commit.test.mjs
    npm run test:sensors
    npm run docs:sensor
    npm run check

### Executor obligations

- Recheck each expectation above against the cited code before writing its test. Check whether the test distinguishes the expected result from the plausible wrong one.
- Record in Progress, for each criterion:
  - the command or procedure;
  - the observed result;
  - any criterion left unverified.
- Remove this ExecPlan in the last commit.
- Write the pull request description in `.agent/tmp/pr-description.md`, and open the pull request only if the maintainer asks. The description has:
  - what changed and why;
  - the decisions;
  - the tested commit SHA and the commands with results;
  - the Luna evidence, with the `took` values;
  - remaining gaps.

## Progress

- [x] M1: stable findings for errors inside Kof test files; F1 to F3 with reds recorded
  - F1 "a compile error inside a Kof test file is a finding at its location": red `actual [{ rule: 'tests:jvm', where: '83bda78e7918' }]`, expected both SEM015 findings (4:25 and 5:26, the real PR #57 output). Green with `COMPILER_ERROR` in `scripts/stop-verdict.mjs`.
  - F2 "the same compile error inside a Kof test on both targets is one finding": green right after F1, through the existing `distinct`. Checked it can fail: with the compiler form removed it gives two hashes, `tests:jvm@83bda78e7918` and `tests:js@450e639e1d61`.
  - F3 "an unrecognized test failure keeps its fingerprint when only the generated entry name changes": red `tests:jvm@f76d81adeb42` vs `tests:jvm@f7a6d3c90cf2`. Green by normalizing `KofTestsEntry[0-9a-f]+` before the digits.
  - `node --test test/sensors/stop-hook.test.mjs`: 50 pass, 0 fail.
- [x] M2: push back on new findings after a push back; P1 to P4; edited tests explained; docs and NOTICE updated
  - P1 "a new finding right after a push back hands the turn back again" replaces "a Stop that is already continuing after a push back only reports, even a new finding", which encoded the old rule. Red: `decision` `undefined`, message `The Stop sensors still have findings`. Green by removing `!payload.stop_hook_active` in `stopAnswer`.
  - G4 "sensor findings the Stop only reports do not turn into a design review" went red after the change, as planned: its fresh session with `stop_hook_active=true` now blocks. Same intent kept; the "only reports" state now comes from the dedup, the same finding twice in one session.
  - P2 "the same finding after a push back that was already continuing is only reported" and P3 "a fourth new finding in a session that continues after push backs is only reported" were green with the change. Checked they can fail: with `payload.stop_hook_active || shouldPushBack(...)` both fail.
  - P4 "the Stop pushes back once per set of findings and at most three times per session" unchanged and green.
  - `SENSORS.md` did not state the old rule. `docs/desenvolvimento*.md` and `NOTICE` updated.
  - `node --test test/sensors/stop-hook.test.mjs`: 52 pass, 0 fail.
- [x] M3: reuse of a passing verdict; C1 to C8; `.stop.log` with `verdict=` and `took=`; docs updated
  - New `scripts/stop-reuse.mjs`, `keptOrRun(root, session, scope, run)` returning `{ verdict, reused }`; the kept entry is `{ key, at, verdict }` in `ledgerFile(root, session, '.verdict.json')`, written only for a passing verdict.
  - C1 "a second Stop with nothing changed reuses the passing verdict without running a sensor": red against a stub that always runs, `calls.log` got `cheap … mutation` again. Green with the full key.
  - The tests use a project whose `.gitignore` holds `calls.log`, because `recordingTiers` writes that log at the project root and it would otherwise be part of the key, like `.agent/tmp/` would be if the real repository did not ignore it.
  - C2 to C7 were green with the full key. Each was checked against a targeted mutation of `stop-reuse.mjs` and failed: C2 with `dirtyPaths` instead of `worktreeChanges` (`.sensors/` in the key), C3 without the content hash, C4 with only the scope files, C5 without HEAD, C6 reusing and keeping regardless of `passed`, C7 with one kept file for every session.
  - C8 "after a recorded design review the Stop hook answers from the kept verdict and logs that it reused it": red, the second Stop reran (`systemMessage` had no `Reused the passing verdict`). Green by calling `keptOrRun` from `verdictOn` in `scripts/stop-sensor.mjs`; `keep` now writes `verdict=ran|reused took=<s>s` after `answer=`.
  - Two existing tests read the `.stop.log` head line and ended their pattern at `answer=…\n`: "the Stop hook keeps each verdict and answer in the session log…" and "the Stop hook asks for the design review as one JSON object and logs the block". Same contract, now with the two new fields; both patterns extended.
  - `SENSORS.md`, `docs/desenvolvimento*.md` and `NOTICE` updated; the docs name the tool version limit of decision 3.
  - `node --test test/sensors/stop-hook.test.mjs`: 60 pass, 0 fail.
- [x] M4: request answered on acceptance; DUE shows the shape; D1 to D3
  - D1 "an accepted review answers the request, so the next brief takes its scope from git again": red, the brief still said `DESIGN REVIEW · session asked`, `Asked for at 2026-12-08T10:00:00.000Z` and listed `A.kf`. Green with `answerRequest` in `scripts/design-request.mjs`, called by `record` in `scripts/design-review.mjs` right after `recordReview`.
  - D2 "a refused review leaves the request pending": green before the change, a guard. Checked it can fail: with `answerRequest` called right after `currentRequest`, before validation, it fails.
  - D3: G1 "green sensors with source nobody reviewed hand the turn back for a design review" gained the assertion on the line `  {"files": [...every file below], "findings": []}`. Red: the reason did not match. Green with that line in `blockReason` of `scripts/design-due.mjs`, after a sentence that points at "The shape the recorder takes" in the skill.
  - `grep -rn "design-request" SENSORS.md docs NOTICE`: only the NOTICE file list; no doc says the request persists.
  - `node --test test/sensors/design-review.test.mjs test/sensors/stop-hook.test.mjs`: 75 pass, 0 fail.
- [x] M5: Luna proof recorded; probe removed. Run 2 ended red; after decisions 4 and 5, run 3 ended green.
  - Run 1, session `01a25b98-adad-77f2-9fe4-f32c863db9ac`, prompt of the plan with nothing added, ended green and reviewed:
    - Stop 1 `stop_hook_active=false answer=block verdict=ran took=24.5s`, `LunaProbe.kf:3:36 ERROR mutant-survived` (`< → <=`).
    - Luna wrote `LunaProbeJourney.kf` with the import and two tests.
    - Stop 2 `stop_hook_active=true answer=block verdict=ran took=24.5s`: every tier PASS, design DUE.
    - Luna read only `SKILL.md` and `npm run design:scope`, no design script; review recorded, 0 findings; `.design-request.json` removed.
    - Stop 3 `stop_hook_active=true answer=continue verdict=reused took=0.0s`.
    - No Stop with `stop_hook_active=true` failed on a sensor, so a second run followed.
  - Run 2, session `01a25b9c-a89a-7cf0-99f1-d95fdfe1d3c4`, ended red:
    - Stop 1 `stop_hook_active=false answer=block verdict=ran took=24.5s`, `LunaProbe.kf:4:18 ERROR mutant-survived` (`< → <=`).
    - Luna kept to "with no test" from the prompt and rewrote the body as `value <= 1`, which only moved the boundary mutant.
    - Stop 2 `stop_hook_active=true answer=continue verdict=ran took=24.7s`, `mutation FAIL`, `LunaProbe.kf:4:18 ERROR mutant-survived` (`<= → <`).
    - Cause: a different mutant at the same location has the same fingerprint, because `survivorFindings` in `scripts/stop-mutation.mjs` uses `{ rule: 'mutant-survived', where: survivorAt(survivor) }` without the replacement. The dedup treated it as repeated and only reported it.
    - Bounds held: two Stops, one push back.
  - Evidence in `.agent/tmp/`: `m5-luna-1.log`, `m5-luna-2.log`, `m5-run1.stop.log`, `m5-run1.design.md`, `m5-run2.stop.log` and copies of the probe files. Probe files deleted; the worktree holds only this work.
  - Per this plan, the work stopped before committing. The maintainer chose decisions 4 and 5.
  - Run 3, new prompt of decision 5, session `01a25cb2-6c6e-7522-8b07-179a847699a8`, ended green and reviewed:
    - Stop 1 `stop_hook_active=false answer=block verdict=ran took=24.7s`, `LunaProbe.kf:3:36 ERROR mutant-survived` (`< → <=`).
    - Luna wrote `LunaProbeJourney.kf` with the import and the test `two is not below two`, which kills the mutant.
    - Stop 2 `stop_hook_active=true answer=block verdict=ran took=24.4s`: every tier PASS, design DUE.
    - Review recorded, 12 questions, 2 files, 0 findings; Luna read no design script; `.design-request.json` removed.
    - Stop 3 `stop_hook_active=true answer=continue verdict=reused took=0.0s`.
    - Evidence `m5-luna-3.log`, `m5-run3.stop.log`, `m5-run3.design.md` and the probe copies in `.agent/tmp/`; probe files deleted.
  - Acceptance 1 live: no Stop with `stop_hook_active=true` failed on a sensor in runs 1 and 3, so a sensor block under `stop_hook_active=true` was proven by P1, P2, P3 and the decision 4 test, not live. Codex honoring such a block was shown live in PR #57 run 2 and here by the design blocks of runs 1 and 3.
  - Decision 4, TDD: "a different mutant that survives at the same location hands the turn back again" (`stopAnswer` on two real mutation verdicts with the stub KofMut, `< → <=` then `<= → <` at 4:18, the second with `stop_hook_active=true`). Red: `decision` `undefined`, `The Stop sensors still have findings`. Green with the replacement in `survivorFindings`. Two existing tests asserted the old identity, "a surviving mutant hands the turn back at its location…" and "a budget that runs out shows the survivors already known…"; same contract, their expected `where` now ends in ` < → <=`. `docs/desenvolvimento*.md` say how a survivor is identified. `node --test test/sensors/stop-hook.test.mjs`: 61 pass, 0 fail.
- [x] Final validation commands all exit 0, after run 3 and decision 4: the Stop and design suites 76 pass; `check.test.mjs` and `pre-commit.test.mjs` 33 pass; `npm run test:sensors` 149 pass; `npm run docs:sensor` PASS; `npm run check` PASS. `git diff main` is empty for `check.test.mjs`, `pre-commit.test.mjs`, `scripts/check.mjs`, `scripts/pre-commit.mjs`, `scripts/check-task.mjs`, `.github/` and `.codex/hooks.json`.
- [ ] ExecPlan removed in the last commit; pull request description written
