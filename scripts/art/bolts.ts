import { sampled } from './fields.ts';
import { hash, wrapped } from './noise.ts';
import { AMBER, CYAN, LEVEL_TONES, NEEDLE, PLASMA } from './palettes.ts';
import { Pixels } from './pixels.ts';
import { toneAt } from './tones.ts';

function needle(f: number): Pixels {
  return sampled(34, 16, (x, y) => {
    const v = Math.abs(y - 8), behind = 30 - x;
    if (behind < -1.5 || behind > 26 || v > (behind < 4 ? 1.5 : 1)) return undefined;
    return toneAt(NEEDLE, 1.1 - behind / 26 - (wrapped(behind - f * 3, 9) < 2 ? 0.2 : 0));
  });
}

function dart(f: number): Pixels {
  return sampled(34, 16, (x, y) => {
    const dy = y - 8, v = Math.abs(dy), behind = 32 - x;
    if (behind < 0 || behind > 31) return undefined;
    const half = behind < 9 ? 0.5 + behind * 0.42 : 4.3 * (1 - (behind - 9) / 22) ** 0.75;
    if (v > half) return undefined;
    const glint = wrapped(behind - f * 4, 16) < 3 ? 0.14 : 0;
    return toneAt(CYAN, 1.2 - (v / half) * 0.42 - (behind / 31) * 0.72 + glint);
  });
}

function helix(f: number): Pixels {
  return sampled(36, 18, (x, y) => {
    const dy = y - 9, v = Math.abs(dy), behind = 32 - x;
    if (behind > -2 && behind < 10 && Math.hypot((behind - 4) / 6, v / 4) < 1) return toneAt(AMBER, 1.2 - Math.hypot((behind - 3) / 6, v / 4) * 0.55);
    if (behind > 4 && behind < 30 && v < 1) return toneAt(AMBER, 1.15 - behind / 34);
    if (behind > 6 && behind < 31) {
      const wide = 5 * (1 - behind / 44), turn = behind * 0.62 - f * 1.57;
      for (const side of [0, Math.PI]) {
        if (Math.abs(dy - Math.sin(turn + side) * wide) < 1.1) return toneAt(AMBER, (Math.cos(turn + side) > 0 ? 0.85 : 0.4) - behind * 0.008);
      }
    }
    return undefined;
  });
}

function crescent(f: number): Pixels {
  return sampled(42, 24, (x, y) => {
    const dy = y - 12, v = Math.abs(dy), tip = 35 - (v / 10) ** 1.7 * 17;
    const thick = 6.2 * (1 - (v / 10.5) ** 1.5) + 1.2;
    const into = tip - x;
    if (v < 10 && into >= 0 && into < thick) return toneAt(PLASMA, 1.22 - (into / thick) * 0.72 - (v / 10) * 0.28);
    const row = Math.floor(y), gap = tip - thick - x;
    if (v < 7.5 && gap > 1 && gap < 16) {
      const at = wrapped(hash(row, 5) * 9 + f * 3, 12);
      if (gap > at && gap < at + 2.4 && hash(row, 8) > 0.4) return PLASMA[gap < 5 ? 4 : gap < 9 ? 3 : 2];
    }
    return undefined;
  });
}

export const LASERS = [needle, dart, helix, crescent] as const;

const HIT_SIZE = 44;

export function laserHit(level: number, frame: number): Pixels {
  const tones = LEVEL_TONES[level]!;
  const centre = HIT_SIZE / 2;
  const steps = frame * 2;
  const reach = 3 + level + steps * 1.3;
  const hit = new Pixels(HIT_SIZE, HIT_SIZE);
  if (steps < 4) {
    hit.fill(centre - 4 - level, centre, 8 + level * 2, 1, tones[4]!);
    hit.fill(centre, centre - 4 - level, 1, 8 + level * 2, tones[4]!);
    hit.fill(centre - 2, centre - 2, 4, 4, '#ffffff');
  }
  const sparks = 6 + level * 2;
  for (let spark = 0; spark < sparks; spark++) {
    const angle = (spark * Math.PI * 2) / sparks + 0.3;
    const size = steps < 5 ? 2 : 1;
    hit.fill(Math.round(centre + Math.cos(angle) * reach), Math.round(centre + Math.sin(angle) * reach), size, size, tones[4 - (spark % 3)]!);
  }
  return hit;
}
