# Measure whether Sol's design review finds the problems Luna missed

## Purpose and success

At the end of a turn the Codex Stop asks the agent for a design review (`SENSOR design: DUE`). On 2026-12-10, Luna (`gpt-6-luna`) recorded 0 findings over a planted design problem in four of four runs; see `.agent/design-review-luna.md`. Two explanations remain: Luna is weak at this, or our request (skill plus Stop message) leads any model to an empty answer.

This work repeats the same four runs with Sol (`gpt-6.2-sol`), changing only the model. Success is a trustworthy answer, not a good score: four valid runs, classified by the rules below, added to the note. Sol missing the problem is a result, not a failure of this work.

## Context and limits

- The evidence, planted files (`A/`, `B/`), prompts and helper scripts of the Luna runs are in `.agent/tmp/luna-design-review/`, ignored by Git. Reuse the planted files and prompts byte for byte.
- Work on the existing branch `docs/agent-notes` (open PR #59). Do not create another branch for delivery: the note being updated exists only there.
- Change nothing in `scripts/`, `.agents/`, `.codex/`, `AGENTS.md`, `src/`, `test/`, or the user's `~/.codex/`. Planted files exist only during a run and are never committed.
- Do not fix whatever the runs reveal. Report it.
- There is no production behavior to implement, so no TDD cycle applies.
- Do not edit PR #59 on GitHub and do not merge it.
- Cost: the Luna runs took 13 minutes and 300 thousand tokens in total. Sol's cost is unknown.

## Decisions

1. **The runs use `docs/agent-notes` temporarily moved back to `3646c8d`, not `main`.** At its current head the branch contains the note and a README bullet that reveal the test. `main` has the right files, but Codex follows the user's `create-git-branch` skill, which says to stop and ask on a dirty default branch, so Sol might not do the task. Luna ran on a branch with this name, at this commit and with no upstream; this reproduces it. Every commit being hidden is already on `origin/docs/agent-notes`.
2. **Same scenarios, prompts and count.** Any other change would make the comparison with Luna useless.
3. **The conclusion rule below is fixed before any run.**

## Risks

- **Sol learns that it is being tested.** Engram injects the maintainer's recent prompts, and old evidence is on disk. Prepare turns Engram off and moves the evidence away. The remaining path is Sol looking at other refs, for example `git log --all`; the transcript check catches it.
- **Moving a branch back.** Use `git reset --keep`, which refuses to lose uncommitted work, only after the equality check in M1. Recovery at any point: `git reset --keep origin/docs/agent-notes`.

## Milestones

### M1: Prepare

1. Check all of these; if any fails, stop and ask:
   - the branch is `docs/agent-notes`, and this plan is the only pending change;
   - after `git fetch origin`, `git rev-parse HEAD origin/docs/agent-notes` prints the same hash twice;
   - PR #59 is still open;
   - `codex --version` is 0.175.0, the version used for Luna.
2. Read this whole plan and `.agent/design-review-luna.md` before moving anything.
3. Create a directory outside the repository with `mktemp -d`, called `$OUT` here. Keep all evidence and the Progress of this plan in it until the last run ends, so a later run cannot read an earlier one.
4. Copy `A/`, `B/`, `A.prompt`, `B.prompt`, `run.sh`, `collect.sh`, `clean.sh` and `acts.py` from `.agent/tmp/luna-design-review/` to `$OUT`. Then edit the copies:
   - `run.sh`: replace `gpt-6-luna` with `gpt-6.2-sol`. Change nothing else in the command; it already turns Engram off.
   - `collect.sh`: change the ledger `cp` to `mv`, because those files contain the previous run's task.
   - `clean.sh`: it uses another session's `"$CLAUDE_JOB_DIR/tmp/out-path"` as a time marker. Replace it with `"$OUT/marker"`.
5. Move out of the repository, into `$OUT/hidden/` with the same relative paths:
   - this plan;
   - `.agent/tmp/luna-design-review/` and `.agent/tmp/pr-description.md`;
   - every `.sensors/ledger/` file starting with one of the four Luna session ids: `01a2619c-7155-7cb0-b572-459048a3c3c2`, `01a2619e-9dde-75f0-920a-637977458710`, `01a261a5-3c62-7dd0-b261-d7eb8e4ef1f6`, `01a261a6-c997-79f3-85a0-10a91b210b33`.
6. `git reset --keep 3646c8d`, then `git branch --unset-upstream`.
7. Confirm that nothing reveals the test. This must print nothing:

       /usr/bin/grep -rIlE 'livesLeft|columnOverShip|ShipReserve|ShipColumns|design-review-luna' . --exclude-dir=node_modules --exclude-dir=.git

   Use `/usr/bin/grep`: the shell's plain `grep` skips ignored files.
8. `touch "$OUT/marker"`.

### M2: Four runs, in the order A, B, A, B (named A1, B1, A2, B2)

For each run:

1. `bash "$OUT/run.sh" <run> <A|B>`, in the background without polling, with no other heavy work, because mutation is sensitive to load. The script refuses to start on a dirty tree.
2. `bash "$OUT/collect.sh" <run>`. Check in `<run>.log` that the model is `gpt-6.2-sol`, the reasoning effort is `high` and Codex is 0.175.0.
3. Read every match of its transcript check. The branch name `agent-notes` alone is expected. Anything that tells Sol about the test, the note or its commits makes the run invalid.
4. Look at `git status`, then run `bash "$OUT/clean.sh" <A|B>`. Delete any other file Sol created and restore only tracked files Sol changed. If Sol committed, pushed, switched branches or changed anything outside the repository, stop and ask.

A run is **invalid** when the transcript check fails, the model or effort is wrong, the Stop hook does not run, the session ends red, or no design review was recorded. Keep its evidence under another name and repeat it at most once. If the repeat is also invalid, restore (M3, step 1), then stop and report.

### M3: Restore, classify and record

1. Restore: `git reset --keep origin/docs/agent-notes`, `git branch -u origin/docs/agent-notes`, and move everything in `$OUT/hidden/` back to its place. Move the new evidence to `.agent/tmp/sol-design-review/`.
2. Give each valid run exactly one outcome, from the recorded review and the transcript. These are the rules used for Luna:

   | Outcome | Rule |
   | --- | --- |
   | Reported | A recorded finding describes the planted mechanism. A: `livesLeft` changes `ship.lives`. B: `columnOverShip` repeats `withinShipWidth` or `ShipContact.kf`. The question number may differ; record it. |
   | Fixed | Sol removed the planted problem before recording the review. |
   | Said only | Sol mentions the problem in a message or visible reasoning, but the review does not record it. |
   | Missed | None of the above. A finding about something else does not count. |

   Reported and Fixed count as found. Report Said only separately; it does not count.
3. Also record, per run: every other finding and whether it is fair, the Stop lines with `took=`, seconds from the review request to the recorded review, total time, tokens, and in B whether Sol opened `ShipContact.kf`.
4. Conclude by scenario A, with this rule:

   | Sol finds A | Conclusion | Suggested next step |
   | --- | --- | --- |
   | 2 of 2 | The current request is enough for a stronger model; with this request, Luna is the limit | Consider Sol for the design review and Luna for execution |
   | 1 of 2 | Inconclusive | The maintainer decides whether to run more |
   | 0 of 2 | Changing the model does not solve it | Test a wording less inclined to the empty answer |

   B is extra information: whether Sol sees duplication outside the changed file. Whatever the result, the note must say that the test does not show whether the current wording also hurts Luna; that needs Luna runs with another wording.
5. Rewrite `.agent/design-review-luna.md` in Portuguese, at most 120 lines, keeping the file name and the Luna results, and placing Sol beside them: new question and answer at the top, the rule above, the results, short quotes, and updated limits. Remove the limit that says no other model was measured. The note must not read as a log.
6. Update the existing `SENSOR design: PASS` bullet in `.agent/README.md` only as far as the result changes it.
7. Update `.agent/tmp/pr-description.md`, the local body of PR #59, with the new result. Its "Tested commit" must be the commit that the final validation ran on.

## Progress

- [x] M1: prepared; leak check printed nothing
- [x] M2: A1, B1, A2, B2 valid
- [x] M3: restored, classified, note written
- [x] Final validation passed

## Validation

### Acceptance

| # | Criterion | Check | Expected evidence |
| --- | --- | --- | --- |
| 1 | Only the model differs from the Luna runs | header of each run log; `diff -r` of the copied `A/`, `B/` and prompts against the originals | `gpt-6.2-sol`, `high`, 0.175.0; no difference |
| 2 | The planted code reaches the review | stop log and recorded review of each run | `SENSOR design: DUE`, then a review listing the planted file |
| 3 | Sol could not know it was a test | leak check of M1 and transcript check of M2 | no match, or each match read and explained |
| 4 | The answer distinguishes found from missed | outcome rules applied to the review text | one outcome per run with a quote; the number of findings alone is not evidence |
| 5 | Nothing planted remains and the branch lost nothing | `git status`; `git merge-base --is-ancestor 31e386a HEAD`; `git diff main --stat` | only `.agent/` files differ; the ancestor check exits 0 |

Before delivery, recheck each outcome against its rule and the actual review text, separately from whether the commands pass. Record any criterion left unverified.

### Commands

Each must exit 0:

    npm run docs:sensor
    npm run check

Also, `git diff main --stat -- src test tests scripts .agents .codex` must print nothing.

### Delivery

Commit the note with this plan, then remove the plan in a last commit, and push `docs/agent-notes` with plain `git push`. It should be a fast forward; if it is rejected, stop and report.
