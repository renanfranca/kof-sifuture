# Add the "Sobre" screen to the menu

## Purpose and success

Whoever skips the story can still see who made the game, watch the story again, and learn which versions of the game and of Kof are running.

Success: a player chooses "Sobre" in the menu, sees the fighter destroy three machines whose energy forms the author's credits, and then reads the credits and both versions for as long as they want. From there they can open the links, watch the story, or go back.

## Context and limits

This is a separate pull request, after the one of [credits-story.md](credits-story.md) is merged, because it reuses scene 10, its pieces, its machines, and its buttons. Remove this file in the pull request that completes it.

The approved reference is the [prototype](https://claude.ai/artifact/SYWESV97KcjUWntEeiXQc7), private to the maintainer; add `#sobre` to open it on this screen. Its source is in the maintainer's local `.agent/tmp/sobre/`. The look of the forming credits is the one of scene 10 in the game.

What exists today:

- `MenuChoice.kf` lists the options, `ScreenFlow.menuChoiceCount` says how many there are, and `MenuRows.kf` and `ControlStyles.optionSlot` place them, 44 px each, from 240 px. The ranking is optional, so it may be missing.
- `GameVersion.kf` holds a number that `scripts/kof-project.ts` replaces at build time. `.kof-version` holds the Kof version of the build.

Limits: no file in `game/` changes, nothing is stored, and push, pull request, and merge happen only when the maintainer asks.

## Decisions

Approved by the maintainer on 2027-01-01:

- **"Sobre" is the last menu option**, after "Ranking". The options move up about 40 px so that four fit above the "Feito em Kof" badge, which stays in the menu.
- **Same author data as the story**, without changes: copyright 2006-2007, name, e-mail, GitHub link, and "Todos os direitos reservados."
- **Two badges side by side.** "Código do jogo" with "SiFuture vX.Y.Z" opens `https://github.com/renanfranca/kof-sifuture`. "Feito em Kof" with the version of `.kof-version` opens the Kof4j repository. Both versions come from the build, never typed by hand.
- **Same speed as scene 10**: credits complete at 3.3 s. The badges appear right after.
- **A rescue every 5 s**, while the screen is open. A machine arrives holding a fish, a tree, or a little creature in a bubble; the creature comes with a subchief. The fighter destroys the machine, the captive floats away free, and the energy makes the author's name shine.
- **Two buttons at the foot: "Ver a história" and "Voltar".** The story plays from scene 1 and returns to "Sobre" when it ends or is skipped. "Voltar", Enter, Space, or Escape go to the menu with "Sobre" still selected. A touch elsewhere does nothing.

## Milestones

### Milestone 1: the screen and its way in and out

Add the menu option, the screen with the credits already in place, the badges, and the buttons. Inject the Kof version in `scripts/kof-project.ts` in the same way as the game version. Accept when B1 to B5 pass.

### Milestone 2: the animation

Add the entrance and the rescues. Accept when B6 and B7 pass, and the maintainer has approved a link on the phone. Then update `docs/jogar.md` and its Portuguese version, and write the pull request description.

## Progress

- [x] Prototype and decisions approved (2027-01-01)
- [ ] Story pull request merged
- [ ] Maintainer's go ahead
- [ ] Milestone 1
- [ ] Milestone 2

## Validation

None of these checks exists yet.

| # | Context, action, and result | Planned proof |
|---|---|---|
| B1 | With the ranking offered, three presses of Down from "Novo Jogo" select "Sobre", and a fourth stays there. Without the ranking, two presses do. Enter opens the screen in both cases. | Kof, both menus |
| B2 | "Voltar", Enter, Space, and Escape each show the menu with "Sobre" selected. Enter held since the menu does not leave the screen. | Kof for the keys; browser for the held key and the button |
| B3 | "Ver a história" shows scene 1. After the last scene, and after "Pular história" in scenes 1 and 10, "Sobre" opens again. The story of the start of the game still ends in the menu. | Kof: both origins, because one alone would pass with a fixed destination |
| B4 | The badges show the version of the build and the content of `.kof-version`, and each link opens its address in another tab. | Tooling test that builds with a version different from the default; browser for the links |
| B5 | At 352 by 440, 360 by 640, and 1200 by 1000, no text, badge, or button covers another, in the menu and in "Sobre". Every control is at least 44 px high. | Browser, by the boxes of the elements |
| B6 | The credits are complete at step 112. The first rescue starts after that, and the captive is free only after the machine is destroyed. The fourth rescue repeats the first captive. | Kof, by the pictures in the scene |
| B7 | The phone shows at least 60 pictures per second during the entrance and a rescue. `rulesVersion` does not change. | Meter on the phone; `node scripts/rules-version.ts` on `main` and on the branch |

Before each commit: `npm run design:scope`, `npm run design:review -- -`, and `npm run check`. At the end: `npm run check:task`. Every command must exit with 0.
