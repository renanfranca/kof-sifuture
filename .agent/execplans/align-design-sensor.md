# Align the design sensor's instructions with Katacombs

## Purpose and success

The design review comes from the Katacombs kata (`~/projects/katacombs-kata-ts`). Our copy differs in three pieces of text that may discourage an agent from finding or fixing a design problem:

1. The Stop message shows `"findings": []` as its example. Katacombs shows no example there.
2. Our skill says that findings never block the turn and are kept for whoever reads the report. Katacombs' skill does not say it.
3. Katacombs' `AGENTS.md` says that a failing sensor is unfinished work and that the agent must fix the design problem a sensor names. Ours says nothing.

This work removes those differences, so that later real tasks measure Luna (`gpt-6-luna`) under instructions close to those of Katacombs. Success is the new text in place and every check green. Whether Luna reviews better is **not** decided here.

## Context and limits

- Starts from `main` after PR #59 is merged. If `.agent/design-review-luna.md` does not exist on `main`, stop and ask.
- Only text changes. Keep the gate, the recorder, the twelve questions and when the Stop asks exactly as they are. A recorded review with findings still lets the turn end.
- Do not change `.codex/hooks.json`: a change there requires the maintainer to approve the hooks again.
- No instruction aimed at Luna, no example finding in the Stop message, and no Codex run.

## Decisions

1. **Drop the JSON from the Stop message, keep the pointer to the skill.** PR #58 added the example believing that, without it, Luna had read about 480 lines of scripts looking for the shape. The transcript of that run (session `01a25892`) shows otherwise: it asked for up to 220 and 260 lines of two scripts that had 14 and 44, in the same command that opened the skill, where the shape already was. So removing the example costs little, and the pointer says where the shape is without suggesting an empty answer. Luna also recorded zero findings in PR #57, before the example existed, so the example is at most part of the cause.
2. **Delete the skill's sentence instead of replacing it.** The skill already says "Record the review first, then fix what it found".
3. **No text about rejecting a wrong finding.** Katacombs has none, and the maintainer wants fixing to be the default.

## Milestones

### M1: The Stop message stops suggesting an empty review

Start with the test. In `test/sensors/stop-hook.test.mjs`, in "green sensors with source nobody reviewed hand the turn back for a design review", replace the assertion on the JSON line with:

```js
assert.match(answer.reason, /"The shape the recorder takes"/);
assert.doesNotMatch(answer.reason, /"findings"/);
```

Run `node --test test/sensors/stop-hook.test.mjs`. Expect only that test to fail, at the `doesNotMatch`.

Then, in `blockReason` of `scripts/design-due.mjs`, replace the sentence "The review has this shape; …", the blank line after it and the JSON line with one line, keeping one blank line before the file list:

    The JSON it takes is under "The shape the recorder takes" in the skill.

Run the same command; expect every test to pass.

### M2: The instructions say to fix what a sensor names

1. In `.agents/skills/design-sensor/SKILL.md`, section "The empty review is a real answer", delete "Findings never block the turn; they are kept for whoever reads `npm run design:report`." Keep the rest of the section. `npm run design:report` stays in "Quick start".
2. In `AGENTS.md`, after "Test-driven development", add:

       ## Sensors

       - A failing sensor is unfinished work, not a follow-up.
       - Fix the design problem a sensor names before ending the turn.

3. Keep the documentation true. Findings still do not block, but that is a limit of the Stop, not permission to leave them:
   - `SENSORS.md`: replace "and design findings never block" with "and the Stop does not check that the findings were fixed, although `AGENTS.md` tells the agent to fix them".
   - `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`: make the same change to "Findings never block: the next Stop…" and "Os achados nunca bloqueiam: o Stop seguinte…", keeping what they say about the next Stop.
4. In `.agent/design-review-luna.md`, under "Limites", the item "O teste não mostra se o texto atual também atrapalha a Luna" describes the Stop message in the present. Say that this was the text at the measured commit and that the example has since been removed. Change nothing else in the notes.

## Progress

- [x] M1: the changed test failed alone, at the `doesNotMatch`; with the new message, 61 of 61 pass.
- [x] M2
- [x] Final validation: `test:sensors` 149 of 149; `docs:sensor` PASS; `check` PASS, with lint, dup and mutation skipped because no Kof file changed.

## Validation

| # | Criterion | Source | Check |
| --- | --- | --- | --- |
| 1 | The Stop message contains no `"findings"` and points at the skill's section | Katacombs `scripts/design-due.mjs`, `blockReason`; decision 1 for the pointer | the M1 test, seen red first |
| 2 | A review with findings still ends the turn | current behavior, kept on purpose | existing test "a review with findings satisfies the Stop, because design findings never block", unedited and green |
| 3 | The skill no longer says findings do not block | Katacombs `.agents/skills/design-sensor/SKILL.md` | `grep 'never block' .agents/skills/design-sensor/SKILL.md` prints nothing |
| 4 | `AGENTS.md` carries both rules | Katacombs `AGENTS.md`, "Sensors" | read the section |
| 5 | Nothing outside the named files changed | this plan | `git diff main --stat` lists only `AGENTS.md`, `SENSORS.md`, the skill, both `docs/desenvolvimento` files, `scripts/design-due.mjs`, `test/sensors/stop-hook.test.mjs`, the note, and this plan until it is removed |

Final commands; each must exit 0:

    npm run test:sensors
    npm run docs:sensor
    npm run check

Delivery: commit the change with this plan, then remove the plan in a last commit. Write the pull request description, in English, to `.agent/tmp/pr-description.md` (ignored by Git). Do not open the pull request.
