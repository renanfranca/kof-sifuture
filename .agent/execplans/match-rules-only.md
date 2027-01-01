# Keep only match rules in game/

## Purpose and success

`src/main/kof/sifuture/game/` must hold only what decides a match. Today it also holds the Kof opening, the credits, the menu, and the hangar. Because `rulesVersion` is a hash of every file there, adjusting any of those screens makes the Worker refuse, with `outdated_version`, the score of whoever was playing on a page opened before the publication.

Success: the player notices nothing. From then on, changing or adding a screen leaves `rulesVersion` as it was. This is the first of two pull requests; the [story on the credits screen](credits-story.md) comes next and does not touch `game/`.

## Context and limits

What was checked on 2027-01-01, at commit `071c3a0`:

- The replay starts at the match: `verifyPayload` in `replay/ReplayRunner.kf` calls `Game()`, `game.start(seed)`, and then `game.step()` while `game.screen == Screen.Play`. It never passes through a screen before the match.
- Inside `game/`, only `Game.kf` and `MenuRules.kf` use the opening, credits, menu, and hangar. No match file reads them or `Screen`.
- Outside `game/`, 13 production files use those members. Tests use them in about 270 lines, 141 of them in `MenuJourney.kf`, and name `Screen` 375 times.
- The verifier writes the name of the final screen in its archive (`finalScreen`, for example `Result`).

Limits:

- No visible change, no new screen, no story, no change in match rules, score, random sequence, replay format, or Worker.
- `Game` keeps pause and result, because a match can be paused and ends in a result.
- Push and merge happen only when the maintainer asks; commits on the branch are authorized.

## Decisions

Approved by the maintainer on 2027-01-01:

- **All screens leave `game/` together**, not only the credits.
- **The list of screens is separated too.** The alternative, moving only the classes, would still change `rulesVersion` for each new screen.
- **This is a pull request of its own, before the story.** Consequence: `rulesVersion` changes once, here. Doing it after the story would change it twice.

Design of this plan:

- `game/State.kf` replaces `Screen` with `MatchPhase { Idle, Play, Pause, Result }`. `Game` starts as `Idle`. The names `Play`, `Pause`, and `Result` stay, so the verifier's archive keeps its meaning. Only a malformed replay that never started changes, from `Opening` to `Idle`.
- A new directory, `src/main/kof/sifuture/screens/`, receives `Opening.kf`, `Credits.kf`, `MenuEntrance.kf`, `Hangar.kf`, the `Screen` enum, and `ScreenFlow.kf`, which also takes over the rules of `MenuRules.kf`. `ScreenFlow` owns the open screen, the selections, the sky, and the step and confirmation of each screen, and passes them to `Game` during a match.
- The open screen is never stored twice for a match: `ScreenFlow` derives `Play`, `Pause`, and `Result` from the phase of `Game`. Two copies could disagree.

## Risks

- **A match could change without notice**, for example if the seed were applied at another moment. Control: recorded replays must give the same score, steps, and lives before and after.
- **The publication refuses scores of matches in progress**, because `rulesVersion` changes this once. See "Rollout and recovery".
- **The change touches many tests.** Control: tests change how they reach a state, never an expected value. Any changed expectation stops the work and goes to the maintainer.

## Milestones

Work on a branch created from `main`. This is a refactoring, so the existing tests are the protection and stay green at each step. Before any Kof decision, read the matching files in `~/projects/kof/training/`.

### Milestone 1: protect the behavior

- Record the outcome of the replays used by `test/tooling/replay-module.test.ts` and, locally, of the verifier's archive when it has files: score, steps, lives, and final screen, with the engine built from `main`.
- Confirm that a test covers each passage between screens listed in M2 below; add the missing ones before moving anything.

Accept when the recorded outcomes are in `.agent/tmp/` and the new tests, if any, pass on the code of `main`.

### Milestone 2: move the screens

- Create `screens/` and move one screen at a time, in this order: opening, credits, menu entrance, menu, hangar. Then replace `Screen` in `game/`.
- Update the files that read them: among others `Main.kf`, `Playback.kf`, `GameControls.kf`, `ControlKeys.kf`, `KeyRouting.kf`, `MatchSession.kf`, `Scenes.kf`, `ScreenPresentation.kf`, and the three of `replay/`.
- Move the tests of the screens from `src/test/kof/sifuture/game/` to `src/test/kof/sifuture/screens/`, and update the fixtures in `tests/`.
- Remove the `CREDITS_*` constants from `Rules.kf`, keeping their values next to the credits.
- Split the work into four commits that pass the pre-commit check. The replay engine packs only `game/` and `replay/`, so `Game` can never depend on `screens/`, and that gives the order:
  1. the controls and the match session use `ScreenFlow`;
  2. the scenes and the page texts use `ScreenFlow`;
  3. `Game` keeps only the phase of the match;
  4. the four screen classes leave `game/`.

Accept when M1 to M6 below have evidence.

### Milestone 3: close the work

- Update the documentation, run the full validation and the `design-sensor` review, and write the pull request description. The pull request removes this plan.

## Validation

Results on 2027-01-01, on the whole change:

- **M1:** 226 matches (5 wins, 91 specials, 390 pauses, 387,641 steps, one real archived match) recorded with the engine of `main` give no difference in the new engine, and every tampered one is refused. With the seed shifted by one the comparison reports 452 differences, so it can fail.
- **M2:** the 717 Kof tests keep every expected value and pass on JVM and JS. Eight random sequences of 60,000 steps, run by the game of `main` and by the new one, give the same screen, selections, sprites, page state, and labels at every step, through the 18 passages between screens. With the take off one step longer they differ.
- **M3:** the ten browser journeys pass with `test/journeys/` untouched.
- **M4:** on the real tree, a line in `screens/Credits.kf` keeps the version and one in `game/Rules.kf` changes it; `rules-version.test.ts` covers both.
- **M5:** the search finds nothing in `game/`.
- **M6:** not checked yet.
- **Full validation:** `npm run check:task` passes on the whole change: 717 Kof tests on JVM and JS, 723 mutants killed and none alive, the ten browser journeys.

| # | Context, action, and result | Source | Planned proof |
|---|---|---|---|
| M1 | The same seed and inputs, run by the engine of `main` and by the new one, give the same score, steps, lives, and final screen, for a valid match and for a tampered one. | `.agent/specifications/ranking-replay-verification.md`, observable scenarios 4 and 6 | `test/tooling/replay-module.test.ts` with its expected values untouched, and the comparison recorded in milestone 1 |
| M2 | Every passage gives the same screen at the same step: opening to credits at step 80; credits to menu; menu to hangar, controls, and ranking, and back; hangar to match at step 26; pause, restart, and leaving; connection failure; result to menu. | Existing tests, which already describe the published game | `MenuJourney.kf`, `OpeningHangarJourney.kf`, `PauseNavigationJourney.kf`, and `MatchSessionJourney.kf`, with the same expected values |
| M3 | The player sees and does the same by touch, mouse, and keyboard. | `docs/jogar.md` | The ten browser journeys, without any edit to `test/journeys/` |
| M4 | Adding a line to any file of `screens/` leaves `rulesVersion` unchanged; adding one to `game/Rules.kf` changes it. | Specification, "`rulesVersion`" | Extend `test/tooling/rules-version.test.ts` with a file in `screens/`, and repeat on the real tree with `node scripts/rules-version.ts` |
| M5 | No file in `game/` names a screen outside the match. | Maintainer's decision | Search for `Opening`, `Credits`, `Menu`, `Hangar`, `Controls`, `Ranking`, and `Connection` in `game/`, reading each result; comments and unrelated words do not count |
| M6 | A match sent from the new build is accepted and verified; one started on the previous build is refused with the message that asks to reload the page. | Specification, observable scenarios 3 and 4; text in `RankingModel.kf` | `npm run ranking:local` with one real match; the refusal already has tests in the Worker |

M1 must include a match with lost lives and a special, because a short and empty match would pass even with a changed random sequence. M3 loses its value if a journey is edited to pass.

Known gap: no recorded replay reaches a full victory, a gap already listed in the specification.

Before each commit:

```bash
npm run design:scope
npm run design:review -- -
npm run check
```

At the end of milestones 2 and 3:

```bash
npm run check:task
```

Expected: exit 0, and `PASS` or a justified `SKIP` in every step. Record the observed result of each criterion, because a green suite does not accept them by itself.

## Documentation

- `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`: the table of files, the links to `MenuEntrance.kf` and `State.kf`, and the example with the `Screen` enum.
- `.agent/README.md`: one line saying that only match rules go in `game/`, and why.

## Rollout and recovery

Publish when few people are playing. Before the merge, run the ranking verifier and confirm that no score is pending: after the version changes, a pending score of the previous version stays pending. A match in progress on a page opened before the publication has its score refused, and the game asks the player to reload. Afterwards, play one match on the phone and confirm that its score is verified.

To undo, revert the merge and publish again, with the same care, because the version changes back.

## Progress

- [x] Scope, boundary, and order of the pull requests decided (2027-01-01)
- [x] Maintainer's go ahead to start (2027-01-01)
- [x] Milestone 1: behavior protected
- [x] Milestone 2: screens moved
- [x] Documentation and full validation
- [ ] M6 on the local ranking
- [ ] Pull request
