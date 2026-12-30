import { sampled } from './fields.ts';
import { hash, noise, wrapped } from './noise.ts';
import { GREEN, PURPLE } from './palettes.ts';
import type { Pixels } from './pixels.ts';
import { toneAt } from './tones.ts';

type EnemyShot = { width: number; height: number; headX: number; radius: number; length: number; frame: number };

function urchin({ width, height, headX, radius, length, frame }: EnemyShot): Pixels {
  const spikes = 9;
  return sampled(width, height, (x, y) => {
    const dx = x - headX, dy = y - height / 2;
    const d = Math.hypot(dx, dy);
    const turn = wrapped(Math.atan2(dy, dx) * spikes / 6.2832 + frame * 0.33, 1);
    const spike = radius * (0.74 + 0.62 * (1 - Math.abs(turn - 0.5) * 2) ** 1.8);
    const inner = radius * 0.56;
    if (d < inner) {
      const eye = Math.hypot(dx * 0.55, dy) < radius * 0.2 + (frame % 2) * 0.5;
      if (eye) return PURPLE[6];
      return noise(x * 0.5 + frame, y * 0.5, frame) > 0.58 ? PURPLE[3] : '#12011f';
    }
    if (d < radius * 0.74) return toneAt(PURPLE, 1 - (d - inner) / radius * 1.6);
    if (d < spike) return toneAt(PURPLE, 0.72 - (d / radius - 0.74) * 0.5);
    const wake = dx / length;
    if (wake <= 0 || Math.abs(dy) > radius * 1.1 * (1 - wake)) return undefined;
    return noise(x * 0.24 - frame * 1.3 + 30, y * 0.55, frame * 0.4) > 0.34 + wake * 0.32 ? toneAt(PURPLE, 0.55 - wake * 0.5) : undefined;
  });
}

export const basicUrchin = (frame: number): Pixels => urchin({ width: 40, height: 20, headX: 10, radius: 7, length: 26, frame });

const EVOLVED_RADIUS = [7.8, 10.3, 12.7] as const;

export const evolvedUrchin = (stage: number, frame: number): Pixels => urchin({ width: 56, height: 36, headX: 18, radius: EVOLVED_RADIUS[stage]!, length: 30 + stage * 4, frame });

function lance({ width, height, headX, radius, length, frame }: EnemyShot): Pixels {
  return sampled(width, height, (x, y) => {
    const behind = x - headX;
    const dy = y - height / 2;
    const v = Math.abs(dy);
    for (const start of [0.18, 0.46, 0.74]) {
      const at = wrapped(start + frame * 0.09, 0.84) * length;
      const size = radius * 1.35 * (1 - at / length * 0.65);
      const ring = Math.hypot((behind - at) / 0.34, dy);
      if (Math.abs(ring - size) < 1 && behind > at - size * 0.1) return GREEN[4];
    }
    const point = radius * 1.5;
    const body = behind < 0 ? radius * 0.85 * (1 + behind / point) : radius * 0.85 * (1 - (behind / length) ** 0.8) * (0.85 + 0.3 * Math.sin(behind * 0.55 + frame * 1.6));
    if (behind < -point || behind > length || v > body) return undefined;
    const twist = Math.sin(behind * 0.45 + dy * 0.7 + frame * 1.57) > 0.55 ? 0.25 : 0;
    return toneAt(GREEN, 1.12 - (v / body) * 0.6 - Math.max(0, behind / length) * 0.45 - twist);
  });
}

export const greenLance = (frame: number): Pixels => lance({ width: 62, height: 34, headX: 19, radius: 11.5, length: 42, frame });

export const LANCE_WIDTHS = [3, 8, 13, 15, 25, 35, 45, 55] as const;

export const emergingLance = (stage: number): Pixels => greenLance(stage % 4).kept((x) => x < LANCE_WIDTHS[stage]!);

const VOID = '#020410';
function otherSky(x: number, y: number, f: number): string {
  const cell = hash(Math.floor(x * 1), Math.floor(y * 1), 31);
  if (cell > 0.93) return ['#ff7ae0', '#ffd0ff', '#8affc8'][Math.floor(cell * 1000) % 3]!;
  return noise(x * 0.22 + f * 0.5, y * 0.16, 3) > 0.56 ? '#2a0f58' : noise(x * 0.3, y * 0.2 - f * 0.4, 8) > 0.6 ? '#0b3a4a' : VOID;
}

function portal(open: number, f: number): Pixels {
  const rx = 0.8 + open * 9.2, ry = 5 + open * 14;
  return sampled(38, 52, (x, y) => {
    const [dx, dy] = [x - 19, y - 26];
    const angle = Math.atan2(dy / ry, dx / rx);
    const d = Math.hypot(dx / rx, dy / ry);
    const swirl = noise(Math.cos(angle) * 2.4 + 9 + f * 0.7, Math.sin(angle) * 2.4 + 9 - f * 0.7, f * 0.5);
    const rim = Math.abs(d - 1) * Math.min(rx + 3, ry);
    if (rim < 0.9 + swirl * 1.5) return toneAt(GREEN, 1.1 - rim * 0.3 + (swirl - 0.5) * 0.7);
    if (d < 1) return otherSky(x, y, f);
    const arm = wrapped(angle * 3 / 6.2832 + d * 1.1 - f * 0.22, 1);
    return d < 1.75 && open > 0.25 && arm < 0.2 && rim < 9 ? toneAt(GREEN, 0.75 - (d - 1) * 0.8) : undefined;
  });
}

const PORTAL_OPEN = 5;

function portalOpening(step: number): number {
  if (step < 18) return Math.min(PORTAL_OPEN, Math.floor(step / 2.6));
  return Math.max(0, Math.min(PORTAL_OPEN, PORTAL_OPEN - Math.floor((step - 24) / 2.4)));
}

export const PORTAL_FRAMES = 19;

export const portalFrame = (frame: number): Pixels => portal(portalOpening(frame * 2) / PORTAL_OPEN, frame % 4);
