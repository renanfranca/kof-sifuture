# Record that the design review comes before the commit

## Purpose and success

The Stop hook of Codex asks for a design review only over uncommitted files,
while the handoffs of this project commit and push before the turn ends. The
maintainer decided on 2026-12-25 to move the review before the commit instead
of changing the Stop. After this work, `AGENTS.md`, `SENSORS.md`, the
development guide in both languages and the maintainer notes all say the same,
and the notes no longer state facts that the session log contradicts.

## Context and limits

- Work on the existing branch `docs/design-review-before-commit`. It holds one
  uncommitted change that belongs to this work: the new bullet in the
  "Sensors" section of `AGENTS.md`. Keep that text as it is.
- Documentation only. Do not change anything under `scripts/`, `src/`, `test/`,
  `tests/`, `.codex/` or `.agents/`, and do not change the Stop's scope.
- Notes in `.agent/luna-real-tasks.md` are in Portuguese; `.agent/README.md`,
  `SENSORS.md` and `docs/desenvolvimento.md` are in English;
  `docs/desenvolvimento.pt_BR.md` mirrors the English guide.
- The Notion task and the pull request are not part of this plan. The planning
  session handles them after reviewing the branch.

Facts behind the corrections, checked on 2026-12-25:

- `requestedScope` in `scripts/stop-verdict.mjs:22` keeps only the session's
  files that are still dirty, and the design review receives that same list.
- Task 3 is the Codex session `01a29fa1-8f3b-7f52-a6ae-96a9f37723ef`. Its
  `.sensors/ledger/<session>.stop.log` has five Stops: surviving mutants
  (block), `SENSOR design: DUE` over three files (block), `scope-too-large`
  (block), and two SKIP with a clean tree.
- The log of that session in `~/.codex/sessions/2026/12/22/` has 15 calls to
  `design:review`: the first answered the Stop and the other 14 were on her own
  initiative. One of the 15, the last, covers no file. Together they cover the
  22 source files that the branch changed. Each came 4 to 37 seconds after the
  previous `design:scope`, and only two calls, both in milestone 3, had
  findings.
- Tasks 1 and 2 have no `design:review` call and no design request in their
  Stop logs.

## Decisions

- **Review before the commit, Stop unchanged.** The alternative was a separate
  Stop scope with the session's files that differ from `main`. It was rejected
  because the Stop would ask after the push, when a fix needs new commits and a
  repeated `check:task`, and because Claude Code has no hooks in this
  repository. Consequence: the review depends on the executor following
  `AGENTS.md`. If a coming handoff skips it, the Stop scope is reconsidered.

## Milestones

### 1. The documented limit

- `SENSORS.md`, paragraph that ends with "`SENSORS=git` turns the hooks off."
  (about line 191): add, right after "and CI run no design review.", that the
  Stop does not see files committed before the turn ends, so `AGENTS.md` asks
  for the review before each commit.
- `docs/desenvolvimento.md`, "Known limits" of the Codex hooks, in the bullet
  that says the design review is a nudge, not a guarantee: add the same limit
  at the end of the bullet.
- `docs/desenvolvimento.pt_BR.md`, equivalent bullet (about line 292): add the
  same sentence in Portuguese.

### 2. The corrected notes

In `.agent/luna-real-tasks.md`, task 3 and the sections after it:

- Table row "Revisão de design" (line 114): say that after the Stop's request
  she ran `design:review` 15 times, usually before committing, covering the 22
  source files; that only milestone 3 had findings, a real duplication that she
  fixed; that the last record covers 0 files; and that all but the first were
  stored as session `unidentified`. In the last column, say the reviews were
  shallow: 4 to 37 seconds after listing the files.
- Table row "Stop" (line 115): five Stops, as listed in the facts above, with
  one design request over three files.
- Blind review item 2 (line 120): the repetitions of milestones 4 and 5 were in
  files she reviewed, and she did not report them.
- "Leitura", bullet about the Stop (line 137): keep that the Stop does not see
  what was committed within the turn; add that the cause is the order of the
  flow, in which the handoff, the Stop's own `scope-too-large` message or the
  plan ask for the commit before any review; restrict it to executors with the
  Codex hooks.
- "Leitura", bullet "A revisão de design funcionou quando foi feita"
  (line 141): replace it. One request was enough for her to go on reviewing,
  but the external review found seven items and hers found one. What was
  missing was quality, not a request.
- "Decisão" (line 145): keep the 2026-12-24 decision as history in one
  sentence, say it relied on the wrong count above, and record the 2026-12-25
  decision with the reason and the condition to reconsider from "Decisions".
  Keep the sentence on the external review of the handoff.

In `.agent/README.md`, bullet "Luna on real tasks" (line 18), replace the
sentence that starts with "The Stop's design review never ran in any of the
three": the Stop asked once, on delivery 4, and she then reviewed every changed
file, but superficially; the review now comes before each commit, by
`AGENTS.md`, and the Stop is unchanged.

Do not touch the notes of tasks 1 and 2: they are right.

## Progress

- [x] Milestone 1: the documented limit
- [x] Milestone 2: the corrected notes
- [x] Final validation: `docs:sensor` PASS, both searches for the false
  statements print nothing, and only the seven intended files changed. The
  planning session executed the plan at the maintainer's request.

## Validation

No behavior changes, so there is no TDD cycle, and the design review does not
apply because no file under `src/`, `test/`, `tests/` or `scripts/` changes.

| Criterion | Check | Expected |
| --- | --- | --- |
| Documents are well formed | `npm run docs:sensor` | `SENSOR docs: PASS (0 findings)` |
| Only the intended files change | `git status --porcelain --untracked-files=all` before the commit | `AGENTS.md`, `SENSORS.md`, both `docs/desenvolvimento*.md`, `.agent/README.md`, `.agent/luna-real-tasks.md` and this plan |
| False statements are gone | `grep -nE "rodou três vezes\|nunca passaram pela revisão\|Rodou uma vez, no fim\|marcos seguintes ficaram sem revisão" .agent/luna-real-tasks.md; grep -n "never ran in any of the three" .agent/README.md` | no output |
| The three guides state the limit | read the three edited passages | each says committed files are not seen and names the review before the commit |
| Numbers match the facts | compare the edited rows with "Facts" above | 15 calls, 22 files, five Stops, one request |

Run the checks in the table before the commit. Commit everything in one commit,
with this plan and its Progress filled in; the pre-commit hook refuses a commit
that leaves changes outside it, and its `npm run check` must end in
`CHECK: PASS`. The pull request removes the plan later, after the review.
