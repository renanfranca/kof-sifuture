import { sampled } from './fields.ts';
import { noise } from './noise.ts';
import type { Pixels } from './pixels.ts';
import { toneAt, type Tones } from './tones.ts';

export function energyRing(f: number, tones: Tones, lost = false): Pixels {
  const t = f / 8;
  return sampled(84, 60, (x, y) => {
    const dx = x - 42, dy = y - 30, r = 8 + 32 * (1 - (1 - t) ** 2);
    const d = Math.hypot(dx, dy / 0.62), angle = Math.atan2(dy, dx), off = Math.abs(d - r);
    const broken = lost ? noise(Math.cos(angle) * 5 + 9, Math.sin(angle) * 5 + 9, 4) < 0.35 + t * 0.4 : noise(Math.cos(angle) * 4 + 9, Math.sin(angle) * 4 + 9, f * 0.4) < t * 0.7 - 0.2;
    if (off < 2.6 * (1 - t) + 0.5 && !broken) return toneAt(tones, (lost ? 0.7 : 1.15) - t * 0.6 - off * 0.14);
    if (!lost && Math.abs(d - r * 0.62) < 0.8 && !broken && (Math.floor(x) + Math.floor(y)) % 2 === 0) return tones[3];
    return undefined;
  });
}
