# Tell the story of SiFuture on the credits screen

## Purpose and success

After the Kof opening, the credits screen tells why the game exists: an artificial intelligence drains Earth and the nearby planets, the galaxy falls apart, and the mining machines are programmed by accident to take energy from living beings. The fighter destroys three machines, the energy they release forms the author's credits, and the story ends with "Sobreviva." before the menu.

Success: a player who opens the game and waits sees the eleven scenes in order, reads every sentence and the complete credits, can open the GitHub link, and reaches the menu after about 63 seconds. A fast reader moves one scene at a time with a touch anywhere or "Próxima cena", and a player in a hurry touches "Pular história" and is on the menu at once. The picture stays as fluid as the rest of the game on the maintainer's phone.

## Context and limits

The screens live in `src/main/kof/sifuture/screens/`, so nothing here touches `src/main/kof/sifuture/game/`. The "Sobre" screen, which reuses scene 10, is the next pull request: see [about-screen.md](about-screen.md).

The approved reference is the [prototype](https://claude.ai/artifact/SYWESV97KcjUWntEeiXQc7), private to the maintainer, with the story, the menu, and the "Sobre" screen. Its source is in the maintainer's local `.agent/tmp/sobre/` (`cria.py`, `fluxo.js`) over `.agent/tmp/historia/modelo.html`. The galaxy of scene 5 and the forming credits of scene 10 were approved later, in the Kof simulation of `.agent/tmp/simulacao/` (`probe2.kf`, `gera2.py`, `pecas.ts`); where they differ, the simulation wins. Without them, the scene table and "The two heavy scenes" are enough to rebuild the story, but not the exact pixels.

What exists today:

- `screens/Credits.kf` counts the credits screen; `ScreenFlow` advances it and leaves it for the menu. The texts are labels created in `ScreenTexts.kf` and moved by `web/page.css` (`#credits`).
- `Scenes.kf` turns the open screen into a `Scene`, a list of sprites. `SpriteBoard.kf` draws them with `canvas.drawImage`. Kof's canvas has no rectangle fill, and one unit of the field is two CSS pixels.
- A step lasts 30 ms and a picture is drawn every 15 ms (`Motion.PICTURE_MS`). `halfwaySprites` searches the previous list for every tracked sprite, so its cost grows with the square of their number.
- Art is drawn by `scripts/art/*.ts`, written to `assets/` by `node scripts/art/generate.ts`, listed in `Sheet.kf`, and shipped in one `pictures.pack` ordered by `scripts/picture-pack.ts`. The PNGs add up to 321,194 bytes.
- There is no visible skip control. A full page button with the accessible name "Pular créditos" receives the touch (`touchedAnywhere` in `ScreenPresentation.kf`). Escape does nothing on the credits (`routeEscape` in `KeyRouting.kf`).
- In Kof 1.0.0-RC-1, `math.max`, `min`, `abs`, `clamp`, and `sign` with `Double` compile but fail to load on JS. Use `within` from `game/Bounds.kf` or an `if`; an `Int` argument is safe.

Limits:

- Match rules, scores, menu, hangar, and the Kof opening do not change. Nothing is stored between visits. There is no sound.
- The daily challenge enemies are separate work, already recorded in Notion.
- On wide screens the story stays in the central 352 px field, and only the stars cover the page.
- Push, pull request, and merge happen only when the maintainer asks.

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
| 10 | 193 | Copyright (c) 2006-2007 / Renan Franca / Contato: / renan.andradefranca@gmail.com / github.com/renanfranca / Todos os direitos reservados. | The fighter destroys three machines; their energy forms the credits, which are in place at step 105, become the real text by step 112, and stay to the end of the scene. |
| 11 | 150 | Sobreviva. | The fighter speeds away, sweeps the credits off, and the word lands at step 29. |

Total: 2,093 steps, 62.79 s. The prototype's closing logo is not a scene: the menu already enters with the logo.

### The two heavy scenes

Approved by the maintainer on 2027-01-01, after seeing the simulation on the phone.

- **Galaxy, scene 5.** 1,300 points, each one image: three arms, cream near the center, blue and purple outside, one point in 17 twice as large, and a white core of 19 by 15 units. From 1.8 s to 5.2 s it turns red and loses points. The tilt varies by 0.2 around 0.36, not by 0.34 as in the prototype, so it never becomes a thin line.
- **Credits, scene 10.** 999 pieces instead of 2,702 points. Jersey 10 is drawn on a grid of 3/56 em, so at 28 px one cell is 1.5 CSS pixels and at 56 px it is 3; both fall exactly on canvas pixels. Each piece is a rectangle of at most 4 by 4 cells, flies as a small dot, and becomes its part of the letter when it arrives. The real text then fades in over the pieces in 200 ms, and only the blue shadow of the name appears. The credits therefore use 28 px, and the name 56 px, instead of 26 and 52.
- **Baseline.** The small lines need a baseline 21 px below their top, and the name 43 px, for zero different pixels between pieces and text.

## Definitions

- **Unit**: one art pixel, two CSS pixels. The field is 176 units wide.
- **Picture budget**: the 15 ms available to compute and draw one picture.

## Decisions

Approved by the maintainer on 2027-01-01:

- **The story plays on every start, and skipping goes straight to the menu.** Alternatives were playing it once per browser, a shorter cut, or stopping at the credits. Whoever skips before scene 10 does not see the credits; the "Sobre" screen will show them.
- **It lasts about 63 s.** The credits of scene 10 are complete at 3.3 s and stay for 2.5 s. The first version, 4.6 s plus 6.4 s, was too slow for the maintainer, and so was 3.3 s plus 4.7 s. The other ten scenes keep their times.
- **The credits stay in scene 10**, together and readable, instead of spread over the scenes or after "Sobreviva.".
- **The machine becomes the subchief in scene 8**, and the bosses are not hidden.
- **Two pull requests.** This one has two stages, each ending with a link for the phone. "Sobre" comes next.
- **This replaces the 2006 credits movement.** `MenuJourney.kf` protects the sliding blocks of the original game ("credits enter exactly at twelve wait six seconds and leave one empty frame"). The approval of the story is the exception that retires that test and the matching timing in `browser.ts`.
- **A touch anywhere goes to the next scene**, and so does the visible button "Próxima cena". In scene 11 they go to the menu. The button "Pular história" goes to the menu from any scene. There is no way back: the prototype's previous and pause buttons stay out. Consequence, accepted: a touch by accident passes a scene, which can be seen again in "Sobre". Touching the GitHub link only opens the link.
- **Enter, Space, and the right arrow go to the next scene; only Escape skips to the menu.** Holding a key counts once. Enter or Space on a focused button or link activates that control instead. Consequence: Enter, which skips the whole credits today, no longer does.
- **Scene and texts use the same 352 by 440 CSS pixel area as the menu, and the buttons sit at the foot of the screen**, close to the thumb. In a short window they move up to the texts without covering them. On a tall phone the scene is slightly higher than in the prototype.
- **Both READMEs carry the complete story**, in the maintainer's words in Portuguese and translated in English. Alternatives were one sentence or nothing.

Chosen in this plan, as a consequence of the above: on wide screens the buttons stay right below the 440 px area instead of at the foot of a tall window, so that they remain near the story.

Measured on 2027-01-01, with the real `SpriteBoard` and one `Sprite` per point, on the maintainer's Android phone. The last form is the chosen one:

| Scene | Pictures per second | 95th percentile of the work in a picture |
|---|---|---|
| Galaxy, 1,300 points | 66.1 to 66.8 | 6.3 ms |
| Credits, 2,702 points | 33.6 | 12.2 ms |
| Credits, 1,590 pieces | 59.8 | 7.1 ms |
| Credits, 999 pieces, with fighter, machines, and explosions | 66.6 | 5.7 ms |

The real game on the same phone, scenes 1 to 6: 66.7, 66.7, 66.6, 66.7, 61, and 66.7 pictures per second. The galaxy's longest pause was 23 ms, and its 95th percentile 7.7 ms.

With the eleven scenes finished, Chrome slowed four times gives 58.3 in the galaxy and at least 66.5 in every other scene, including 10 and 11. Scenes 7 to 11 still need the phone.

Chrome with the processor slowed four times predicted the same order: 62, 32, 56, and 67 pictures per second. Use it before asking for the phone.

## Risks

- **The picture budget.** Measured and met on the maintainer's phone; see "Decisions". A scene that uses more pieces than these two must be measured again before it is accepted.
- **Download size and order.** Planet and galaxy frames could double the picture pack. Limit: at most 350,000 additional bytes of PNG. Menu pictures stay first in the pack, because whoever skips needs them first; scene 1 comes next, then the hangar, the match, and the other scenes in story order.
- **Ranking.** A change in `game/` would change `rulesVersion`, and the Worker would refuse the score of matches in progress. The story must not need one; A14 checks it.
- **Flashing light.** No more than three full page flashes in any second, and none brighter than half white, the limit already used for explosions (`Flash.BRIGHTEST_BLAST`).

## Milestones

Work on a branch created from `main`. Kof behavior is test first, one behavior per cycle, with the `tdd-behavior-autonomous-quiet` skill. Before any Kof decision, read the matching files in `~/projects/kof/training/`. Production files stay under 300 non-blank lines and functions under 25, so each group of scenes has its own file.

### Milestone 1: prove the two heavy scenes (done)

The galaxy and the credits keep their approved look inside the picture budget; the numbers are in "Decisions". The bytes of the planet frames are still unmeasured: measure them with real files at the start of milestone 2, against the limit in "Risks".

### Milestone 2: scenes 1 to 6 (stage 1)

- Add `scripts/art/story-machines.ts` and `story-planets.ts`; list the pictures in `scripts/art/sheet.ts` and `StoryArt.kf`; order them in `scripts/picture-pack.ts`.
- Add `screens/Story.kf`: the step counter, the current scene, and its step. `ScreenFlow` advances it on `Screen.Credits`.
- Add `StoryScene.kf` to choose the scene, `StoryEarth.kf` for 1 to 3, `StoryPlanets.kf` for 4, `StoryGalaxy.kf` for 5, and `StoryChaos.kf` for 6. Add `StoryCaption.kf` for the typed sentence and `StoryView.kf` to show it with the two buttons, with styles in `web/page.css`. Route the right arrow, Enter, Space, and Escape in `StoryKeys.kf`, `KeyRouting.kf` and `ControlKeys.kf`. The full page button stays, but now passes a scene, and its accessible name changes.
- After scene 6, this stage shows the credits exactly as they are today, so the branch always has a complete path to the menu. Passing scene 6 goes to those credits, and passing them goes to the menu.
- Update the journeys that skip the whole credits with one touch: `hurriedPlayerSeesTheLogo`, `picturesComeOneByOneWithoutThePack`, and `touchAnywhereSkips` in `browser-opening.ts`, and `skipToMenu` in `fixture-page.ts`.
- Cover A1 to A5 and A9 to A13 for these scenes.

Accept when the focused tests pass, the captures at 360 and 1200 px match the prototype scene by scene, and the maintainer has a phone link and has approved the stage.

### Milestone 3: scenes 7 to 11 and the new credits (stage 2)

- Add `scripts/art/story-victims.ts`, `scripts/art/story-letters.ts`, which also writes `StoryLetters.kf`, and `scripts/art/shapes/credits.txt`, the pieces of the credits texts, captured once from the Jersey 10 font as described in "The two heavy scenes".
- Add `StoryMistake.kf` for 7, `StoryPrey.kf` for 8, `StoryRevolt.kf` for 9, `StoryCredits.kf` for 10 and 11, and `StoryTexts.kf` for the panel, the credits, and the last word.
- In `ScreenTexts.kf` and `web/page.css`, replace the sliding blocks with the credits of scene 10, keeping the ids `credits` and `credits-github`. Add the panel and "Sobreviva.".
- Remove `Credits.kf` with its constants, and the styles that only served them.
- Replace the retired test in `MenuJourney.kf`, and update the credits checks of `browser.ts`, `browser-opening.ts`, `browser-ranking.ts`, and `fixture-page.ts`.
- Cover A1 to A14 for the whole story.

Accept when every criterion below has recorded evidence and the maintainer has approved the phone link.

### Milestone 4: close the work

- Update the documentation listed below, run the full validation, and check every decision and limit against the final branch.
- Write the pull request description with the evidence of each criterion. The pull request removes this plan.

## Validation

### Behavioral acceptance

"Kof" means a test in `src/test/kof/sifuture/`, which observes the open screen and the scene drawn for it. "Browser" means a journey in `test/journeys/` with the page clock paused. No check below exists yet, except where it says so.

| # | Context, action, and result | Source | Planned proof |
|---|---|---|---|
| A1 | The opening reaches its 80th step: scene 1 starts at its first step. After 166 more steps it is still scene 1; the next step shows scene 2. Each boundary in the table behaves the same. | Scene table | Kof: run from the start of the game through the real opening, and check the last step of each scene and the first of the next. The expected steps are literal numbers in the test. |
| A2 | With the story at step 2,092, one step shows the menu with option "Novo Jogo" selected, and the ship enters from x = -30. Another step moves it to -20. | Scene table; entrance already protected by `browser.ts` and `MenuJourney.kf` | Kof, and browser for the first menu picture |
| A3 | In each of the eleven scenes, "Pular história" or Escape shows the menu at once, without stopping at scene 10. An Enter on the menu opens the hangar, never a match. | Decisions on skipping and keys; `docs/jogar.md` | Kof, one row per scene for Escape; browser for the button by touch and by keyboard in scenes 1, 7, and 10 |
| A4 | Holding Enter on the opening skips only the opening: the story stays on scene 1. Releasing and pressing again shows scene 2. Holding Enter, Space, or the right arrow moves one scene, not several. | `docs/jogar.md`, "Holding Enter skips only one screen"; decision on keys | Browser, real `keydown` with 20 repeats. The story must still be on scene 1 after Enter held since the opening, and on scene 2 for a key pressed in scene 1; both fail if a repeat counts as a press. |
| A5 | Each sentence is typed letter by letter, is complete at least 1.5 s before its scene ends, and is exactly the text of the table. "Sobreviva." appears alone, only in scene 11. | Maintainer's text | Browser: compare the whole text with literals 50 steps before the end of each scene, and check that the previous sentence is gone at the first step of the next scene. |
| A6 | In scene 7 at step 166 only "minérios" is checked; at step 167 both are and the panel is red. | Approved prototype, scene 7 | Kof for the sprites, browser capture for the color |
| A7 | In scene 8 at step 149 the middle machine is a miner; after step 158 it is the subchief, and the other two are still miners. | Decision on the subchief | Kof, by the pictures in the scene |
| A8 | In scene 10 no credits label is visible before step 105. From step 112 to 192 the six texts are complete, inside the 352 px field, without overlap. They are gone in scene 11. At step 104 the pieces alone draw the same letters as the labels. Touching the GitHub link, or pressing Enter on it, opens `https://github.com/renanfranca` in another tab, and the story stays on scene 10. | Decisions on credits and touch; `CREDIT_LABELS` in `browser.ts` and `linksOpenInAnotherTab` in `browser-opening.ts` | Browser: reuse those two checks at the new moment, at 360 and 1200 px. The link must be hit by a real touch at its position, which fails if the full page button covers it. For the letters, compare the pixels of the text colors with the labels hidden and then shown; zero may differ. |
| A9 | The story plays once per page: returning to the menu from Controls, pause, and results does not replay it. Reloading the page plays it again. | `docs/jogar.md`; decision to play on every start | Existing checks for returning (`browser.ts` lines 286 and 673, name updated); add the reload |
| A10 | On a slow network, whoever skips at once still finds the complete logo on the menu, from a single request. Whoever skips only the opening sees Earth in the first picture of scene 1 once that picture has arrived, never another picture in its place. | `hurriedPlayerSeesTheLogo` in `browser-opening.ts` | Existing test, plus a check of the order inside the pack in `picture-pack.test.ts` |
| A11 | At 352 by 440, 360 by 640, and 1200 by 1000, no text is cut, no text covers another, and the page has no horizontal scroll. Both buttons are visible in the eleven scenes, are at least 44 px high, and cover no text or link. At 1200 px nothing of the story is drawn outside the 352 px field, except the stars. | Decisions on layout and wide screens | Browser, by the boxes of the labels in every scene; captures reviewed by eye |
| A12 | In every scene the phone shows at least 60 pictures per second, and no pause is longer than 100 ms after the first second. Full page flashes respect the limit in "Risks". | Measurements of 2026-12-28 on the phone, 63 to 67 pictures per second | Meter on the phone, one reading per scene; Kof counts the flashes along the 2,093 steps |
| A13 | A touch on the field, "Próxima cena", Enter, Space, or the right arrow at step 40 of scene 3 shows the first step of scene 4, equal to the one reached by waiting: same pictures, sentence typed from the start, nothing left from scene 3. From scene 10 it shows scene 11 without credits. In scene 11 it shows the menu, and the same touch does not choose a menu option. | Decisions on touch and keys | Kof: compare the scene reached by passing with the one reached by steps. Browser: one real touch on the field and one on the button, in scenes 1, 7, and 10, each passing exactly one scene. |
| A14 | `rulesVersion` is the same before and after the story. | Decision to keep `game/` for match rules | `node scripts/rules-version.ts` on `main` and on the branch, and `git diff --stat main -- src/main/kof/sifuture/game` empty |

Three checks need care so that they can fail. A13 must count scenes, because a touch on the button that also reached the full page button would pass two and still "work". A3 must act in the middle of a scene, because at its last step the story could reach the menu by itself. A10 must slow the network before the page opens, because a loaded pack hides an ordering error.

Known gaps: the browser journeys use Chromium only, and the look of the scenes is judged by the maintainer, not by an automatic test.

### Commands

During a cycle, run the focused suite:

```bash
node scripts/kof-tests.mjs --target jvm
node test/journeys/browser-opening.ts
```

At the end of milestones 2, 3, and 4:

```bash
node scripts/art/generate.ts && git diff --exit-code assets
npm run check:task
```

Expected: every command exits with 0, each step prints `PASS` or a justified `SKIP`, and generating the art again changes no file. A green suite does not accept a criterion by itself: record, for each one, the command, the assertion or capture, and the observed result.

## Documentation

- `docs/jogar.md` and `docs/jogar.pt_BR.md`: the story, the touch anywhere, the two buttons, the keys, and that it plays on every start. Correct the sentences that say a touch or Enter skips the credits: now they pass one scene, and only "Pular história" and Escape skip all. Keep "once per page" and the link behavior.
- `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`: the descriptions of `browser.ts` and `browser-opening.ts`.
- `README.md` and `README.pt_BR.md`: the complete story near the beginning. The Portuguese text is the scene table without changes; the English one is a translation for the maintainer to review.

## Rollout and recovery

The story changes no rule, stored data, or version of the ranking, so publishing needs no special moment. After publishing, check the site on the phone.

To undo, revert the merge commit and publish again. There is no other step.

## Progress

- [x] Prototype approved and decisions recorded (2027-01-01)
- [x] Buttons, keys, layout, and README decided (2027-01-01)
- [x] Pull request "Keep only match rules in game/" merged (#91)
- [x] New prototype with menu and "Sobre" approved; touch, keys, and times changed (2027-01-01)
- [x] Milestone 1: picture budget met on the phone, looks approved (2027-01-01)
- [x] Maintainer's go ahead for milestone 2 (2027-01-01)
- [x] Milestone 2: scenes 1 to 6 implemented and tested
- [x] Milestone 2: phone link approved, with one picture rate reading per scene (A12)
- [x] Milestone 3: scenes 7 to 11 and the credits implemented and tested
- [ ] Milestone 3: phone link approved, with one picture rate reading per scene (A12)
- [ ] Milestone 4: documentation, full validation, pull request
