import { sampled } from './fields.ts';
import { hash, noise, wrapped } from './noise.ts';
import { ELECTRIC } from './palettes.ts';
import type { Pixels } from './pixels.ts';
import { toneAt } from './tones.ts';

export const resized = (source: Pixels, scale: number): Pixels =>
  sampled(Math.round(source.width * scale), Math.round(source.height * scale), (x, y) => source.at(Math.floor(x / scale), Math.floor(y / scale)));

export function electricBlast(f: number): Pixels {
  const t = f / 10;
  return sampled(64, 60, (x, y) => {
    const [dx, dy] = [x - 32, y - 30];
    const d = Math.hypot(dx, dy), angle = Math.atan2(dy, dx);
    const star = 8 + 20 * t ** 0.5;
    const ray = Math.abs(wrapped(angle * 7 / 6.2832 + 0.3 * Math.sin(d * 0.6 + f), 1) - 0.5) * 2;
    if (t < 0.35 && d < star * 0.62) return toneAt(ELECTRIC, 1.12 - (d / star) * 1.1);
    if (t < 0.75 && d < star * 1.05 && ray < 0.24 * (1 - t) && d > 4) return toneAt(ELECTRIC, 1.15 - t * 0.7);
    const ring = Math.abs(d - star);
    if (ring < 2.6 * (1 - t) + 0.3 && noise(Math.cos(angle) * 3 + 5, Math.sin(angle) * 3 + 5, f) > t * 0.75) return toneAt(ELECTRIC, 1 - t * 0.7 - ring * 0.12);
    for (let i = 0; i < 9; i++) {
      const g = i * 0.698 + 0.3, r = 5 + 21 * t ** 0.7 * (0.6 + hash(i, 1) * 0.5), size = (2.2 + hash(i, 2) * 2) * (1 - t);
      const b = Math.hypot(dx - Math.cos(g) * r, dy - Math.sin(g) * r);
      if (b < size) return b > size - 1 ? ELECTRIC[4] : ELECTRIC[1];
    }
    return undefined;
  });
}
