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
