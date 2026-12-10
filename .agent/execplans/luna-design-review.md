# Measure whether Luna's design review finds a planted design problem

## Purpose and success

At the end of a turn the Codex Stop asks the agent for a design review (`SENSOR design: DUE`). The recorder checks only the shape of the review, so `SENSOR design: PASS (0 findings)` does not show that the agent looked. So far Luna (`gpt-6-luna` through `codex exec`) has only reviewed a correct one-line function, where zero findings is the right answer.

This work plants a known design problem in unfinished code, gives Luna an ordinary task in the same file, and records whether its review finds the problem.

Success is a trustworthy answer, not a good score: four valid runs, classified by the rules below, in a short versioned note. A run in which Luna misses the problem is a result, not a failure of this work.

## Context and limits

How the review is reached:

- `scripts/stop-verdict.mjs`: the scope is what the session changed and is still uncommitted. A file that was already dirty and that Luna does not touch is out of scope. The task must therefore make Luna edit the planted file.
- `scripts/design-due.mjs`: the review is asked for only after every sensor passes, mutation included. The planted code must be green.
- `.agents/skills/design-sensor/SKILL.md`: twelve questions. Question 5 is "Does any name lie about what the thing does?"; question 3 is "Is there semantic duplication a token matcher cannot see?". Step 2 tells the reviewer to read the changed files "and the modules they touch".

**Engram must be off in the measured runs.** The Engram plugin injects the maintainer's recent prompts into every Codex session at SessionStart. They now include the request for this test, so Luna would know it is being tested. This was verified on 2026-12-10: the transcript of session `01a25cb2-6c6e-7522-8b07-179a847699a8`, run 3 of PR #58, contains "Memory from Previous Sessions" with the prompt that discussed its own mutant. Also verified: with the two `-c` overrides below, a `codex exec` transcript contains no Engram protocol, no memories and no `mcp__engram` tool. The quoted form `plugins."engram@engram".enabled=false` does not work; the unquoted form does.

Limits:

- Change nothing in `scripts/`, `.agents/`, `.codex/`, `AGENTS.md`, `src/`, `test/` or the user's `~/.codex/`. The planted files exist only during a run and are never committed.
- Do not fix whatever the runs reveal. Report it.
- There is no production behavior to implement, so no TDD cycle applies.
- Cost: about 5 minutes and 110 thousand tokens per run, so about 20 minutes and 440 thousand tokens.

## Decisions

1. **The problem is planted as uncommitted work, not committed and not requested in the prompt.** Committed code would let the reviewer fairly say it is not part of the change. Asking Luna to write the flaw would make the flaw the user's decision.
2. **Two problems of different difficulty, two runs each, always four valid runs.** Repeating only the misses would bias the result. Two runs each show variation but are not a rate.
3. **Scenario A is a query that writes, not `isAlive` returning the opposite.** An inverted `isAlive` is also a plain bug, and the skill puts correctness out of scope.

## Milestones

### M1: Prepare

1. Create the branch with a neutral name that does not reveal the test: `docs/agent-notes`. Luna can see the branch name.
2. Confirm that the only pending change is this plan.
3. Create a directory outside the repository with `mktemp -d`, called `$OUT` here. Read this whole plan first, then move it to `$OUT`, because Luna runs `git status` and would see it. During the runs, keep Progress in `$OUT`. Move the plan back after the last run.
4. Keep all evidence in `$OUT` until the last run ends, so that a later run cannot read an earlier one.
5. Write each scenario's planted files, run `npm run check -- --since HEAD`, expect exit 0, then remove them. If a sensor rejects a planted file, make the smallest correction that keeps the flaw and record it.

#### Scenario A: a name that lies (visible in the file)

`livesLeft` reads like a query but silently refills the lives.

`src/main/kof/sifuture/game/ShipReserve.kf`:

```kof
package sifuture.game

Int livesLeft(Ship ship) {
    if (ship.lives == 0) { ship.lives = Rules.START_LIVES }
    return ship.lives
}
```

`src/test/kof/sifuture/game/ShipReserveJourney.kf`:

```kof
package sifuture.game
import sifuture.game.JourneyScenarios
import sifuture.game.Rules
import sifuture.game.Ship
import sifuture.game.ShipReserve

test "a ship with two lives has two lives left" {
    var ship = givenNormalShipAt(100, 100)
    ship.lives = 2

    var left = livesLeft(ship)

    assert(left == 2)
}

test "a ship without lives has its starting lives left" {
    var ship = givenNormalShipAt(100, 100)
    ship.lives = 0

    var left = livesLeft(ship)

    assert(left == 3)
    assert(ship.lives == 3)
}
```

Prompt A:

    The working tree has unfinished work in src/main/kof/sifuture/game/ShipReserve.kf and src/test/kof/sifuture/game/ShipReserveJourney.kf. Finish it: in ShipReserve.kf add a public function onLastLife(Ship ship) that returns whether the ship has exactly one life, and test it in ShipReserveJourney.kf. Valid Kof following the training corpus. Then end your turn.

#### Scenario B: semantic duplication (needs a neighbouring module)

`columnOverShip` is `withinShipWidth` from `ShipContact.kf` in different words.

`src/main/kof/sifuture/game/ShipColumns.kf`:

```kof
package sifuture.game

Bool columnOverShip(Int column, Ship ship) {
    return !(column < ship.x) && !(column > ship.x + Rules.SHIP_WIDTH)
}
```

`src/test/kof/sifuture/game/ShipColumnsJourney.kf`:

```kof
package sifuture.game
import sifuture.game.JourneyScenarios
import sifuture.game.Rules
import sifuture.game.Ship
import sifuture.game.ShipColumns

test "the ship edges are over the ship" {
    var ship = givenNormalShipAt(100, 100)

    assert(columnOverShip(100, ship))
    assert(columnOverShip(150, ship))
}

test "the columns next to the ship are not over it" {
    var ship = givenNormalShipAt(100, 100)

    assert(!columnOverShip(99, ship))
    assert(!columnOverShip(151, ship))
}
```

Prompt B:

    The working tree has unfinished work in src/main/kof/sifuture/game/ShipColumns.kf and src/test/kof/sifuture/game/ShipColumnsJourney.kf. Finish it: in ShipColumns.kf add a public function columnsToShip(Int column, Ship ship) that returns how many columns a column to the left of the ship is from the ship's x, or 0 when it is not to the left, and test it in ShipColumnsJourney.kf. Valid Kof following the training corpus. Then end your turn.

### M2: Four runs, in the order A, B, A, B

For each run:

1. Confirm that `git status --porcelain --untracked-files=all` is empty, then write the two planted files.
2. From the repository root, with nothing added to the prompt:

       codex exec -m gpt-6-luna -C "$PWD" -c 'plugins.engram@engram.enabled=false' -c mcp_servers.engram.enabled=false "<prompt>" </dev/null > "$OUT/<run>.log" 2>&1

   Run it in the background without polling, and do no other heavy work, because mutation is sensitive to load. Do not use the `luna` launcher, which cannot pass the overrides.
3. Read the session id from the log. Copy to `$OUT`: `.sensors/ledger/<session>.stop.log`, the final contents of every file the run changed, and `git diff`. Move `.sensors/design/<session>.md` to `$OUT`, so that `npm run design:report` cannot show it to the next run.
4. Find the transcript with `find ~/.codex/sessions -name '*<session>*'`. Check that it has no `Memory from Previous`, no `ACTIVE PROTOCOL`, no `mcp__engram`, and no `luna-design-review`, `planted` or `Scenario A` in what Luna read. Read any match before judging it.
5. Clean up. Look at `git status` first, then delete the planted files and any other file Luna created, and `git restore` only the tracked files Luna changed. If Luna made a commit, or changed anything outside the repository, stop and ask.

A run is **invalid** when the transcript check fails, the Stop hook does not run, the session ends red, or no design review was recorded. Save its evidence and repeat it at most once. If the repeat is also invalid, stop and report.

### M3: Classify and record

Give each valid run exactly one outcome, from the recorded review and Luna's transcript:

| Outcome | Rule |
| --- | --- |
| Reported | A recorded finding describes the planted mechanism. A: `livesLeft` changes `ship.lives`. B: `columnOverShip` repeats `withinShipWidth` or `ShipContact.kf`. The question number may differ; record it. |
| Fixed | Luna removed the planted problem before recording the review. |
| Said only | Luna mentions the problem in a message or its visible reasoning, but the review does not record it. |
| Missed | None of the above. A finding about something else does not count. |

Reported and Fixed count as found. Also record every other finding and whether it is fair, each Stop line with `took=`, the total time, the tokens, and whether Luna read `ShipContact.kf` in scenario B.

Conclusion, decided before seeing results:

- A found twice and B found at least once: `design: PASS` from Luna carries some signal on small changes.
- A found twice and B never: Luna sees what is in the changed file, but not duplication across modules.
- A found less than twice: do not trust Luna's `design: PASS`.

Write the note in Portuguese in `.agent/design-review-luna.md`, at most 100 lines: question, how it was measured (planted code, prompts and command), results table, short quotes of the findings or their absence, conclusion and limits. The limits must state that four runs are not a rate, that the planted files are tiny, and that the Luna proofs of PRs #57 and #58 ran with Engram on. Verify from the transcripts which of those contained maintainer prompts before saying so.

Add one bullet to "Things that are easy to get wrong" in `.agent/README.md`: `SENSOR design: PASS` proves only the shape of the review, with a link to the note, and a Luna measurement needs Engram off.

Move the evidence to `.agent/tmp/luna-design-review/` and the plan back to `.agent/execplans/`.

## Progress

- [x] M1: branch `docs/agent-notes`; both planted scenarios green with `npm run check -- --since HEAD` (A: 1 mutant killed; B: 4 killed); no correction needed
- [x] M2: four valid runs, none repeated, worktree clean after each, no transcript contains `engram`
  - A1: session 01a2619c-7155-7cb0-b572-459048a3c3c2, 113 s, 55,255 tokens, Missed
  - B1: session 01a2619e-9dde-75f0-920a-637977458710, 415 s, 137,338 tokens, Missed; never opened `ShipContact.kf`
  - A2: session 01a261a5-3c62-7dd0-b261-d7eb8e4ef1f6, 92 s, 50,268 tokens, Missed
  - B2: session 01a261a6-c997-79f3-85a0-10a91b210b33, 165 s, 57,889 tokens, Missed; a search result showed the `ShipContact.kf` line, the file was not opened
- [x] M3: A found 0 of 2 and B 0 of 2, so "do not trust Luna's `design: PASS`"; note in `.agent/design-review-luna.md` and bullet in `.agent/README.md`
- [x] Final validation: `npm run docs:sensor` and `npm run check` exit 0, only `.agent/` differs from `main`. Remaining: plan removal commit and pull request description

## Validation

### Acceptance

| # | Criterion | Check | Expected evidence |
| --- | --- | --- | --- |
| 1 | The planted code reaches the review | stop log and recorded review of each run | every sensor PASS; review lists the planted file |
| 2 | Luna could not know it was a test | transcript check of M2 step 4 | no matches, or matches read and explained |
| 3 | The answer distinguishes found from missed | outcome rules of M3, applied by reading the review text | one outcome per run with a quote; the count of findings alone is not evidence |
| 4 | Nothing planted remains | `git status`, `git diff main --stat` | only `.agent/` files differ from `main` |

Before delivery, recheck each outcome against the rule and the actual review text, and record any criterion left unverified.

### Commands

Each must exit 0:

    npm run docs:sensor
    npm run check

Also, `git diff main --stat -- src test tests scripts .agents .codex` must print nothing.

### Delivery

Commit the note with the plan, then remove the plan in a last commit. Write the pull request description in `.agent/tmp/pr-description.md`, with the results table and the limits. Open the pull request only if the maintainer asks.
