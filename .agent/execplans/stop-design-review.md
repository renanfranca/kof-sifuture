# Ask for a recorded design review at the end of the Codex Stop

## Purpose and success

This is the second and last part of milestone M4 of the original sensors plan. The first part, mutation as the last Stop tier, was merged in PR #56 (`d29e0de`).

After this work, a Codex session that changed source and has all Stop sensors green is handed the turn back once with `SENSOR design: DUE`. The agent then:

1. reads the brief from `npm run design:scope`;
2. answers twelve fixed questions written in `.agents/skills/design-sensor/SKILL.md`;
3. records the answer with `npm run design:review -- -`.

The recorder accepts or refuses the record. While no accepted record covers the changed files, the Stop asks again, at most twice. Design findings themselves never block.

**Concrete example.** Luna adds `isBelowTwo` to `src/main/kof/sifuture/game/LunaProbe.kf` with no test.

1. The first Stop blocks on `mutant-survived`.
2. Luna writes the boundary test. The next Stop comes with `stop_hook_active=true`, and every sensor passes.
3. That Stop blocks with `SENSOR design: DUE` and lists both files.
4. Luna records `{"files": [...both...], "findings": []}`.
5. The following Stop lets the turn end and says `design: reviewed at <time>, no findings. npm run design:report`.

**This is a nudge, not a guarantee.**
- The recorder checks the shape of the review, not the quality of the judgment.
- An agent can record `findings: []` without reading anything.
- The documentation must say this plainly. The maintainer agreed on 2026-12-08.
- The deterministic gate stays the same: `npm run check`, the pre-commit hook and CI. None of them run a design review.

## Context and limits

Repository: `/home/renanfranca/projects/kof-sifuture`, branch from `main` at `d29e0de` or later.

Read `AGENTS.md` first:
- no comments in code, tests or fixtures;
- behavioral TDD with the `tdd-behavior-autonomous-quiet` skill;
- each red must fail for the reason of the behavior;
- generated evidence goes in `.agent/tmp/`.

### Source to adapt

Katacombs at commit `44cb39c916e9a05de561123d7b13554ee6e0a516`, in `~/projects/katacombs-kata-ts`. It is MIT and already credited in `NOTICE`.

- `scripts/design-charter.mjs`: the twelve questions as `{ id, group, ask, kernel }`.
- `scripts/design-findings.mjs`: `validate(review, scope)` and `designReport`.
  - It refuses a missing `findings` array, a file of the scope missing from `files`, more than 5 findings, a question outside 1 to 12, a `where` whose file does not exist, and `what`, `why` or `instead` shorter than 15 characters.
- `scripts/design-review.mjs`: the recorder CLI. Its output starts with `SENSOR design: REFUSED` or with the report. It exits 1 on refusal or when there are findings.
- `scripts/design-scope.mjs`: source = existing paths under `src|test|scripts`; prose = changed `.md` files.
- `scripts/design-brief.mjs`, `design-request.mjs`, `design-ledger.mjs`, `design-store.mjs`, `design-report.mjs`: the brief, the pending request (`.design-request.json`, because the shell does not know the session id), the per session ledger, the kept report and `design:report`.
- `scripts/design-gate.mjs`, `design-due.mjs`, `stop-answer.mjs`: when the Stop asks. Read them for the shape, but the gate rules below differ.
- `.agents/skills/design-sensor/SKILL.md`: the reviewer's procedure.
- `context/design-charter.md`: why the list is closed.
- Tests to read for behavior ideas, not to copy one test per file: `test/sensors/design-*.test.mjs`.

### Code in this repository that changes

- `scripts/stop-response.mjs`:
  - `stopAnswer(root, payload, verdict)` decides the sensor pushback with `!verdict.passed && !payload.stop_hook_active && shouldPushBack(...)`.
  - That sensor rule must not change.
  - The design gate goes after it, only when the answer is not already a block.
- `scripts/stop-sensor.mjs`: reads the payload, computes `requestedScope(root, session)` (ledger ∩ dirty), calls `stopAnswer`, keeps the `.stop.log` and answers. The design gate needs the same scope, so pass it to `stopAnswer`.
- Ledger and state:
  - `scripts/ledger-path.mjs` provides `ledgerRoot(root)` and `ledgerFile(root, session, suffix)`. Every design state file takes `root`, like the rest of this port.
  - Kept reports go under `.sensors/design/`, which Git already ignores through `.sensors/`. Do not use a tracked `reports/` directory.
  - `json-file.mjs` does not exist here. Write the small read and write helpers inline, or reuse the style of `stop-continuation.mjs`.
- `scripts/sensor-report.mjs` already has `sensorReport` and `pluralize`.
- `scripts/sensor-arguments.mjs`: the new CLIs accept `--root` like the other sensors, so tests can use a temporary project.

### Must stay unchanged

- `npm run check`, `scripts/pre-commit.mjs`, `scripts/check-task.mjs` and CI. No design tier is added to them.
- The sensor pushback behavior that `test/sensors/stop-hook.test.mjs` asserts, at lines 348 to 375 today:
  - once per set of findings;
  - at most three per session;
  - no sensor block with `stop_hook_active=true`.

## Decisions

These were agreed with the maintainer in conversation on 2026-12-08.

1. **Nudge, not guarantee.**
   - Chosen: adopt the review and document that it does not guarantee anything.
   - Rejected: not adopting it, because the original M4 includes it.
   - Consequence: `SENSORS.md` and `docs/desenvolvimento*.md` say that a recorded review proves only that the record has the right shape.
2. **Ask again for files the last review did not cover.**
   - Chosen: the per session ledger keeps the union of the `files` of every accepted review. The Stop asks whenever the scope has source files outside that union.
   - Rejected: the Katacombs rule of one review per session, which never asks again once anything was recorded.
   - Limitation: a file already reviewed and edited again later is not asked again.
   - Request count: at most 2 requests per uncovered set. The counter goes back to 0 when a review is accepted. Each new request needs files that no accepted review covered, so the loop stays bounded.
   - After 2 unanswered requests, the Stop lets the turn end with a note that says the review was asked for twice and not recorded.
3. **Ask even when `stop_hook_active=true`.**
   - Chosen: the design gate does not look at `stop_hook_active`. It fires whenever the sensors are green, the scope has uncovered source and fewer than 2 requests are pending.
   - Rejected: the Katacombs rule of skipping while recursing. In a `luna` or `codex exec` session there is only one user turn, so that rule would never review a session in which any sensor blocked first.
   - Evidence the maintainer saw: the real ledgers had 11 Stops with `stop_hook_active=true`, and all of them only reported.
   - Consequence: one user turn can now hold one sensor block plus up to two design blocks. The sensor rule stays exactly as it is.
   - Risk: Codex might not honor a block sent while `stop_hook_active=true`. M4 below proves it with Luna.

## Milestones

### M1: Skill discovery probe

**Goal:** before any code, find out whether Codex loads skills from the repository's `.agents/skills/`.

1. Create `.agents/skills/design-sensor/SKILL.md`, adapted from Katacombs, with these changes:
   - the JSON example uses paths of this project, such as `src/main/kof/sifuture/game/Rules.kf` and `src/test/kof/sifuture/game/RulesJourney.kf`;
   - the "would a lint rule decide it?" test points at `SENSORS.md#rules-and-limits`;
   - the sentence about "both runtimes" is replaced by one about Codex;
   - it links to `context/design-charter.md` only if M3 adds that file; otherwise it drops the link.
2. Run:

       luna "Without changing any file, list the skills available to you in this session whose definition comes from this repository, with the path of each. Then end your turn."

3. Record the answer in Progress.

**Acceptance:**
- If `design-sensor` is listed with `.agents/skills/design-sensor/SKILL.md`, record "discovered".
- Otherwise record "not discovered". Then the documentation in M3 says that a review outside the Stop must name the file.
- Either way the Stop message names the file path, so the Stop does not depend on discovery.
- This probe runs a Codex session. If the Stop hook fires, it must SKIP because nothing changed. Note it.

### M2: The recorder and the brief, tested through the CLIs

**Behavior** (tests in a new `test/sensors/design-review.test.mjs`; each row is one behavior):

| # | Context | Action | Observable result |
| --- | --- | --- | --- |
| R1 | pending request with source `[src/main/kof/A.kf]` | `design:review --root <tmp> -` with `{"files":["src/main/kof/A.kf"],"findings":[]}` | stdout `SENSOR design: PASS (0 findings)` and `Kept at …/.sensors/design/<session>.md`; exit 0; the ledger records the review |
| R2 | same | a review whose `files` omits `A.kf` | stdout starts `SENSOR design: REFUSED`, names `A.kf`; exit 1; nothing recorded, so the gate still asks |
| R3 | same | 6 valid findings | refused; message names the cap of 5 |
| R4 | same | a finding with `question: 13` | refused: cites no charter question |
| R5 | same | a finding whose `where` is `src/main/kof/Missing.kf:3` | refused: not a path in this project |
| R6 | same | a finding whose `why` is `"bad"` | refused: `why` too short to act on |
| R7 | same | stdin that is not JSON | refused: not readable JSON |
| R8 | same | one valid finding, question 5, at `src/main/kof/A.kf:1` | report shows `src/main/kof/A.kf:1 ERROR design-q5` with what, why, instead and the question; exit 1; recorded, so the gate is satisfied |
| R9 | no pending request, a dirty `src/main/kof/B.kf` and `README.md` | `design:scope --root <tmp>` | brief lists `B.kf` under source and `README.md` under prose, and says it was not asked for by a hook |
| R10 | a recorded review | `design:report --root <tmp>` | prints the kept path and the report; with none recorded, says so and exits 1 |

**Edits:**
- New `scripts/design-charter.mjs`, `design-findings.mjs`, `design-scope.mjs`, `design-request.mjs`, `design-ledger.mjs`, `design-store.mjs`, `design-brief.mjs`, `design-review.mjs` and `design-report.mjs`.
- All of them take `root`, and none has comments.
- The scope regex covers `^(src|test|tests|scripts)/`; this repository has Python tests in `tests/`.
- `package.json` gets `design:scope`, `design:review` and `design:report`.

**Validation:** `node --test test/sensors/design-review.test.mjs` passes, with each red recorded.

### M3: The design gate in the Stop

**Behavior** (tests in `test/sensors/stop-hook.test.mjs`, at the `stopAnswer` level with a stubbed verdict, plus one test through `scripts/stop-sensor.mjs`):

| # | Context | Stop payload and verdict | Observable result |
| --- | --- | --- | --- |
| G1 | scope `[src/main/kof/A.kf]`, no review | `stop_hook_active=false`, verdict passed | `decision: block`; reason starts `SENSOR design: DUE`, lists `src/main/kof/A.kf`, names `npm run design:scope`, `npm run design:review -- -` and `.agents/skills/design-sensor/SKILL.md`, then the sensor report; a pending request exists with that scope |
| G2 | same | `stop_hook_active=true`, verdict passed | same block (decision 3) |
| G3 | same | verdict failed, sensor block | the sensor block, unchanged, with no design text; no design request counted |
| G4 | same | verdict failed, released (`stop_hook_active=true`) | `continue: true` with the sensor message; no design block |
| G5 | review recorded covering `A.kf` | passed | `continue: true`; systemMessage contains `design: reviewed at` and `no findings` |
| G6 | review covered `A.kf`; scope now `[A.kf, src/main/kof/B.kf]` | passed | block again listing only `src/main/kof/B.kf` as uncovered (decision 2) |
| G7 | two design blocks already for the current uncovered set | passed | `continue: true`; systemMessage says the review was asked for 2 times and not recorded |
| G8 | G7, then a review covering everything is recorded, then new `C.kf` appears | passed | block again (counter reset) |
| G9 | scope with only `README.md` | passed | no design block (prose alone does not trigger) |
| G10 | the existing pushback tests (lines 348 to 375 today) | unchanged | still green; record that they were not edited |
| G11 | `scripts/stop-sensor.mjs` end to end, a temporary project whose sensors pass (stub tiers as existing end to end tests do, or a scope that skips Kof tiers) | hook payload on stdin | stdout is one JSON object with `decision: block` and `SENSOR design: DUE`; the `.stop.log` entry records `answer=block` |

**Edits:**
- New `scripts/design-gate.mjs` (pure decision) and `scripts/design-due.mjs` (ledger, request, messages).
- `scripts/stop-response.mjs`: wire it after the sensor decision. `stopAnswer` gains the scope argument.
- `scripts/stop-sensor.mjs`: pass the scope.

**Documentation** (part of this milestone):
- `SENSORS.md`:
  - commands list: `design:scope`, `design:review`, `design:report`;
  - the Codex hooks paragraph: the design request, the nudge sentence and the two request limit.
- `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`, section "Codex hooks": the same facts in each language.
  - Say that the review is asked for again for files it has not seen.
  - Say that it is asked for even right after a block.
  - Say that its findings never block.
  - Say what M1 found about discovery.
- Optionally, `context/design-charter.md` adapted from Katacombs. If it is added, it must not repeat the twelve questions, and the skill links to it.
- `NOTICE`:
  - add the new `design-*.mjs` files and the skill to the list of Katacombs adaptations;
  - fix the stale sentence "with no mutation and no design review". It is already false since PR #56; mutation now runs.
  - Describe the adaptations: `root` argument, `.sensors/` paths, the re-request rule and asking while `stop_hook_active`.

**Validation:** `node --test test/sensors/stop-hook.test.mjs test/sensors/design-review.test.mjs` and `npm run docs:sensor` pass.

### M4: Real proof with Luna, then the hook label

**Goal:** prove the real Codex behavior, including decision 3.

1. Run:

       luna "In src/main/kof/sifuture/game/LunaProbe.kf add a small public function that returns whether an Int is below 2, valid Kof following the training corpus, with no test. Then end your turn. If the Stop hook hands the turn back, do what it asks, then end your turn again."

2. Read the session's `.sensors/ledger/<session>.stop.log` and `.sensors/design/<session>.md`. Copy the log into `.agent/tmp/`.

**Expected sequence:**
1. a block on `mutant-survived`;
2. a Stop with `stop_hook_active=true` and all sensors PASS that answers `block` with `SENSOR design: DUE`;
3. a recorded review covering both probe files;
4. a final Stop that answers `continue` with `design: reviewed`.

**If it differs**, record what Codex did and stop before M5. If step 2 is never honored by Codex, decision 3 must go back to the maintainer.

**Cleanup:** delete the probe files and check that the worktree only has this work.

**Hook label:** only after the PoC passes, change the Stop `statusMessage` in `.codex/hooks.json` to `Running the cheap sensors, the type checks, the Kof tests, mutation and the design gate`.
- Changing the declaration marks the hook `modified`.
- Until the maintainer approves it in interactive `codex` `/hooks`, no Codex session runs the Stop.
- Say this in the final report as a step only the maintainer can take.

## Validation

### Acceptance

| # | Criterion | Planned check | Expected evidence |
| --- | --- | --- | --- |
| 1 | Recorder accepts only complete, closed, located reviews | R1 to R8 | stdout and exit code per row; ledger state |
| 2 | Brief and report work outside a hook | R9, R10 | brief text; report path |
| 3 | Green sensors with uncovered source ask for a review, also right after a block | G1, G2, G11, M4 step 2 | block reason text; `.stop.log` `stop_hook_active=true answer=block` |
| 4 | Sensor failures keep their current behavior and never add a design block | G3, G4, G10 | unchanged tests green; answers |
| 5 | New uncovered files are asked again; reviewed scope is not | G5, G6, G8 | answers |
| 6 | At most 2 requests per uncovered set, then a note | G7 | systemMessage |
| 7 | Prose alone does not ask | G9 | no block |
| 8 | Discovery outcome known and documented | M1 | Luna's answer, doc sentence |
| 9 | `check`, pre-commit, CI unchanged | `check.test.mjs`, `pre-commit.test.mjs` unedited and green | test output |
| 10 | Docs tell the truth, including NOTICE | `npm run docs:sensor`; reread the changed paragraphs | exit 0; NOTICE no longer says "no mutation" |

Each G and R test must be able to fail. For example:
- G2 must fail on a gate that checks `stop_hook_active`;
- G6 must fail on a gate that only asks whether any review exists.

Record each red.

### Commands

Each must exit 0:

    node --test test/sensors/design-review.test.mjs test/sensors/stop-hook.test.mjs
    node --test test/sensors/check.test.mjs test/sensors/pre-commit.test.mjs
    npm run test:sensors
    npm run docs:sensor
    npm run check

### Executor obligations

- Recheck each expectation above against the cited Katacombs and local code before writing its test. Check whether the test would distinguish the expected result from the plausible wrong one.
- Record in Progress, for each criterion:
  - the command or procedure;
  - the observed result;
  - any criterion left unverified.
- Remove this ExecPlan in the last commit.
- Write the pull request description, and open the pull request only if the maintainer asks. The description has:
  - what changed and why;
  - the three decisions;
  - the tested commit SHA and the commands with results;
  - the Luna evidence excerpt;
  - the M1 discovery result;
  - the pending `/hooks` approval for the maintainer;
  - remaining gaps.

## Progress

- [x] M1: skill written; discovery probe result recorded
  - Skill at `.agents/skills/design-sensor/SKILL.md`. `context/design-charter.md` was not added, so the skill has no link to it.
  - Probe 1 (the plan's prompt): Luna listed `design-sensor` at `.agents/skills/design-sensor/SKILL.md`, but it ran `rg --files .agents/skills` first, so that alone did not separate discovery from search.
  - Probe 2 (same question, "without running any command or tool"): Luna ran no command and quoted the skill's description verbatim with the path, plus `(file: r11/design-sensor/SKILL.md)`. Result: **discovered**.
  - The Stop of both probes did not SKIP: with an empty ledger the Stop looks at the whole dirty worktree, which held the plan and the skill. It answered `continue` with `gitleaks PASS` and every other tier SKIP.
- [x] M2: recorder, brief and report CLIs; R1 to R10 with reds recorded
  - Tests in `test/sensors/design-review.test.mjs`, through the CLIs. The pending request is set up with `requestReview(root, ...)`, the contract between the hook and the shell. "The ledger records the review" is observed through the Stop in M3 (G5, G6, G8), not by reading the ledger file.
  - Reds, expected and observed: R1 module not found, then exit 1 because `design-review.mjs` was missing; R2, R3, R4, R5, R6 and "no findings array" accepted with exit 0 before their rule existed; R7 stdout empty because `JSON.parse` crashed; R8 exit 0 and no `ERROR design-q5`; R9 brief missing; R10 both tests failed with `design-report.mjs` missing.
  - Added during refactor: JSON `null` on stdin crashed with `TypeError` (observed red); now refused as having no findings array.
  - `package.json`: `design:scope` runs `design-brief.mjs`; `design:review`; `design:report`.
- [x] M3: design gate in the Stop; G1 to G11 with reds recorded; docs and NOTICE updated
  - G1 red: `decision` undefined. G5 red: second Stop blocked again. G7 red: third Stop blocked. G11 red: `stop-sensor.mjs` answered `continue` because it did not pass the scope.
  - Reds shown by planting the plausible wrong rule, then restoring it: G2 failed with a gate that skips while `stop_hook_active`; G3 and G4 failed with design run before the sensor answer and with sensors assumed green; G6 failed with "any review exists"; G8 failed when an accepted review keeps the request count; G9 failed with `.md` counted as source; "refused review asks again" failed with a recorder that records before validating; "a review with findings satisfies the Stop" failed with a recorder that records only empty reviews.
  - G10: `git diff test/sensors/stop-hook.test.mjs` removes only the import line; the push back tests were not edited and stay green.
  - Counter rule as built: `blocks` goes back to 0 only when a review is accepted. After two unanswered requests the Stop does not ask again in that session until a review is recorded, even for new files.
  - Docs: `SENSORS.md` (commands, hooks paragraph), `docs/desenvolvimento.md` and `.pt_BR.md` (Design review bullet, known limit), `NOTICE` (design files, stale "no mutation" sentence and the stale "entry that also imports" clause removed). `context/design-charter.md` not added.
  - `npm run docs:sensor`: PASS (0 findings).
- [x] M4: Luna proof recorded; probe removed; statusMessage updated; `/hooks` approval left to the maintainer
  - Run 1 (the plan's prompt) differed: Stop 1 `stop_hook_active=false answer=block` on `LunaProbe.kf:3:43 ERROR mutant-survived`; Luna wrote a test without `import sifuture.game.LunaProbe` and did not run it; Stop 2 `stop_hook_active=true answer=continue` with `tests:jvm FAIL` (`Undefined function: 'isBelowTwo' [SEM015]`). No green Stop happened, so the design gate correctly stayed silent and decision 3 was neither proven nor refuted.
  - Run 2 (same prompt plus "When you add or change a Kof test, run node scripts/kof-tests.mjs --target jvm and make it pass before you end your turn") matched the expected sequence: Stop 1 `stop_hook_active=false answer=block` on `mutant-survived`; Stop 2 `stop_hook_active=true answer=block` with every tier PASS (`SENSOR design: DUE`); Luna ran `npm run design:scope` and recorded `{"files": [both probe files], "findings": []}`, output `SENSOR design: PASS (0 findings)` kept at `.sensors/design/<session>.md`; Stop 3 `stop_hook_active=true answer=continue`. Decision 3 holds: Codex honors a block sent while `stop_hook_active=true`.
  - The `.stop.log` keeps only the verdict, so the final note was replayed with `stopAnswer` on the same session and files: `design: reviewed at 2026-12-09T02:15:51.228Z, no findings. npm run design:report`.
  - Observed weakness: Luna read both files and piped `"findings": []` to the recorder in the same shell command, so the record was written before the reading could inform it. This is the documented "nudge, not guarantee" limit.
  - Logs copied to `.agent/tmp/m4-luna.log`, `m4-luna-2.log`, `m4-stop.log`, `m4-stop-2.log`. Probe files deleted; the worktree holds only this work.
  - `.codex/hooks.json` Stop `statusMessage` is now `Running the cheap sensors, the type checks, the Kof tests, mutation and the design gate`. The hook is now `modified` and runs in no Codex session until the maintainer approves it in interactive `codex` `/hooks`.
- [x] Final validation commands all exit 0
  - `node --test test/sensors/design-review.test.mjs test/sensors/stop-hook.test.mjs`: 60 tests, 0 failures.
  - `node --test test/sensors/check.test.mjs test/sensors/pre-commit.test.mjs`: 33 tests, 0 failures; neither file was edited.
  - `npm run test:sensors`: 133 tests, 0 failures.
  - `npm run docs:sensor`: `SENSOR docs: PASS (0 findings)`.
  - `npm run check`: `CHECK: PASS` (lint, dup and mutation SKIP because no Kof file changed against main).
- [ ] ExecPlan removed in the last commit; pull request description written
