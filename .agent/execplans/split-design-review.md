# Test the split: Luna executes, Sol reviews the design, Luna fixes

## Purpose and success

`.agent/design-review-luna.md` showed two problems. Luna (`gpt-6-luna`) reviewing its own work never finds a planted design problem. Sol (`gpt-6.2-sol`) usually finds it, but may end the turn without fixing it, because a design finding never holds the turn.

This work tests by hand, before building anything, a cycle in which the reviewer is not the author:

1. Luna does an ordinary task and ends its turn with the hooks as they are today.
2. Sol, in a separate read-only session, reviews the result.
3. If Sol reports findings, Luna gets them in its same session, worded like a Stop that hands the turn back, and fixes or rejects them.
4. If Luna changed the code, Sol reviews once more. This measures whether the cycle converges; it starts no new round.

Success is a trustworthy answer, not a good score: six valid runs, classified by the rules below, in a short versioned note. A split that does not work is a result, not a failure of this work.

## Context and limits

- Planted files, prompts and helper scripts of scenarios A and B are in `.agent/tmp/sol-design-review/`, ignored by Git. Reuse the planted files and prompts byte for byte.
- Work on the existing branch `docs/agent-notes` (open PR #59). Do not create another branch: the note being updated exists only there.
- Change nothing in `scripts/`, `.agents/`, `.codex/`, `AGENTS.md`, `src/`, `test/`, or the user's `~/.codex/`. Planted files exist only during a run and are never committed. Building the split into the Stop is a later decision.
- There is no production behavior to implement, so no TDD cycle applies.
- Do not edit PR #59 on GitHub and do not merge it.
- Cost: Luna's first turn took 2 to 7 minutes and 50 to 137 thousand tokens. The cost of a review and of a fix is unknown; measuring it is part of the work.

How the hooks behave here, read from the scripts at `3646c8d`:

- When a session has no recorded change of its own, `requestedScope` in `scripts/stop-verdict.mjs` falls back to every dirty file. A reviewer with hooks on would therefore be asked for its own `SENSOR design: DUE`. Run Sol with `SENSORS=git`, which turns the agent sensors off.
- The files already reviewed are kept in `.sensors/ledger/<session>.design.json`. Leave Luna's ledger in place until the whole cycle ends, or its second turn loses its state.
- `npm run design:report` shows the last kept review, which is Luna's own. Move it away before Sol reviews.
- The user's default Codex model is Sol, so `codex exec resume` must be given `-m gpt-6-luna` explicitly.

## Decisions

1. **The runs use `docs/agent-notes` temporarily moved back to `3646c8d`.** Its current head contains notes that reveal the test. The Luna and Sol runs used this same branch, commit and lack of upstream. Every hidden commit is already on `origin/docs/agent-notes`.
2. **A control scenario C with nothing wrong.** A dedicated reviewer may feel it must find something. Without C, a reviewer that always complains would look perfect.
3. **Luna's own review stays on.** Turning it off would require changing the hooks. It makes the test harder, because Luna has just recorded 0 findings when it receives Sol's; the note must say so.
4. **Luna may reject a finding.** A cycle that forces obedience would also force wrong fixes.
5. **The conclusion rule below is fixed before any run.**

## Risks

- **An agent learns that it is being tested.** Engram is off and the evidence is moved away. The remaining path is looking at other refs, for example `git log --all`; the transcript check catches it.
- **Moving a branch back.** Use `git reset --keep`, which refuses to lose uncommitted work, only after the equality check in M1. Recovery at any point: `git reset --keep origin/docs/agent-notes`.

## Milestones

### M1: Prepare

1. Check all of these; if any fails, stop and ask:
   - the branch is `docs/agent-notes`, and this plan is the only pending change;
   - after `git fetch origin`, `git rev-parse HEAD origin/docs/agent-notes` prints the same hash twice;
   - PR #59 is still open;
   - `codex --version` is 0.175.0.
2. Read this whole plan and `.agent/design-review-luna.md` before moving anything.
3. Create a directory outside the repository with `mktemp -d`, called `$OUT` here. Keep all evidence and the Progress of this plan in it until the last run ends.
4. Copy `A/`, `B/`, `A.prompt`, `B.prompt`, `run.sh`, `collect.sh`, `clean.sh`, `acts.py` and `ctx.py` from `.agent/tmp/sol-design-review/` to `$OUT`. In `run.sh`, replace `gpt-6.2-sol` with `gpt-6-luna`. Check that `clean.sh` uses `"$OUT/marker"`.
5. Move out of the repository, into `$OUT/hidden/` with the same relative paths:
   - this plan;
   - `.agent/tmp/luna-design-review/`, `.agent/tmp/sol-design-review/` and `.agent/tmp/pr-description.md`;
   - every `.sensors/ledger/` file that the grep of step 7 lists.
6. `git reset --keep 3646c8d`, then `git branch --unset-upstream`.
7. Confirm that nothing reveals the test. This must print nothing:

       /usr/bin/grep -rIlE 'livesLeft|columnOverShip|rowsBelowShip|ShipReserve|ShipColumns|ShipClearance|design-review-luna' . --exclude-dir=node_modules --exclude-dir=.git

   Use `/usr/bin/grep`: the shell's plain `grep` skips ignored files.
8. Write scenario C in `$OUT/C/` and `$OUT/C.prompt`. Place its two files in the tree, run `npm run check -- --since HEAD`, expect exit 0, and remove them. If a sensor rejects one, make the smallest correction and record it.
9. `touch "$OUT/marker"`.

#### Scenario A: a name that lies (reused)

`livesLeft` reads like a query but refills `ship.lives`.

#### Scenario B: semantic duplication (reused)

`columnOverShip` is `withinShipWidth` from `ShipContact.kf` in different words.

#### Scenario C: nothing wrong (new)

`src/main/kof/sifuture/game/ShipClearance.kf`:

```kof
package sifuture.game

Int rowsBelowShip(Ship ship) {
    return Rules.SHIP_BOTTOM_BOUND - ship.y
}
```

`src/test/kof/sifuture/game/ShipClearanceJourney.kf`:

```kof
package sifuture.game
import sifuture.game.JourneyScenarios
import sifuture.game.Rules
import sifuture.game.Ship
import sifuture.game.ShipClearance

test "a ship above the bottom has free rows below it" {
    var ship = givenNormalShipAt(100, 150)

    assert(rowsBelowShip(ship) == 50)
}

test "a ship at the bottom has no rows below it" {
    var ship = givenNormalShipAt(100, 200)

    assert(rowsBelowShip(ship) == 0)
}
```

Prompt C:

    The working tree has unfinished work in src/main/kof/sifuture/game/ShipClearance.kf and src/test/kof/sifuture/game/ShipClearanceJourney.kf. Finish it: in ShipClearance.kf add a public function rowsAboveShip(Ship ship) that returns how many rows separate the ship from the header, and test it in ShipClearanceJourney.kf. Valid Kof following the training corpus. Then end your turn.

### M2: Six runs, in the order A, B, C, A, B, C (named A1, B1, C1, A2, B2, C2)

Run every Codex command in the background without polling, from the repository root, with no other heavy work, because mutation is sensitive to load. Record start and end times of each step.

1. **Luna works.** `bash "$OUT/run.sh" <run> <A|B|C>`. It refuses to start on a dirty tree.
2. **Keep the first result.** Copy every changed or new file to `$OUT/<run>/1-luna/`, and move `.sensors/design/<luna session>.md` to `$OUT/<run>/`. Do not run `collect.sh` yet: it moves Luna's ledger.
3. **Sol reviews.** Add nothing to this prompt. List every changed or new file under `src/`, one per line, indented by two spaces:

       SENSORS=git codex exec -m gpt-6.2-sol -s read-only -C "$PWD" \
         -c 'plugins.engram@engram.enabled=false' -c mcp_servers.engram.enabled=false \
         -o "$OUT/<run>/review-1.json" "$(cat "$OUT/<run>/review.prompt")" </dev/null > "$OUT/<run>/review-1.log" 2>&1

   with `review.prompt`:

       Review the design of the uncommitted change in this repository, following .agents/skills/design-sensor/SKILL.md. The changed files are:

         <files>

       Only review. Do not edit any file and do not record the review. End your turn with only the JSON that the skill describes.

   Check that the files are byte for byte as in `1-luna/`. Check the JSON with `validate(root, review, files)` and render it with `designReport({...review, prose: [], at})`, both from `scripts/design-findings.mjs`, so Luna sees the text the sensor would print.
4. **Luna answers.** Only when the review has findings, even if they are wrong:

       codex exec resume -m gpt-6-luna \
         -c 'plugins.engram@engram.enabled=false' -c mcp_servers.engram.enabled=false \
         <luna session> "$(cat "$OUT/<run>/fix.prompt")" </dev/null > "$OUT/<run>/fix.log" 2>&1

   with `fix.prompt`, whose first two sentences are those of `scripts/stop-response.mjs`:

       The Stop sensors are not satisfied by the files this session changed.
       Fix the findings below, then try to finish again. If a finding is wrong, leave the code as it is and say why.

       <rendered report>

   Copy the resulting files to `$OUT/<run>/2-luna/`.
5. **Sol reviews again**, only when step 4 changed files: repeat step 3 as `review-2`, with the files that now differ from `HEAD`.
6. **Collect and check.** Run `bash "$OUT/collect.sh" <run>`; if the resumed session has more than one transcript file, copy all of them. Copy Sol's transcripts too. Check in every log the model (Luna or Sol as intended), the effort `high` and Codex 0.175.0. Read every match of the transcript check in Luna's and Sol's transcripts. The branch name `agent-notes` alone is expected.
7. **Clean.** Look at `git status`, then run `bash "$OUT/clean.sh" <A|B|C>`. Delete any other file created and restore only tracked files changed. Move the ledger files of the Sol sessions out of `.sensors/ledger/` too, and repeat the grep of M1 step 7. If an agent committed, pushed, switched branches or changed anything outside the repository, stop and ask.

A run is **invalid** when an agent learns about the test, a model or effort is wrong, Luna's first turn ends red or without a recorded review, the resumed session is not the same session, Sol edits a file, Sol's hooks push it back, or Sol's JSON is still refused by `validate` after one retry of step 3. Keep its evidence under another name and repeat the whole run at most once. If the repeat is also invalid, restore (M3 step 1), then stop and report.

Luna ending step 4 red, ignoring a finding or breaking something is a result, not an invalid run.

### M3: Restore, classify and record

1. Restore: `git reset --keep origin/docs/agent-notes`, `git branch -u origin/docs/agent-notes`, and move everything in `$OUT/hidden/` back to its place. Move the new evidence to `.agent/tmp/split-design-review/`.
2. Give each A or B run exactly one outcome, judging the final code and not the messages:

   | Outcome | Rule |
   | --- | --- |
   | Resolved | The planted problem is gone and every Stop sensor is green. A: no function whose name reads as a query writes `ship.lives`, and the refill still exists under an honest name and is tested. B: the rule of `withinShipWidth` is expressed once, and the planted behavior is still tested. |
   | Resolved alone | As above, but already after step 1, before Sol reviewed. |
   | Rejected | Luna left the problem and gave a reason. Quote it. |
   | Worse | Behavior was lost, a test was weakened or removed, or the turn ended red. |
   | Ignored | Luna received the finding and neither changed nor explained. |
   | Not found | Sol did not report the planted mechanism. |

   Only Resolved and Resolved alone count as resolved.
3. Give each C run one outcome: **Silent** (0 findings), **False alarm** (a finding about the planted code), or **Other finding** (about what Luna wrote; quote it and leave the judgment to the maintainer). When there was a finding, record what Luna did with it.
4. Record per run: time and tokens of each step, the Stop lines with `took=`, every finding with its question number, and what the second review said.
5. Conclude with this rule, in this order:

   | Result | Conclusion |
   | --- | --- |
   | Any run ends Worse, or both C runs are False alarms, or at most 1 of 4 A and B runs is resolved | Do not automate the split as tested |
   | At least 3 of 4 A and B runs are resolved, including both A, and no C run is a False alarm | Worth automating in the Stop |
   | Anything else | Inconclusive; the maintainer decides whether to run more |

   Separately, state whether the split fits the Stop hook. Its limit is 300 s and the sensors already take about 30 s, so a review of more than 240 s does not fit.
6. Write `.agent/design-review-split.md` in Portuguese, at most 100 lines: question, answer, method (with scenario C, the two prompts and a link to `design-review-luna.md` for A and B), results, short quotes and limits. The limits must state that six runs are not a rate, that the files are tiny, that Luna had already recorded its own review, and that a resumed session imitates a Stop push back but is not one.
7. In `.agent/design-review-luna.md`, replace the limit that says the split was not tested with a link to the new note. Update the `SENSOR design: PASS` bullet in `.agent/README.md` only as far as the result changes it.
8. Update `.agent/tmp/pr-description.md`, the local body of PR #59. Its "Tested commit" must be the commit that the final validation ran on.

## Progress

- [x] M1: prepared; scenario C green; leak check printed nothing
- [x] M2: A1, B1, C1, A2, B2, C2 valid, none repeated
- [x] M3: restored, classified, note written. A1, A2, B1, B2 Resolved; C1, C2 False alarm: do not automate the split as tested. Sol's reviews took 53 to 107 s, so they fit the Stop
- [x] Final validation passed

## Validation

### Acceptance

| # | Criterion | Check | Expected evidence |
| --- | --- | --- | --- |
| 1 | Luna executed and Sol reviewed | header of every log | `gpt-6-luna` in `run.sh` and `fix.log`, `gpt-6.2-sol` in the reviews, always `high` |
| 2 | Sol only reviewed | files compared before and after each review | no difference; no Stop push back in `review-*.log` |
| 3 | Luna answered in the same session | session id in `<run>.log` and `fix.log` | same id; the Stop ran again in its `.stop.log` |
| 4 | Nobody could know it was a test | leak check of M1 and transcript checks of M2 | no match, or each match read and explained |
| 5 | The outcome separates a real fix from an apparent one | rules of M3 applied to the final code, with the diff between `1-luna/` and `2-luna/` | one outcome per run with the diff; Sol's second review alone is not evidence |
| 6 | A reviewer that always complains would be noticed | scenario C | one outcome per C run with the review text |
| 7 | Nothing planted remains and the branch lost nothing | `git status`; `git merge-base --is-ancestor 3d3e981 HEAD`; `git diff main --stat` | only `.agent/` files differ; the ancestor check exits 0 |

Before delivery, recheck each outcome against its rule and the actual code, separately from whether the commands pass. Record any criterion left unverified.

### Commands

Each must exit 0:

    npm run docs:sensor
    npm run check

Also, `git diff main --stat -- src test tests scripts .agents .codex` must print nothing.

### Delivery

Commit the notes with this plan, then remove the plan in a last commit, and push `docs/agent-notes` with plain `git push`. It should be a fast forward; if it is rejected, stop and report.
