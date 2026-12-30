import { Pixels } from './pixels.ts';
import { ball, plate, sculpted, type Material, type Point, type Solid } from './solids.ts';

const EMOTICON = { side: 26, frames: 8 } as const;

const wave = (frame: number, shift = 0): number => Math.sin(((frame + shift) * Math.PI * 2) / EMOTICON.frames);
const shifted = (points: Point[], across: number, down: number): Point[] => points.map(([x, y]) => [x + across, y + down]);

function arch(left: number, right: number, y: number, rise: number, material: Material = 'black'): Solid[] {
  return Array.from({ length: 14 }, (_step, index) => {
    const along = index / 13;
    return ball(left + (right - left) * along, y + Math.sin(along * Math.PI) * rise, 0.9, 0.9, material, { depth: 14, glow: 0.1 });
  });
}

function eye(x: number, y: number, radius: number, pupilX: number, pupilY: number, pupil = 1.2): Solid[] {
  return [
    ball(x, y, radius, radius * 1.15, 'metal', { depth: 12, glow: 1.2 }),
    ball(x + pupilX, y + pupilY, pupil, pupil * 1.15, 'black', { depth: 14.5, glow: 0.1 }),
  ];
}

const face = (y: number): Solid => ball(13, y, 11, 11, 'yellow', { radiusZ: 8 });

function poop(frame: number): Pixels {
  const sway = wave(frame) * 0.9;
  const blinking = frame === EMOTICON.frames - 1;
  const eyes = blinking ? [...arch(7.4, 11.4, 14, 0.6), ...arch(14.6, 18.6, 14, 0.6)] : [...eye(9.4, 14, 2.4, 0.4, 0.4), ...eye(16.6, 14, 2.4, 0.4, 0.4)];
  return sculpted(EMOTICON.side, EMOTICON.side, [
    ball(13, 21, 11.4, 4.2, 'brown', { radiusZ: 6 }),
    ball(13 + sway * 0.3, 15.6, 8.8, 4, 'brown', { depth: 1, radiusZ: 6 }),
    ball(13.2 + sway * 0.7, 10.2, 5.8, 3.4, 'brown', { depth: 2, radiusZ: 5 }),
    ball(13.6 + sway * 1.2, 6, 3, 2.6, 'brown', { depth: 3 }),
    ball(14.8 + sway * 2, 3.2, 1.3, 1.6, 'brown', { depth: 3, angle: 30 }),
    ...eyes,
    ...arch(8.8, 17.2, 19.4, 2.2),
  ]);
}

function nervous(frame: number): Pixels {
  const drop = (frame / EMOTICON.frames) * 9;
  const teeth = plate('metal', [[8.2, 16.2], [17.8, 16.2], [17.4, 18], [8.6, 18]], { depth: 16, light: 0.95 });
  return sculpted(EMOTICON.side, EMOTICON.side, [
    face(14),
    ...arch(6.6, 10.4, 11.4, -1.8), ...arch(15.6, 19.4, 11.4, -1.8),
    plate('black', [[7.4, 15.6], [18.6, 15.6], [16.8, 20.6], [9.2, 20.6]], { depth: 13, light: 0.1 }),
    teeth,
    ball(22, 5.6 + drop, 1.9, 2.5, 'water', { depth: 16, radiusZ: 2 }),
    plate('water', shifted([[22, 1.4], [23.6, 5.2], [20.4, 5.2]], 0, drop), { depth: 15, light: 0.7 }),
  ]);
}

function cool(frame: number): Pixels {
  const nod = Math.max(0, wave(frame)) * 1.2;
  const gleam = frame * 2.4;
  const lens = (left: number): Point[] => shifted([[0, 0], [8.6, 0], [7.6, 5.2], [1.6, 5.2]], left, 8.6 + nod);
  const glare = (left: number): Point[] => shifted([[1.2, 0.4], [2.8, 0.4], [1.8, 4.6], [0.2, 4.6]], left, 8.8 + nod);
  const glares = [3.4, 13.8].filter(() => gleam < 6).map((left) => left + gleam).map((left) => plate('water', glare(left), { depth: 18, light: 0.75 }));
  return sculpted(EMOTICON.side, EMOTICON.side, [
    face(14 + nod * 0.6),
    plate('black', shifted([[2, 0], [24, 0], [24, 1.8], [2, 1.8]], 0, 8 + nod), { depth: 14, light: 0.12 }),
    plate('black', lens(3.6), { depth: 15, light: 0.12 }), plate('black', lens(13.8), { depth: 15, light: 0.12 }),
    ...glares,
    ...arch(8, 18, 17.6 + nod, 3),
  ]);
}

function amazed(frame: number): Pixels {
  const gasp = Math.abs(wave(frame / 2));
  const lift = gasp * 1.4;
  return sculpted(EMOTICON.side, EMOTICON.side, [
    face(14.4),
    ...eye(8.4, 11.4, 3.3, 0, 0, 1.1 + gasp * 0.5), ...eye(17.6, 11.4, 3.3, 0, 0, 1.1 + gasp * 0.5),
    ball(13, 19.6, 2.8 + gasp * 0.6, 2.6 + gasp * 1.4, 'black', { depth: 12, glow: 0.1 }),
    ball(13, 21.4 + gasp * 0.6, 1.8, 1.1, 'red', { depth: 17, glow: 0.6 }),
    ...arch(6, 10.6, 6.8 - lift, -1), ...arch(15.4, 20, 6.8 - lift, -1),
  ]);
}

export const emoticonStrips = (): Pixels[] => [poop, nervous, cool, amazed].map((emoticon) => {
  const strip = new Pixels(EMOTICON.side * EMOTICON.frames, EMOTICON.side);
  for (let frame = 0; frame < EMOTICON.frames; frame++) strip.paste(emoticon(frame), frame * EMOTICON.side, 0);
  return strip;
});
