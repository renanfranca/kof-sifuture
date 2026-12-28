import { sampled } from './fields.ts';
import type { Pixels } from './pixels.ts';
import { ball, plate, sculpted } from './solids.ts';

export function evolutionCrystal(turn: number): Pixels {
  const angle = turn * Math.PI * 2;
  const facing = Math.cos(angle);
  const stripes = (x: number) => {
    const across = (x - 9.5) / 5.4;
    if (Math.abs(across - Math.sin(angle) * 0.9) < 0.14 && facing > -0.2) return 0.5;
    return Math.abs(across + Math.sin(angle + 0.8) * 0.9) < 0.1 ? 0.25 : -0.08;
  };
  return sculpted(19, 19, [
    ball(9.5, 9.5, 5.4, 6.4, 'pink', { radiusZ: 5, pattern: stripes }),
    ball(9.5, 3.4, 4.2, 2.4, 'metal', { depth: 3 }),
    ball(9.5, 1.8, 2.2, 1.2, 'metal', { depth: 4 }),
    ball(9.5, 15.6, 4.2, 2.4, 'metal', { depth: 3 }),
    ball(9.5, 17.2, 2.2, 1.2, 'metal', { depth: 4 }),
    plate('yellow', [[9.5, 6.4], [12.6, 10], [10.6, 10], [10.6, 12.6], [8.4, 12.6], [8.4, 10], [6.4, 10]], { depth: 12, light: 0.62 + 0.3 * Math.max(0, facing) }),
  ]);
}

export function wingedHeart(turn: number): Pixels {
  const angle = turn * Math.PI * 2;
  const pulse = 1 + 0.09 * Math.max(0, Math.sin(angle * 2));
  return sculpted(23, 24, [
    plate('metal', [[6, 9], [0.6, 4.4], [1.4, 10], [0.8, 12.6], [6, 14]], { depth: -2, light: 0.75, slope: -0.3 }),
    plate('metal', [[17, 9], [22.4, 4.4], [21.6, 10], [22.2, 12.6], [17, 14]], { depth: -2, light: 0.6, slope: -0.3 }),
    ball(8.2, 9, 4.7 * pulse, 4.7 * pulse, 'pink', { radiusZ: 4 }),
    ball(14.8, 9, 4.7 * pulse, 4.7 * pulse, 'pink', { radiusZ: 4 }),
    plate('pink', [[3.9, 11], [19.1, 11], [11.5, 21 * (1 + (pulse - 1) * 0.5)]], { depth: 1.5, light: 0.62, slope: -0.35 }),
    ball(11.5, 11, 5, 4, 'pink', { depth: 0.4, radiusZ: 4 }),
    ball(7.4, 7.4, 1.3, 1, 'pink', { depth: 9, glow: 1.4, angle: -30 }),
    ball(11.5, 12.4, 2, 2, 'metal', { depth: 4, radiusZ: 1.6 }),
    ball(11.5, 12.4, 1, 1, 'green', { depth: 7, glow: 0.7 + 0.3 * Math.sin(angle) }),
  ]);
}

const SPARKLES = [[7, 9, 6], [18, 6, 5], [21, 13, 3]] as const;

export function collectedSparkle(frame: number): Pixels {
  return sampled(27, 17, (x, y) => {
    const hit = SPARKLES.map(([centreX, centreY, size]) => {
      const [acrossX, acrossY, reach] = [Math.abs(x - centreX), Math.abs(y - centreY), size * (1 - frame * 0.25)];
      if (Math.sqrt(acrossX) + Math.sqrt(acrossY) >= Math.sqrt(reach)) return undefined;
      if (acrossX + acrossY < reach * 0.35) return '#ffffff';
      return frame > 0 ? '#ffb0e4' : '#ffe08a';
    });
    return hit.findLast((color) => color !== undefined);
  });
}

export function missile(): Pixels {
  return sculpted(27, 13, [
    plate('red', [[3, 0.8], [8, 1], [11, 5], [5, 5]], { depth: -1, light: 0.6 }),
    plate('red', [[3, 12.2], [8, 12], [11, 8], [5, 8]], { depth: -1, light: 0.35 }),
    ball(13, 6.5, 10, 2.9, 'metal', { radiusZ: 3 }),
    ball(21.4, 6.5, 4.6, 2.4, 'red', { depth: 1, radiusZ: 2.6 }),
    plate('yellow', [[8, 3], [10, 3], [10, 10], [8, 10]], { depth: 4, light: 0.6, slope: -0.3 }),
    plate('metal', [[4, 5.2], [10, 5.2], [8, 7.6], [4, 7.6]], { depth: 5, light: 0.4 }),
  ]);
}
