# Tell the story of SiFuture on the credits screen

## Purpose and success

After the Kof opening, the credits screen tells why the game exists: an artificial intelligence drains Earth and the nearby planets, the galaxy falls apart, and the mining machines are programmed by accident to take energy from living beings. The fighter destroys three machines, the energy they release forms the author's credits, and the story ends with "Sobreviva." before the menu.

Success: a player who opens the game and waits sees the eleven scenes in order, reads every sentence and the complete credits, can open the GitHub link, and reaches the menu after 68 seconds. A fast reader moves one scene at a time with "Próxima cena", and a player in a hurry touches "Pular história" and is on the menu at once. The picture stays as fluid as the rest of the game on the maintainer's phone.

## Context and limits

This work starts after [Keep only match rules in game/](match-rules-only.md) is merged. That pull request moves the screens, credits included, to `src/main/kof/sifuture/screens/`, so nothing here touches `src/main/kof/sifuture/game/`. The names below are the ones after that move.

The approved reference is the [prototype](https://claude.ai/artifact/2TT1LivEYHGuXe2gm3bYuH), private to the maintainer. Its source, `modelo.html`, is in the maintainer's local `.agent/tmp/historia/` and, as `fonte-prototipo.html`, in the zip attached to the Notion item "SiFuture: personagens da história como inimigos aleatórios do Desafio Diário". Without them, the scene table below is enough to rebuild the story, but not the exact pixels.

What exists today:

- `screens/Credits.kf` counts the credits screen; `ScreenFlow` advances it and leaves it for the menu. The texts are labels created in `ScreenTexts.kf` and moved by `web/page.css` (`#credits`).
- `Scenes.kf` turns the open screen into a `Scene`, a list of sprites. `SpriteBoard.kf` draws them with `canvas.drawImage`. Kof's canvas has no rectangle fill, and one unit of the field is two CSS pixels.
- A step lasts 30 ms and a picture is drawn every 15 ms (`Motion.PICTURE_MS`). `halfwaySprites` searches the previous list for every tracked sprite, so its cost grows with the square of their number.
- Art is drawn by `scripts/art/*.ts`, written to `assets/` by `node scripts/art/generate.ts`, listed in `Sheet.kf`, and shipped in one `pictures.pack` ordered by `scripts/picture-pack.ts`. The PNGs add up to 321,194 bytes.
- There is no visible skip control. A full page button with the accessible name "Pular créditos" receives the touch (`touchedAnywhere` in `ScreenPresentation.kf`).

Limits:

- Match rules, scores, menu, hangar, and the Kof opening do not change. Nothing is stored between visits. There is no sound.
- The daily challenge enemies are separate work, already recorded in Notion.
- On wide screens the story stays in the central 352 px field, and only the stars cover the page.
- Commits, push, and merge happen only when the maintainer asks.

### The story

Exact texts, in order. A sentence may break into lines, but no word changes.

| # | Steps | Text | What the player sees |
|---|---|---|---|
| 1 | 167 | Usando a inteligência artificial como desculpa, | A living Earth turns; a mechanical eye wakes above it and sends signals. |
| 2 | 167 | todos os recursos do planeta Terra foram consumidos | Eight miners drill; Earth dries and loses pieces while its energy rises to the eye. |
| 3 | 150 | para alimentar a ganância e o lucro excessivo. | Coins spiral into the eye, which grows and shows a money sign. |
| 4 | 250 | E não parou na Terra: os planetas próximos também foram explorados, | The swarm drains a red, a ringed, and an icy planet. |
| 5 | 183 | o que acabou causando um desequilíbrio na galáxia. | The galaxy tilts, turns red, and loses its arms. |
| 6 | 150 | Estamos em completo caos. | Earth splits; meteors, explosions, and a red alarm. |
| 7 | 267 | E o pior: as máquinas usadas para explorar os recursos minerais foram programadas, sem querer, | A panel reads "Extrair energia de:", "minérios" checked and "seres vivos" not. A meteor bounces on it and checks the second box at step 167. |
| 8 | 233 | para tentar extrair energia dos seres vivos. | Three machines lift a tree, a fish, and a little creature; the one that swallows the fish becomes the subchief at step 150. |
| 9 | 183 | E aconteceu assim, tudo sem querer. | The boss arrives with machines and subchiefs, and turns red. |
| 10 | 367 | Copyright (c) 2006-2007 / Renan Franca / Contato: / renan.andradefranca@gmail.com / github.com/renanfranca / Todos os direitos reservados. | The fighter destroys three machines; their energy forms the credits, which appear at step 137 and are complete from step 154 to the end of the scene. |
| 11 | 150 | Sobreviva. | The fighter speeds away, sweeps the credits off, and the word lands at step 29. |

Total: 2,267 steps, 68.01 s. The prototype's closing logo is not a scene: the menu already enters with the logo.

## Definitions

- **Unit**: one art pixel, two CSS pixels. The field is 176 units wide.
- **Picture budget**: the 15 ms available to compute and draw one picture.

## Decisions

Approved by the maintainer on 2027-01-01:

- **The story plays on every start, and skipping goes straight to the menu.** Alternatives were playing it once per browser, a shorter cut, or stopping at the credits. Consequence, accepted: whoever skips before scene 10 does not see the credits.
- **It lasts 68 s**, as in the prototype.
- **The credits stay in scene 10**, together and readable, instead of spread over the scenes or after "Sobreviva.".
- **The machine becomes the subchief in scene 8**, and the bosses are not hidden.
- **One pull request in two stages**, each ending with a link for the phone.
- **This replaces the 2006 credits movement.** `MenuJourney.kf` protects the sliding blocks of the original game ("credits enter exactly at twelve wait six seconds and leave one empty frame"). The approval of the story is the exception that retires that test and the matching timing in `browser.ts`.

- **Two visible buttons: "Próxima cena" and "Pular história".** The first goes to the first step of the next scene and, in scene 11, to the menu; the second goes to the menu. The prototype's previous and pause buttons stay out. Consequence: during the story a touch outside the buttons does nothing, so nobody skips by accident. This changes today's contract, in which a touch anywhere skips the credits. The Kof opening keeps the touch anywhere.
- **Right arrow goes to the next scene; Enter and Space skip to the menu**, as they do today on the credits. Holding a key counts once. Enter or Space on a focused button or link activates that control instead.
- **Scene and texts use the same 352 by 440 CSS pixel area as the menu, and the buttons sit at the foot of the screen**, close to the thumb. In a short window they move up to the texts without covering them. On a tall phone the scene is slightly higher than in the prototype.
- **Both READMEs carry the complete story**, in the maintainer's words in Portuguese and translated in English. Alternatives were one sentence or nothing.

Chosen in this plan, as a consequence of the above: on wide screens the buttons stay right below the 440 px area instead of at the foot of a tall window, so that they remain near the story.

## Risks

- **The picture budget.** The prototype draws about 1,300 points for the galaxy and 2,702 for the credits; the game draws about 50 images per picture today. Milestone 1 measures both before any scene is built on them. If a target is missed, bring the numbers and the options to the maintainer before reducing anything.
- **Download size and order.** Planet and galaxy frames could double the picture pack. Limit: at most 350,000 additional bytes of PNG. Menu pictures stay first in the pack, because whoever skips needs them first; scene 1 comes next, then the hangar, the match, and the other scenes in story order.
- **Ranking.** A change in `game/` would change `rulesVersion`, and the Worker would refuse the score of matches in progress. The story must not need one; A14 checks it.
- **Flashing light.** No more than three full page flashes in any second, and none brighter than half white, the limit already used for explosions (`Flash.BRIGHTEST_BLAST`).

## Milestones

Work on a branch created from `main`. Kof behavior is test first, one behavior per cycle, with the `tdd-behavior-autonomous-quiet` skill. Before any Kof decision, read the matching files in `~/projects/kof/training/`. Production files stay under 150 non-blank lines and functions under 25, so each group of scenes has its own file.

### Milestone 1: prove the two heavy scenes

Produces evidence, not game behavior.

- In `.agent/tmp/historia/`, build a probe from the real `SpriteBoard` and `Playback`: 2,702 moving points for the credits, and the galaxy in two forms, as 1,300 points and as PNG frames.
- Measure the time of a picture in Chrome with the processor slowed four times through CDP, then pictures per second on the phone with the existing meter in `.agent/tmp/medidor/`.
- Estimate the bytes of the planet and galaxy frames with real files.

Accept when the median picture takes at most 8 ms and the 95th percentile at most 15 ms, slowed four times, and the phone shows at least 60 pictures per second. Record the chosen form and the numbers in "Decisions". If no form reaches the target, stop and ask.

### Milestone 2: scenes 1 to 6 (stage 1)

- Add `scripts/art/story-machines.ts`, `story-planets.ts`, and `story-galaxy.ts`; list the pictures in `scripts/art/sheet.ts` and `Sheet.kf`; order them in `scripts/picture-pack.ts`.
- Add `screens/Story.kf`: the step counter, the current scene, and its step. `ScreenFlow` advances it on `Screen.Credits`.
- Add `StoryScene.kf` to choose the scene, `StoryEarth.kf` for 1 to 3, `StoryPlanets.kf` for 4, and `StoryGalaxy.kf` for 5 and 6. Add `StoryTexts.kf` for the typed sentence and `StoryButtons.kf` for the two buttons, with styles in `web/page.css`. Route the right arrow in `KeyRouting.kf` and `ControlKeys.kf`, and take the credits out of `touchedAnywhere`.
- After scene 6, this stage shows the credits exactly as they are today, so the branch always has a complete path to the menu. "Próxima cena" on scene 6 goes to those credits.
- Update the journeys that skip the credits by touching anywhere: `hurriedPlayerSeesTheLogo`, `picturesComeOneByOneWithoutThePack`, and `touchAnywhereSkips` in `browser-opening.ts`, and `skipToMenu` in `fixture-page.ts`.
- Cover A1 to A5 and A9 to A13 for these scenes.

Accept when the focused tests pass, the captures at 360 and 1200 px match the prototype scene by scene, and the maintainer has a phone link and has approved the stage.

### Milestone 3: scenes 7 to 11 and the new credits (stage 2)

- Add `scripts/art/story-victims.ts` and `scripts/art/shapes/credits.txt`, the points of the credits texts captured once from the Jersey 10 font, so that points and labels coincide.
- Add `StoryMachines.kf` for 7 to 9 and `StoryCredits.kf` for 10 and 11.
- In `ScreenTexts.kf` and `web/page.css`, replace the sliding blocks with the credits of scene 10, keeping the ids `credits` and `credits-github`. Add the panel and "Sobreviva.".
- Remove `Credits.kf` with its constants, and the styles that only served them.
- Replace the retired test in `MenuJourney.kf`, and update the credits checks of `browser.ts`, `browser-opening.ts`, `browser-ranking.ts`, and `fixture-page.ts`.
- Cover A1 to A14 for the whole story.

Accept when every criterion below has recorded evidence and the maintainer has approved the phone link.

### Milestone 4: close the work

- Update the documentation listed below, run the full validation, record the `design-sensor` review, and check every decision and limit against the final branch.
- Write the pull request description with the evidence of each criterion. The pull request removes this plan.

## Validation

### Behavioral acceptance

"Kof" means a test in `src/test/kof/sifuture/`, which observes the open screen and the scene drawn for it. "Browser" means a journey in `test/journeys/` with the page clock paused. No check below exists yet, except where it says so.

| # | Context, action, and result | Source | Planned proof |
|---|---|---|---|
| A1 | The opening reaches its 80th step: scene 1 starts at its first step. After 166 more steps it is still scene 1; the next step shows scene 2. Each boundary in the table behaves the same. | Scene table | Kof: run from the start of the game through the real opening, and check the last step of each scene and the first of the next. The expected steps are literal numbers in the test. |
| A2 | With the story at step 2,266, one step shows the menu with option "Novo Jogo" selected, and the ship enters from x = -30. Another step moves it to -20. | Scene table; entrance already protected by `browser.ts` and `MenuJourney.kf` | Kof, and browser for the first menu picture |
| A3 | In each of the eleven scenes, "Pular história", Enter, or Space shows the menu at once, without stopping at scene 10. A second Enter on the menu opens the hangar, never a match. | Decisions on skipping and keys; `docs/jogar.md` | Kof, one row per scene for the confirmation; browser for the button by touch and by keyboard in scenes 1, 7, and 10 |
| A4 | Holding Enter on the opening skips only the opening: the story keeps running. Releasing and pressing again shows the menu. Holding the right arrow moves one scene, not several. | `docs/jogar.md`, "Holding Enter skips only one screen"; decision on keys | Browser, real `keydown` with 20 repeats. The story must still be on scene 1 for Enter, and on scene 2 for the arrow pressed in scene 1; both fail if a repeat counts as a press. |
| A5 | Each sentence is typed letter by letter, is complete at least 1.5 s before its scene ends, and is exactly the text of the table. "Sobreviva." appears alone, only in scene 11. | Maintainer's text | Browser: compare the whole text with literals 50 steps before the end of each scene, and check that the previous sentence is gone at the first step of the next scene. |
| A6 | In scene 7 at step 166 only "minérios" is checked; at step 167 both are and the panel is red. | Approved prototype, scene 7 | Kof for the sprites, browser capture for the color |
| A7 | In scene 8 at step 149 the middle machine is a miner; after step 158 it is the subchief, and the other two are still miners. | Decision on the subchief | Kof, by the pictures in the scene |
| A8 | In scene 10 no credits label is visible before step 137. From step 154 to 366 the six texts are complete, inside the 352 px field, without overlap. They are gone in scene 11. Touching the GitHub link, or pressing Enter on it, opens `https://github.com/renanfranca` in another tab, and the story does not skip. | Decision on credits; `CREDIT_LABELS` in `browser.ts` and `linksOpenInAnotherTab` in `browser-opening.ts` | Browser: reuse those two checks at the new moment, at 360 and 1200 px. The link must be hit by a real touch at its position, which fails if anything covers it. |
| A9 | The story plays once per page: returning to the menu from Controls, pause, and results does not replay it. Reloading the page plays it again. | `docs/jogar.md`; decision to play on every start | Existing checks for returning (`browser.ts` lines 286 and 673, name updated); add the reload |
| A10 | On a slow network, whoever skips at once still finds the complete logo on the menu, from a single request. Whoever skips only the opening sees Earth in the first picture of scene 1 once that picture has arrived, never another picture in its place. | `hurriedPlayerSeesTheLogo` in `browser-opening.ts` | Existing test, plus a check of the order inside the pack in `picture-pack.test.ts` |
| A11 | At 352 by 440, 360 by 640, and 1200 by 1000, no text is cut, no text covers another, and the page has no horizontal scroll. Both buttons are visible in the eleven scenes, are at least 44 px high, and cover no text or link. At 1200 px nothing of the story is drawn outside the 352 px field, except the stars. | Decisions on layout and wide screens | Browser, by the boxes of the labels in every scene; captures reviewed by eye |
| A12 | In every scene the phone shows at least 60 pictures per second, and no pause is longer than 100 ms after the first second. Full page flashes respect the limit in "Risks". | Measurements of 2026-12-28 on the phone, 63 to 67 pictures per second | Meter on the phone, one reading per scene; Kof counts the flashes along the 2,267 steps |
| A13 | "Próxima cena" or the right arrow at step 40 of scene 3 shows the first step of scene 4, equal to the one reached by waiting: same pictures, sentence typed from the start, nothing left from scene 3. From scene 10 it shows scene 11 without credits. In scene 11 it shows the menu. A touch on the field, on the sentence, or below them changes nothing in any scene, while the same touch on the opening still skips it. | Decision on the two buttons | Kof: compare the scene reached by the button with the one reached by steps. Browser: touch outside the buttons in scenes 1, 7, and 10, then confirm that the story is on the same scene and that time still moves it forward. |
| A14 | `rulesVersion` is the same before and after the story. | Decision to keep `game/` for match rules | `node scripts/rules-version.ts` on `main` and on the branch, and `git diff --stat main -- src/main/kof/sifuture/game` empty |

Three checks need care so that they can fail. A13 must touch a place that skips today, such as the middle of the field, because a touch on an empty margin would prove nothing. A3 must act in the middle of a scene, because at its last step the story could reach the menu by itself. A10 must slow the network before the page opens, because a loaded pack hides an ordering error.

Known gaps: the browser journeys use Chromium only, and the look of the scenes is judged by the maintainer, not by an automatic test.

### Commands

During a cycle, run the focused suite:

```bash
node scripts/kof-tests.mjs --target jvm
node test/journeys/browser-opening.ts
```

Before each commit that touches `src/`, `test/`, `tests/`, or `scripts/`:

```bash
npm run design:scope
npm run design:review -- -
npm run check
```

At the end of milestones 2, 3, and 4:

```bash
node scripts/art/generate.ts && git diff --exit-code assets
npm run check:task
```

Expected: every command exits with 0, each step prints `PASS` or a justified `SKIP`, and generating the art again changes no file. A green suite does not accept a criterion by itself: record, for each one, the command, the assertion or capture, and the observed result.

## Documentation

- `docs/jogar.md` and `docs/jogar.pt_BR.md`: the story, the two buttons and their keys, and that it plays on every start. Correct the sentences that say a touch anywhere skips the credits; it remains true only for the opening. Keep "once per page" and the link behavior.
- `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`: the descriptions of `browser.ts` and `browser-opening.ts`.
- `README.md` and `README.pt_BR.md`: the complete story near the beginning. The Portuguese text is the scene table without changes; the English one is a translation for the maintainer to review.

## Rollout and recovery

The story changes no rule, stored data, or version of the ranking, so publishing needs no special moment. After publishing, check the site on the phone.

To undo, revert the merge commit and publish again. There is no other step.

## Progress

- [x] Prototype approved and decisions recorded (2027-01-01)
- [x] Buttons, keys, layout, and README decided (2027-01-01)
- [ ] Pull request "Keep only match rules in game/" merged
- [ ] Maintainer's go ahead to start milestone 1
- [ ] Milestone 1: picture budget and download size measured
- [ ] Milestone 2: scenes 1 to 6, phone link approved
- [ ] Milestone 3: scenes 7 to 11 and credits, phone link approved
- [ ] Milestone 4: documentation, full validation, pull request
