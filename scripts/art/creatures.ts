import type { Pixels } from './pixels.ts';
import { ball, plate, sculpted, type Material, type Point, type Solid } from './solids.ts';

const FRAMES = 4;
const wave = (frame: number, shift = 0): number => Math.sin((frame * Math.PI * 2) / FRAMES + shift);

export function armouredFish(frame: number): Pixels {
  const tail = wave(frame) * 1.6;
  const jaw = frame % 2;
  const upperTeeth = [3, 5.4, 7.8, 10.2].map((x, index) => plate('bone', [[x - 0.9, 14.8 + index * 0.1], [x + 0.9, 14.8 + index * 0.1], [x, 17.6]], { depth: 12, light: 0.95 }));
  const lowerTeeth = [3.8, 6.2, 8.6].map((x) => plate('bone', [[x - 0.9, 19.8 + jaw], [x + 0.9, 19.8 + jaw], [x, 17.2 + jaw]], { depth: 12, light: 0.75 }));
  return sculpted(32, 28, [
    plate('fishFlesh', [[21, 13], [30.5, 5.5 + tail], [28, 13 + tail], [30.5, 21 + tail], [21, 16]], { depth: -6, light: 0.42, slope: -0.2 }),
    plate('metal', [[23, 12.6], [29.5, 6.6 + tail], [27.6, 12.6 + tail]], { depth: -5, light: 0.55 }),
    plate('fishFlesh', [[10, 9], [13.5, 0.8], [16, 5], [19.5, 2], [20, 6], [24, 5.6], [21, 11]], { depth: -4, light: 0.6, slope: -0.35 }),
    plate('metal', [[13, 8], [13.7, 1.2], [14.8, 8]], { depth: -3, light: 0.75 }),
    plate('metal', [[17.4, 8], [19.4, 2.4], [19.4, 8]], { depth: -3, light: 0.65 }),
    plate('fishFlesh', [[13, 20], [17, 26.6], [19, 20]], { depth: -3, light: 0.35 }),
    ball(20, 14.4, 6, 4.6, 'fishFlesh', { radiusZ: 4 }),
    ball(13, 14, 9, 7.6, 'fishFlesh', { radiusZ: 7 }),
    ball(15.4, 11.6, 5.4, 4.6, 'metal', { depth: 3.4, radiusZ: 4, angle: -20 }),
    ball(20, 13.4, 3.4, 3.2, 'metal', { depth: 2.6, radiusZ: 2.6 }),
    ball(23.4, 14.4, 2, 2, 'metal', { depth: 1.6 }),
    ball(15.6, 16, 1.3, 1, 'red', { depth: 8, glow: 0.72 + 0.2 * jaw }),
    ball(19.4, 16.4, 1, 0.8, 'red', { depth: 6, glow: 0.72 }),
    ball(8.6, 11, 3, 2.9, 'black', { depth: 6 }),
    ball(8, 11, 2, 2.1, 'yellow', { depth: 8, glow: 1 }),
    ball(7.3, 11.4, 0.7, 1.3, 'black', { depth: 11, glow: 0.1 }),
    plate('metal', [[4, 10.6], [5, 8.2], [11.6, 7.4], [12, 9.2], [8, 10.4]], { depth: 14, light: 0.6, slope: -0.2 }),
    ball(8, 20 + jaw, 6.4, 2.7, 'metal', { depth: 3, angle: -14, radiusZ: 4 }),
    ball(6.6, 17, 5, 1.9 + jaw * 0.4, 'black', { depth: 6, glow: 0.1 }),
    ...upperTeeth,
    ...lowerTeeth,
    plate('metal', [[9, 6.6], [5.4, 2.6], [2.6, 3.4], [2.8, 4.2], [5.2, 3.6], [8, 7.4]], { depth: 9, light: 0.6 }),
    ball(2.4, 4.6, 1.7, 1.7, 'green', { depth: 10, glow: 0.8 + 0.2 * jaw }),
  ], { grain: 0.18 });
}

export const BEAST_STAGES = 3;
const BEAST_FLESH: readonly Material[] = ['greenFlesh', 'orangeFlesh', 'redFlesh'];
const FURY = 2;

function beastTail(flesh: Material, sway: number): Solid[] {
  return [0, 1, 2, 3, 4, 5].flatMap((segment) => {
    const y = 26 + segment * 4.4;
    const x = 26 - Math.sin(segment * 0.55) * 1.5 + (segment === 5 ? sway : 0);
    const size = 1 - segment * 0.075;
    const rib = ball(x - 2.6, y + 1.8, 6.2 * size, 1.35, 'bone', { depth: 2, angle: -14 + segment * 3, radiusZ: 2 });
    return [
      ball(x + 4, y + 1, 5 * size, 2.9 * size, flesh, { depth: -3, angle: 12 }),
      ball(x + 8.6, y, 2.6 * size, 1.8 * size, 'metal', { depth: -1, angle: 20 }),
      ...(segment < 5 ? [rib] : []),
    ];
  });
}

function beastBody(flesh: Material, sway: number): Solid[] {
  return [
    ball(22, 34, 3.6, 4.4, 'red', { depth: -1.5, glow: 0.62 + 0.12 * sway }),
    ball(21.6, 34, 1.8, 2.4, 'yellow', { depth: 3, glow: 0.8 + 0.15 * sway }),
    plate('metal', [[33, 24], [40.6, 13 + sway * 0.5], [36, 27]], { depth: 2, light: 0.7, slope: -0.3 }),
    plate('metal', [[32, 31], [40.8, 25 + sway * 0.5], [35, 35]], { depth: 1, light: 0.6, slope: -0.3 }),
    ball(31, 24, 7, 6.6, flesh, { depth: -1 }),
    ball(31.6, 22.6, 5.4, 4.8, 'metal', { depth: 3, angle: 20, radiusZ: 4 }),
    ball(30, 22, 1.2, 1.2, 'yellow', { depth: 9, glow: 0.7 }),
  ];
}

function beastHead(flesh: Material, eye: Material): Solid[] {
  return [
    plate('bone', [[26, 6], [40.5, 2.4], [30, 11]], { depth: 3, light: 0.85, slope: -0.5 }),
    plate('bone', [[28, 11], [41, 9.5], [30, 15]], { depth: 2, light: 0.7, slope: -0.4 }),
    ball(22, 13, 13, 10.4, flesh, { radiusZ: 9 }),
    ball(24, 9.6, 9.6, 6.6, 'metal', { depth: 3.4, angle: -10, radiusZ: 7 }),
    ball(15, 7.6, 6, 3.2, 'metal', { depth: 6, angle: -28, radiusZ: 4 }),
    ball(28.5, 15.4, 4.4, 4.6, 'metal', { depth: 5, radiusZ: 4 }),
    ball(28.5, 15.4, 2, 2.1, 'black', { depth: 8.4 }),
    ball(28.5, 15.4, 1, 1.1, eye, { depth: 11, glow: 0.8 }),
    ball(10.4, 17.6, 9.4, 4.6, flesh, { depth: 3, angle: 16, radiusZ: 6 }),
    ball(8, 16, 6, 2.2, 'metal', { depth: 7, angle: 18, radiusZ: 3 }),
    ball(4.4, 17.6, 0.9, 0.7, 'black', { depth: 12, glow: 0.1 }),
    ball(15.6, 13.6, 4.4, 3.4, 'black', { depth: 8 }),
    ball(15, 13.6, 3, 2.4, eye, { depth: 10, glow: 1 }),
    ball(13.6, 14, 0.8, 1.8, 'black', { depth: 14, glow: 0.1 }),
    plate('metal', [[8.4, 13.6], [10, 10.4], [20.6, 8.4], [21, 11.4], [14, 13.2]], { depth: 20, light: 0.62, slope: -0.25 }),
  ];
}

function beastJaw(open: number): Solid[] {
  const upper = (index: number): Point[] => {
    const x = 3.4 + index * 2.7;
    return [[x - 1.1, 19.4 + index * 0.42], [x + 1.1, 19.6 + index * 0.42], [x - 0.1, 22.9 + index * 0.3]];
  };
  const lower = (index: number): Point[] => {
    const x = 3.4 + index * 2.7;
    return [[x + 0.4, 24.6 + open - index * 0.3], [x + 2.4, 24.4 + open - index * 0.3], [x + 1.3, 21.8 + open - index * 0.2]];
  };
  return [
    ball(14, 24 + open, 9.6, 3.2, 'metal', { depth: 2, angle: -10, radiusZ: 5 }),
    ball(12.6, 21.4 + open * 0.4, 9, 2.2 + open * 0.5, 'black', { depth: 4, glow: 0.12 }),
    ball(16, 21.8 + open * 0.4, 3.4, 1.3, 'red', { depth: 7, glow: 0.6 }),
    ...[0, 1, 2, 3, 4, 5].map((index) => plate('bone', upper(index), { depth: 16, light: 0.95 })),
    ...[0, 1, 2, 3, 4].map((index) => plate('bone', lower(index), { depth: 16, light: 0.72 })),
    ...[21, 24].map((x) => plate('metal', [[x, 21], [x + 1.6, 21], [x + 3, 30], [x + 1.6, 30]], { depth: 6, light: 0.75 - (x - 21) * 0.08 })),
  ];
}

export function seaBeast(stage: number, frame: number): Pixels {
  const flesh = BEAST_FLESH[stage]!;
  const sway = wave(frame);
  const open = (1 + wave(frame, 0.8)) * (stage > 0 ? 1.3 : 0.9);
  const solids = [
    ...beastTail(flesh, sway),
    ...beastBody(flesh, sway),
    ...beastHead(flesh, stage === FURY ? 'yellow' : 'green'),
    ...beastJaw(open),
  ];
  return sculpted(44, 54, solids, { grain: 0.24, seed: stage * 9 });
}
