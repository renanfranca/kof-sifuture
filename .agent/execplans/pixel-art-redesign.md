# Give SiFuture one pixel art look and fluid motion

## Purpose and success

SiFuture mixes blown up 2006 sprites, browser fonts and flat buttons, and the
special has no visible effect. After this work every screen shares one original
pixel art style, the special is a pleasure to fire, motion is smooth on a phone,
and the game says clearly that it is made in Kof. The rules, the score, the
timing of the special and the ranking contract do not change.

The approved reference is the playable prototype v8, kept locally in
`.agent/tmp/estetica/` (`modelo8.html`, `arte.mjs`, `cacas.mjs`, `emo.mjs`,
`logo2.mjs`). When this text and the prototype disagree on looks, the prototype
wins; when they disagree on rules, `src/main/kof/sifuture/game/` wins.

## Context and limits

- One branch and one pull request, three stages. Each stage ends with a phone
  link and waits for the maintainer. Merge only when all three are accepted.
- The world stays 176 x 220 units. One art pixel is one world unit.
- Kof Canvas has no `imageSmoothingEnabled`, no `fillRect` and no font setter.
  Art is therefore delivered already enlarged four times and drawn 1:1 on a
  704 x 880 canvas, so nothing is resampled and sprites can move by a quarter of
  a unit. The page CSS scales the canvas with `image-rendering: pixelated`.
- Kof has no `@font-face`. The page delivers the pixel font (Jersey 10, SIL OFL,
  hosted by us, licence text in `fonts/`). Long texts and ranking names use the
  system font.
- No HTML, CSS or JavaScript goes inside `.kf` files. The page is a separate
  host file that the build copies.
- Out of scope: ghosts, match recording, verified `@`, audio, changes in Kof.

### Measured before planning

Built game, Chrome, 393 x 740 viewport, one match running, 44 to 46 images per
step, CPU slowed through CDP. Time of one 30 ms step, median:

| CPU | today | without page serialization |
| --- | --- | --- |
| full speed | 6.1 ms | 0.7 ms |
| 4 times slower | 47.2 ms, 20 steps/s | 2.6 ms, 33 steps/s |
| 6 times slower | 80.5 ms, 10 steps/s | 4.1 ms, 33 steps/s |

`kofUiCanvasDrawImage` in the Kof JS runtime calls `kofUiSerializeHtml()` after
every image, which turns all of `#kof-root` into text. Only the GraalJS runner
(`KofJsRunner.java`) reads that text; a browser never does. These are emulated
numbers: a real phone is measured in stage 1.

## Decisions

- **Own page instead of the Kof frame.** `web/index.html` opens the same
  generated `Default.mjs`. Alternative: keep the frame and style inside it;
  rejected because it cannot carry the font or remove the title bar. If a Kof
  release changes the page contract, the build test fails.
- **The page stops the serialization.** Once the game has mounted, the page
  changes the id of the root element, so `kofUiSerializeHtml()` returns at once.
  This depends on a runtime detail, so a browser test measures its effect and a
  comment-free named function (`stopPageSerialization`) isolates it. The proper
  fix belongs to Kof; proposing it there needs the maintainer's approval.
- **Two pictures per rule step.** The timer runs every 15 ms: the game advances
  on every second tick, and the other tick draws halfway between the previous
  and the current scene. Sprites carry an identity; without a match, or after a
  jump, they are not blended. A jump is more than 20 units in one step: the
  fastest legitimate movement is 10 (`BossSpecial.kf:31`, `MenuEntrance.kf:14`).
  A laser fired again from the same slot is a new sprite. A repaint caused by a
  key or a touch never advances an effect.
- **Match rules stay, navigation changes.** The Kof opening and the hangar are
  new screens and the ship is a choice, so `State.kf` and the navigation part of
  `Game.kf` change. Every other file in `game/` stays as on `main`.
- **Effects never use `rng`.** Meteors, items and enemies draw from it during
  the match (`Meteor.kf:22`, `Boss.kf:36`), so one extra draw by the shake or
  the sparks would change the match. Effects derive from the step count.
- **The special button stays able to receive a touch.** Today it is disabled
  when it cannot fire (`SpecialButton.kf:39`), and a disabled button cannot
  answer with a shake. It will only look off. The journeys that assert
  `isDisabled` change to assert that nothing is fired or spent.
- **Digits are our own drawing.** They keep the chubby shape of 2006 but are not
  a copy of the old pixels; row 19 compares them.
- **If the phone does not hold 60 pictures per second, nothing is cut.** Stop,
  bring the numbers and let the maintainer decide.
- **Art is original and reproducible.** The generators become TypeScript in
  `scripts/art/` and the PNG files in `assets/` are their output. All 2006 images
  leave `assets/`; Git history still has them, and NOTICE says so.
- **Seven charges fit on the special button.** From the eighth on, the last dash
  becomes a "+".

## Milestones

### Stage 1: page, opening, menu and hangar

1. Art pipeline: `scripts/art/*.ts` writes `assets/`; a tooling test checks the
   sizes and names that `Sheet.kf` expects.
2. `web/index.html`, `web/page.css`, font and Kof symbol; `scripts/kof-project.ts`
   publishes them in place of the generated page.
3. Serialization stop and two pictures per step; measure on the phone.
4. Kof opening (symbol, "Feito em Kof", "linguagem de programação"), then
   credits in Portuguese: "Copyright (c) 2006-2007", "Renan Franca" (short name,
   no cedilla), "Contato:" with the e-mail the credits already show and, below it,
   `github.com/renanfranca` written in full as a link to
   `https://github.com/renanfranca`, then "Todos os direitos reservados."
   The opening lasts 80 steps (2.4 s). One touch or key skips one screen only.
   The credits keep their 477 steps.
5. Menu with the arcade logo and the framed "Feito em Kof" link (Kof symbol, name
   and GitHub mark) to `https://github.com/KofLang/Kof4j`.
6. Novo Jogo opens the hangar with the last ship selected (Pesado at first);
   choosing one plays the 26 step take off and starts the match. As approved in
   the prototype, the hangar has no way back to the menu.

### Stage 2: match and special

1. World sprites, banking ship, engine flame, stars, explosions, glows.
2. Top bar: energy progress, 2006 digits, lives; the subchief and boss icons
   appear only after they are defeated.
3. Special: Cometa beams, half strength flash, wave, shake, trail; button that
   sinks, says "FOGO!", launches the missile, refuses with a shake, and shows one
   dash per charge.

### Stage 3: other screens

1. Pause with the match darkened behind it; "Confirmar (Enter)" and "Especial"
   hidden in menu and pause.
2. Result: score, "Deu ruim!", "Dá para melhorar!", "Mandou bem!" or
   "Não acredito!" with its emoticon, the form and the list on one screen, and
   the row "Você ficaria aqui" before sending.
3. Ranking, Controles, sideways notice.
4. README, NOTICE, `fonts/README.md`, development guide and maintainer notes, in
   both languages where they exist. Remove this plan in its own commit.

### Maintainer feedback on stage 2, to build with stage 3

Approved as they are: fighter size and collision, engine flame, the four shots,
fireball, meteor, item effects, reactor button, beams, shake, boss, great
explosions, top bar layout, hangar taps, logo, menu and credits. On the phone a
match held about 66 pictures per second.

- **Kof opening:** its pictures load first and the entrance starts only when they
  are ready, so the slices are seen as in stage 1. Same 80 steps.
- **One sky:** the stars outside the field always do what the field stars do:
  drift together on every screen, rush together at the take off and on the
  special, stop together on pause. The ones behind the top bar stay.
- **Special:** the stars burst into streaks when it is fired and slow back down
  until the last beam leaves. Meteors and enemies keep their speed.
- **Skipping:** a touch anywhere on the page, not only on the field, skips the
  opening and the credits. Links keep working as links.
- **Nose:** the glow of the weapon level leaves the fighter; the shot tells it.
- **Damage:** the marker ship of the top bar shows the lives as in 2006, lost in
  the redesign: flame with 3, failing engine with 2, broken wings with smoke and
  sparks with 1.
- **Pause button:** a smaller sibling of the reactor panel, bars above the word.
- **Pause screen:** the match frozen and darkened, options in the game font with
  the small fighter as marker.
- **Drag hint:** game font with an animated finger, below the field; it leaves on
  the first movement as today.
- **Result:** the score counts up, then the phrase lands with a thud and sparks; a
  touch goes to the end. Emoticons are ours, in pixels, with a short animation.
- **Ranking and Controles:** titles, positions, scores and buttons in the game
  font, pixel medals for the first three; names and long texts in the system font.
- **Commit budget:** the mutation limit of the commit goes from 180 s to 600 s; the
  90 s one of the Stop stays.

## Acceptance

Each line is context, action and result, with its source and planned check. All
checks are planned; none has been run. "Kof test" runs on JVM and JS.

### Stage 1

| # | Example | Source | Check |
| --- | --- | --- | --- |
| 1 | Opening the site shows no "terminated" and no title bar | maintainer | journey |
| 2 | In a match, write a marker into `kof__uiRootHtml` and advance one step: the marker is still there. On `main` the same check overwrites it | `JsRuntimeUiWidgets.java:534` | journey; seen failing before the change |
| 3 | A generated page without `id="kof-root"` or without the `Default.mjs` script makes the build fail naming what is missing, and the previous output is kept | own page decision | tooling test |
| 4 | A sprite at x 10 then 20 is drawn at 15 and then 20. A meteor that leaves at -25 and returns at 200 is drawn at 200, never between | maintainer: fluid motion | Kof test on the scene |
| 5 | 3000 ms of clock give 100 rule steps and 200 pictures; after each 30 ms the picture shows the current step | `Rules.STEP_MS` | journey |
| 6 | Three repaints in the same step leave the pixels equal, also during a special | existing `redraws` in `fixture-page.ts` | journey |
| 7 | Same seed and inputs, with every scene drawn and with none drawn: same score, lives, stage and meteor positions, special included | rules do not change | new Kof test, plus match suites in `src/test/kof/sifuture/game` unchanged |
| 8 | The Kof opening ends by itself after 80 steps and shows the credits. One touch on it shows the credits, not the menu; a second touch shows the menu. A held Enter skips only one | interview | Kof test and journey |
| 9 | Credits show the five texts of stage 1 item 4. Touching or pressing Enter on the GitHub address opens `https://github.com/renanfranca` in another tab and the credits stay; touching elsewhere skips them. Untouched, the menu opens at step 477 | maintainer; `Credits.kf` | journey, with the request to GitHub intercepted |
| 10 | In the menu, "Feito em Kof" opens `https://github.com/KofLang/Kof4j` in another tab and the menu stays | maintainer | journey |
| 11 | Novo Jogo shows the hangar and no match step runs. Furtivo, then a second tap on Pesado during take off: the match flies Furtivo. Pause, Reiniciar: starts at once, still Furtivo. Menu, Novo Jogo: Furtivo selected. Reloading the page: Pesado selected | interview, prototype | Kof test and journey |
| 12 | Enter held on Novo Jogo opens the hangar and chooses nothing until it is released and pressed again | `KeyRouting.kf` fresh press rule | Kof test |

### Stage 2

| # | Example | Source | Check |
| --- | --- | --- | --- |
| 13 | At 87 no enemy icon. Subchief alive at 89, still none. On the step that takes its last life, its icon appears, the boss icon does not. Boss alive at 147, only the subchief icon; boss defeated, both. New match: none | interview; `Match.kf:52` skips from 88 to 89 | Kof test |
| 14 | 3 charges and one press: beams start at -638, -319 and -638, 2 dashes left. A press while any beam flies spends nothing, adds no beam and shakes the button. When the last beam leaves, a press fires again | `SpecialBeam.kf:26`, `Weapons.canSpecial` | Kof test and journey |
| 15 | With 0 charges, or with the ship exploding, a press fires nothing, spends nothing and shakes the button | interview | Kof test and journey |
| 16 | 0 charges show no dash, 1 shows 1, 7 show 7, 8 and 9 show 6 dashes and "+" | prototype | Kof test |
| 17 | Pause during a special: 20 steps later the picture is equal; Continuar goes on from there. Reiniciar during a special: no beam, flash, shake or trail in the new match | `freeze` in `fixture-page.ts`, `resetMatch` | journey and Kof test |
| 18 | The shake moves the picture only: a meteor touches the ship on the same step as without it | rules do not change | covered by row 7 |
| 19 | No decoded image, reduced to one pixel per unit, equals an image on `main`; generating the art again gives exactly the files in `assets/` | original art decision | tooling test during the branch, recorded in the pull request |

### Stage 3

| # | Example | Source | Check |
| --- | --- | --- | --- |
| 20 | Menu, hangar and pause show neither "Confirmar" nor "Especial"; touching an option and pressing Enter still work. Pausing with the focus on Especial leaves the arrows and Enter working in the pause | interview | journey |
| 21 | Scores 1499, 1500, 2199, 2200, 3299, 3300 give Deu ruim!, Dá para melhorar!, Dá para melhorar!, Mandou bem!, Mandou bem!, Não acredito!, only after the count ends | `Rules.kf:37`, `HudScene.kf` | Kof test |
| 22 | List 5230, 1500, 960 and score 1180: "Você ficaria aqui" is third. Score 1500: still third, below the tie. Score 500: fourth. Empty list: first. The body sent holds only the typed name and the score | interview; `ranking.ts:3` | Kof test and ranking journey |
| 23 | Ten entries ending in 960. Score 970: the row is tenth and the 960 entry leaves the list. Score 960 or less: no such row | `LIMIT 10` | Kof test |
| 24 | Score 0: no form and no such row. Ranking opened from the menu: no such row | `RankingEntryRule.checkScore` | Kof test |
| 25 | Sending keeps the row; success replaces everything with the server's list; failure keeps the row and allows another try | `RankingModel.kf` | Kof test and ranking journey |
| 26 | Failed load: its message, no such row, sending still possible. A load answer that arrives after a successful send changes nothing | `RankingModel.kf` | Kof test |
| 27 | The result screen's "Feito em Kof" opens the Kof repository in another tab and a typed name is still there | maintainer | journey |

### Every stage

| # | Example | Source | Check |
| --- | --- | --- | --- |
| 28 | Drag, keyboard, focus, held keys, sideways pause and the 360 x 640 minimum behave as today | existing journeys | the eight journeys |

Existing assertions may change only for: names, sizes and texts above; the first
screen (`MenuJourney.kf:237`); the hangar between Novo Jogo and the match
(`MenuJourney.kf:46`, `61`, `117`, `261`, `311`, `343`, `KeyRoutingJourney.kf`,
browser journeys); the special button no longer disabled; "Confirmar" hidden;
the progress marker no longer coloured by the number of lives, as in the
prototype. Any other changed assertion stops the work and is reported.

### Phone

At stage 1 the local build measures itself for 10 s on the maintainer's phone,
with a test scene of at least 60 images because the final art is not wired yet.
It holds when there are 32 to 34 rule steps and at least 60 pictures per second.
The same measure runs in a real match with a special at stage 2. Below that,
stop and bring the numbers. The measuring code never enters the published build.

The maintainer accepts looks and fluidity on their phone at each stage link; no
test claims that.

## Risks

- **Journeys are tied to old names and sizes** (about 4,400 lines). The closed
  list of allowed changes is under Acceptance.
- **Mutation time.** Large `.kf` changes can pass the 90 s and 180 s limits.
  Commit in small steps; do not move code only to satisfy the limit.
- **Real phone slower than the emulation.** Measured at stage 1, before the rest
  of the art is wired.
- **Public site.** Pages deploys from `main`, so nothing changes for players until
  the merge. Recovery is reverting the merge commit.

## Progress

- [x] Prototype approved and performance cause measured
- [x] Stage 1 built; `npm run check:task` passed at 7b7832b
- [x] Stage 1 measured on the phone (63 to 67 pictures per second in a match) and accepted with the changes below, built together with stage 2
- [x] Prototype of the shots and the smaller fighter chosen by the maintainer (v13, 2026-12-28)
- [x] Stage 2 played on the phone, 66 pictures per second; feedback collected and built with stage 3
- [x] Stage 3 built (c04f50b, 7131777, 7f91f79, 383c344) and the guides updated in both languages
- [ ] Stage 3 accepted on the phone
- [ ] Final validation, plan removed, pull request ready

### Changes made during stage 1

- The static world art (ships, creatures, weapons, space) moved from stage 2 to
  stage 1. The moving background, the special and the top bar stay in stage 2.
- The credits move by CSS, because Kof `Style` accepts only a literal string.
  They still last 477 steps.
- "Confirmar" and "Especial" already leave the screen in the opening, credits,
  menu, hangar and pause.
- `score`, `score1` and the `result*` images stay from 2006 until stages 2 and 3.
- Existing assertions changed beyond the planned list: canvas text checks became
  page text checks, `menuPixels` and the equality of the boss files with 2006
  were removed, the tap beside the menu in `retainedOptions` moved, and `sprite`
  got a tolerance for outlines and covered areas.
- The keyboard journeys reach the match from `game-keyboard`, since
  `game-action` is no longer shown before it.
- The phone is measured by a script injected in a local copy of the build: the
  menu draws about 70 images per picture, above the 60 the plan asks for.

### Maintainer feedback on stage 1, to build with stage 2

- **Hangar:** the first tap selects and turns the fighter; a tap on the selected
  one ("Toque para decolar") takes off. The last fighter opens selected, so
  repeating it costs one tap. This replaces the first tap of row 11.
- **Fighter size:** the drawing returns to the 2006 width (about 37 units) and
  the collision follows the drawn fighter instead of 50 x 20. This is an approved
  rule change and makes the match easier than for the scores already sent.
- **Shake:** as in the prototype. Strong when the special is fired and when the
  ship, the subchief or the boss explodes, short when the special hits. A meteor
  destroyed by a common shot throws glowing particles and does not shake.
- **Weapon levels** (looks only; `Weapons.kf` rules stay): the shot heats up.
  Level 0 blue needle; 1 solid cyan dart; 2 golden helix plus the fireball;
  3 plasma plus a fireball of the same size as level 2, hotter and with sparks,
  so it hides fewer meteors and matches what it hits. The plasma is a thin crescent
  blade with embers behind. No shot may have
  a round head with a thin tail or a spine with ribs: the maintainer rejected
  both. Today levels 2 and 3 look alike.
- **Levelling up:** the item breaks into particles drawn into the fighter, a ring
  in the colour of the new level opens and the nose glows, under one second,
  without stopping the match. Losing a level shatters the colour.
- **Meteor:** star heart. The cracks light up, the rock splits, its core shines
  and a thin halo opens like an eclipse, in the colour of the shot that hit it.
  The effect outlasts the six collision steps and never hurts. A mote flies to
  the score, which hops.
- **Life item:** a green glow and ring around the fighter; a small fighter of
  light flies to the life counter, which hops. The life itself is granted on
  pickup, as today.
- **Special hit:** the beam brightens through three clearly different tones, as in 2006.
- **Yellow shot:** torn fireball. It is drawn under the fighter, leaves the nose
  as a thin beam, thickens, forms the ball and fires. It hurts from the first step, as
  today; forming is only visual. A hit that leaves it alive shows a piercing
  streak and it flies on; the hit that takes its last life, always the case on
  the subchief and the boss, opens a fire arc.
- **Boss:** three distinct shots: basic, evolved (grows in flight) and the one
  from below. Basic and evolved are a spinning urchin with an eye; the one from
  below is a green lance coming from another dimension, through a portal.
  Basic and evolved are drawn under the boss and come out from behind it. Their timing does not change.
- **Explosions:** each its own. Fighter: fire and metal; subchief: electric blue;
  boss: a chain, bones and metal flying, and a final flash.
- **Special button:** a reactor with three tubes, one comet each. It is never
  disabled for the browser; the game decides whether it fires. Firing bursts the
  glass and three trails leave for the edge the beams enter from. The tubes
  refill one by one until the last beam leaves, then a glint. Without a charge
  they stay dark. A refused press sinks, shakes and sparks red. This replaces
  the missile icon.
- **Engine:** bigger flame when the fighter moves forward.
- **Progress marker:** centred on the track; it is about 3 units low today.
- **Screen area:** on a phone the game grows to the full width, stars cover the
  whole page, the gray outline goes away and the buttons move down near the
  thumb. The field stays 176 x 220 units, so rules and difficulty do not change.
- The shots and the smaller fighter are chosen in a prototype first
  (`.agent/tmp/estetica/v13`, not versioned).

### Maintainer feedback on stage 3 (2026-12-29), interview on the phone build fcecf61

To build:

1. The flash covers the whole page, not only the game, in the special, the electric and the great explosions and the take off.
2. The stars around the game shake with it; the buttons stay still.
3. Shots, fireball, arcs, engine flame and explosions near the lower edge are drawn whole over the sky below the game, behind the buttons. The game area, the limits of the ship and the contacts do not change. The two falling meteors keep leaving at the edge, and nothing travels in the area of the buttons.
4. Controles recovers the prototype v8 (`.agent/tmp/estetica/v8`), with the current art: the chosen fighter following the hand, the reactor pressed and the three beams, the turning crystal beside the text about charges, and drawn keys instead of the table.
5. The meter of the phone link records what was on the screen in each pause. Measured on the phone in a match of fcecf61: 60.2 frames per second typical, worst 10 s 51.4, longest pause 239 ms once, 6 of 91 samples above 100 ms (stage 2: 19 of 116).
6. The Ranking screen is too plain. Prototype A: podium for the first three. Prototype B: arcade board filling the screen, lines sliding in, a ship passing behind.
7. The pause screen looks empty. Prototype A: dashboard with lives, score, charges and weapon level over the options. Prototype B: compact framed menu with the match visible around it.
8. Titles of the screens in the lettering of the game. Read as the logo lettering (gradient and shadow) for Ranking, Pausa, Controles and Pontuação; the maintainer still has to confirm this reading in the prototype.

Decided after the prototype: the pause stays as it is (items 7 and its title are dropped); the Ranking screen keeps its list and only gets a larger logo that fills the empty space (replaces item 6); the titles keep the current lettering (item 8 dropped).

### Interview on the phone build 1c33ab0 (2026-12-29)

Accepted: logo after a fast skip, flash and shake of the page, Controles, Ranking logo, title lettering, fluidity.

To build:

1. Meteor (replaces the end of item 3): a falling meteor continues below the field, behind the buttons, until it leaves the page. A shot or the special breaks it there as any other, for five points. It does not touch the ship. The next meteor starts exactly as before.
2. Points: a life taken outside a fight gives 50 at once, instead of 10; during the subchief or the boss it gives nothing, so a slow fight never pays. Each death takes 50, never below zero.
3. Score: every gain sends light to the score, which counts up, stronger with the value (meteor, capsule, life in green, subchief and boss golden). A loss turns the numbers red, shakes them, counts down and drops red sparks. No number such as -50 is written.
4. Ratings start at 1700, 2500 and 3800 (were 1500, 2200 and 3300).

Approved as they are: opening and touch anywhere, stars and their rush, damage on the marker, nose of the ship, pause button, drag hint, count of 5 points per step as in 2006, phrases and emoticons, form and list on the result. The published scores made with the larger ship stay.

## Validation

Tests first for every behaviour in the tables. Before each commit:
`npm run design:scope`, read the files, fix, `npm run design:review -- -`.

At each stage: `npm run check:task` passes (gate plus the eight journeys), then
`npm run ranking:local` and a phone link. At the end, also
`bash tests/ci-contract.sh`, because the Pages build step uses
`scripts/kof-project.ts`. It needs `rg` and `yq`, which are not installed on this
machine today; without them this check is reported as not run.

Before calling a stage complete, for each of its rows: read the cited source
again, confirm that the assertion would fail with the wrong behaviour, and record
the command and the observed result in the pull request description. A green
suite alone does not accept a row; a row without evidence is reported as open.

Built after the prototype: items 1 to 6, plus the logo that was missing on the
menu when the opening and the credits were skipped at once (reported by the
maintainer). Cause: 744 separate requests; the letters of the logo were drawn
before they arrived. Fix: pictures with a palette (936 KB to 312 KB, same pixels)
in one ordered `pictures.pack`, with a fallback to separate requests.
