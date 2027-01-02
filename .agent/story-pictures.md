# Pictures per second of the story

Measured on the maintainer's Android phone (352 CSS pixels wide, density 3) on 2027-01-01 and 2027-01-02, with a local meter that wraps the page's `setInterval`. A picture has 15 ms to be computed and drawn, and the goal is 60 per second.

## The game

Scenes 1 to 11, one reading: 66.7, 66.7, 66.7, 66.6, 57.4, 66.7, 66.7, 66.7, 66.7, 66.7, 66.7.

Scene 5, the galaxy, gave 58.9, 61, 62.3, 57.4, and 56.3 in five readings, with a 95th percentile of at most 7.9 ms of work. Its longest pause was 53 ms in the first reading and at most 26 ms in the others. The maintainer accepted it as it is on 2027-01-02, instead of using fewer points.

## Why the credits are pieces of letters

One `Sprite` per point with the real `SpriteBoard`, before the story was written:

| Scene | Pictures per second | 95th percentile of the work |
|---|---|---|
| Galaxy, 1,300 points | 66.1 to 66.8 | 6.3 ms |
| Credits, 2,702 points | 33.6 | 12.2 ms |
| Credits, 1,590 pieces | 59.8 | 7.1 ms |
| Credits, 999 pieces, with fighter, machines, and explosions | 66.6 | 5.7 ms |

Jersey 10 is drawn on a grid of 3/56 em. At 28 px one cell is 1.5 CSS pixels and at 56 px it is 3, and both fall exactly on canvas pixels. Any other size makes the pieces and the real letters differ.

## Before asking for the phone

Chrome with the processor slowed four times predicts the same order: 58.3 for the galaxy and at least 66.5 for every other scene.
