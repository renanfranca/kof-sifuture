import { sampled } from './fields.ts';
import { hash, noise, ramp, wrapped } from './noise.ts';
import type { Pixels } from './pixels.ts';
import { GOLD } from './palettes.ts';
import { toneAt, type Tones } from './tones.ts';

type Fireball = { width: number; height: number; headX: number; radius: number; length: number; tones: Tones; frame: number };

function torn({ width, height, headX, radius, length, tones, frame }: Fireball): Pixels {
  const wide = radius * 1.32;
  return sampled(width, height, (x, y) => {
    const behind = headX - x;
    const v = Math.abs(y - height / 2);
    const a = v / wide;
    if (a >= 1) return undefined;
    const row = Math.floor(y);
    const front = v < radius ? Math.sqrt(1 - (v / radius) ** 2) * radius * 0.8 : -radius * 0.35 - (v - radius) * 1.6;
    if (-behind > front) return undefined;
    const reach = length * (1 - a) ** 0.85 * (0.45 + 0.75 * hash(row, frame, 7)) + radius * 0.7;
    if (behind > reach) return undefined;
    const progress = Math.max(0, behind) / length;
    const tooth = wrapped(behind + v * 1.5 - frame * 4, 12) < 4 && behind > radius * 0.2;
    return toneAt(tones, 1.08 - a * 0.62 - progress * 0.85 - (tooth ? 0.24 : 0));
  });
}

export const fireball = (frame: number): Pixels => torn({ width: 78, height: 28, headX: 67, radius: 10, length: 62, tones: GOLD, frame });

const WHITE_HOT: Tones = ['#6a0414', '#c41c0c', '#ff6410', '#ffa424', '#ffe468', '#fffbe0', '#ffffff'];

function onBolt(x: number, fromCentre: number, frame: number): boolean {
  return [0, 1, 2].some((bolt) => {
    const along = x - 26 - bolt * 16;
    if (along <= 0 || along >= 20) return false;
    const height = 8.5 + Math.sin(along * 0.9 + frame * 2 + bolt) * 3 + (hash(Math.floor(along / 3), frame, bolt) - 0.5) * 7;
    return Math.abs(fromCentre - (bolt % 2 ? height : -height)) < 0.8 && hash(bolt, frame, 9) > 0.25;
  });
}

export function cracklingFireball(frame: number): Pixels {
  const ball = torn({ width: 90, height: 40, headX: 78, radius: 10, length: 64, tones: WHITE_HOT, frame });
  return sampled(90, 40, (x, y) => (onBolt(x, y - 20, frame) ? '#ffffff' : ball.at(Math.floor(x), Math.floor(y))));
}

export function fireballBirth(f: number): Pixels {
  const long = [9, 18, 27, 33, 36, 38][f]!, thick = [0.8, 1.2, 1.8, 2.6, 3.6, 4.6][f]!, ball = [0, 0, 2.8, 5.4, 8, 10.4][f]!;
  return sampled(56, 28, (x, y) => {
    const dy = Math.abs(y - 14);
    const d = Math.hypot(x - long, dy * (1 + 0.1 * Math.sin(x + f)));
    if (ball && d < ball) return toneAt(GOLD, 1.2 - (d / ball) * 0.62);
    const spike = ball && x < long && x > long - ball * 2.2 && dy < ball * 1.15 * (1 - (long - x) / (ball * 2.2)) * (0.6 + 0.6 * hash(Math.floor(y), f, 3));
    if (spike) return toneAt(GOLD, 0.62 - (long - x) / 60);
    if (x > long) return undefined;
    const half = thick * (0.9 + 0.16 * Math.sin(x * 0.9 + f * 2.2)) * ramp(-2, 6, x + 2) * (x > long - 3 && !ball ? (long - x + 1) / 4 : 1);
    if (dy < half) return toneAt(GOLD, 1.02 - (dy / Math.max(half, 0.1)) * 0.55);
    return f > 1 && dy < half + 1 ? GOLD[2] : undefined;
  });
}

export function fireArc(f: number): Pixels {
  const t = f / 6;
  return sampled(54, 76, (x, y) => {
    const dy = y - 38, up = Math.abs(dy);
    const tall = 9 + 27 * t ** 0.55;
    if (f < 2 && Math.hypot((x - 32) / (0.62 - f * 0.1), dy) < 12 - f * 2) return toneAt(GOLD, 1.25 - Math.hypot((x - 32) / 0.6, dy) / 18);
    if (up > tall) return undefined;
    const k = up / tall;
    const crest = 36 + t * 7 - k * k * (9 + t * 13);
    const thick = (6.4 - t * 4.2) * Math.sqrt(1 - k * k) + 0.4;
    const lick = 1 + 1.5 * hash(Math.floor(y), f, 9);
    const behind = crest - x;
    if (behind < -thick * 0.6 || behind > thick * lick) return undefined;
    if (t > 0.4 && noise(x * 0.35, y * 0.3 + f, f) < (t - 0.35) * 0.95) return undefined;
    return toneAt(GOLD, 1.18 - t * 0.5 - Math.max(0, behind) / (thick * lick) * 0.72);
  });
}

export function pierce(f: number): Pixels {
  const t = f / 6;
  return sampled(96, 44, (x, y) => {
    const dy = y - 22, v = Math.abs(dy);
    const nose = 40 + 54 * t ** 0.5, tail = -10 + 84 * t ** 1.3;
    const along = (x - tail) / (nose - tail);
    if (along > 0 && along < 1) {
      const half = 4.6 * (1 - t * 0.75) * Math.min(1, (1 - along) * 5) * (0.3 + along * 0.7);
      if (v < half) return toneAt(GOLD, 1.05 - (v / half) * 0.6 - t * 0.2);
    }
    const from = x - 34;
    for (let i = 0; i < 16; i++) {
      const g = (i / 15 - 0.5) * 1.5, r = (12 + hash(i, 5) * 22) * (0.4 + t * 1.5), size = 2.1 - t * 1.5;
      const [cx, cy] = [Math.cos(g) * r, Math.sin(g) * r];
      const [ax, ay] = [from - cx, dy - cy];
      const lengthwise = ax * Math.cos(g) + ay * Math.sin(g), across = Math.abs(-ax * Math.sin(g) + ay * Math.cos(g));
      if (lengthwise < 1 && lengthwise > -7 * (1 - t) - 1 && across < size * 0.6) return toneAt(GOLD, 1.1 - t * 0.75 + lengthwise * 0.05);
    }
    if (f < 3 && Math.abs(Math.hypot(from / 0.4, dy) - (7 + f * 5)) < 1.6 - f * 0.4) return GOLD[5 - f];
    return undefined;
  });
}
