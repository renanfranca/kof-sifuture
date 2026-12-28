import { sampled } from './fields.ts';
import { hash, noise } from './noise.ts';
import type { Color, Pixels } from './pixels.ts';
import { toneAt, type Tones } from './tones.ts';

const BLUE = ['#1a2a9c', '#2c5cf0', '#4fb0ff', '#a8ecff', '#ffffff'];
const PURPLE = ['#3a0a5c', '#7414a4', '#b83ae0', '#ee8cff', '#ffffff'];
const GREEN = ['#08502a', '#12903c', '#3cdc5c', '#a8ffa0', '#ffffff'];
const RED = ['#6a0a24', '#c0182c', '#ff4a34', '#ffb070', '#ffffff'];
const GOLD = ['#7a2a04', '#d05c08', '#ff9e1c', '#ffde5c', '#ffffff'];

type Bolt = { radius: number; frame: number; roughness: number; pointsLeft?: boolean };

function bolt(width: number, height: number, tones: Tones, { radius, frame, roughness, pointsLeft = false }: Bolt): Pixels {
  const head = width - radius;
  return sampled(width, height, (x, y) => {
    const along = pointsLeft ? width - x : x;
    const progress = along / width;
    const away = Math.abs(y - height / 2);
    const tail = radius * ((along / head) ** 1.5) * (1 + (noise(along * 0.5 + frame * 3, y * 0.7, frame) - 0.5) * roughness * (1 - progress));
    const reach = along > head ? Math.sqrt(Math.max(0, radius * radius - (along - head) ** 2)) : tail;
    return away > reach ? undefined : toneAt(tones, (1 - away / reach) * 0.75 + progress * 0.4 - 0.1);
  });
}

export const laser = (frame: number): Pixels => bolt(30, 12, BLUE, { radius: [1.8, 2.6, 3.6][frame]!, frame, roughness: 0.8 });

export const spine = (frame: number): Pixels => bolt(30, 8, RED, { radius: 2.3, frame, roughness: 0.7, pointsLeft: true });

export function laserImpact(): Pixels {
  return sampled(13, 25, (x, y) => {
    const [across, down] = [Math.abs(x - 6.5), Math.abs(y - 12.5)];
    const reach = Math.sqrt(across / 6) + Math.sqrt(down / 12);
    return reach < 1 ? toneAt(BLUE, 1.25 - reach) : undefined;
  });
}

export function plasmaBall(frame: number): Pixels {
  return sampled(42, 26, (x, y) => {
    const [fromX, fromY] = [x - 13, y - 13];
    const distance = Math.hypot(fromX, fromY);
    const radius = 8.6 + Math.sin(Math.atan2(fromY, fromX) * 5 + frame * 1.57) * 1.1;
    if (distance < radius) return toneAt(PURPLE, 1.12 - (distance / radius) * 0.95 + (noise(x * 0.35 + frame, y * 0.35, frame) - 0.5) * 0.35);
    const wake = fromX / 29;
    if (wake <= 0 || Math.abs(fromY) >= 8 * (1 - wake) * (1 - wake * 0.2)) return undefined;
    const smoke = noise(x * 0.28 - frame * 1.1 + 20, y * 0.6, frame * 0.4);
    return smoke > 0.3 + wake * 0.35 ? toneAt(PURPLE, 0.75 - wake * 0.8 + (smoke - 0.5) * 0.5) : undefined;
  });
}

export function blasterFlight(frame: number): Pixels {
  return sampled(78, 26, (x, y) => {
    const [fromX, fromY] = [x - 64, y - 13];
    const distance = Math.hypot(fromX * 0.8, fromY);
    const radius = 9.4 + Math.sin(frame * 1.57) * 0.8;
    if (fromX > -4 && distance < radius) return toneAt(GOLD, 1.15 - (distance / radius) * 0.9);
    const wake = (64 - x) / 64;
    if (wake <= -0.1 || Math.abs(fromY) >= 9.6 * (1 - Math.max(0, wake))) return undefined;
    const smoke = noise(x * 0.16 + frame * 1.4 + 9, y * 0.42, frame * 0.5);
    return smoke > 0.26 + wake * 0.42 ? toneAt(GOLD, 0.95 - wake * 0.9 + (smoke - 0.5) * 0.5 - Math.abs(fromY) * 0.03) : undefined;
  });
}

export function blasterShock(frame: number): Pixels {
  return sampled(34, 48, (x, y) => {
    const distance = Math.hypot((x - 17) / (5 + frame * 1.6), (y - 24) / (9 + frame * 4.4));
    const edge = Math.abs(distance - 1);
    const thickness = 0.3 - frame * 0.055;
    if (edge < thickness && noise(x * 0.3, y * 0.3, frame) > frame * 0.16) return toneAt(GOLD, 1 - (edge / thickness) * 0.6 - frame * 0.13);
    return frame < 2 && distance < 0.62 ? toneAt(GOLD, 1 - distance * 0.7) : undefined;
  });
}

const VENOM_FLIGHT = 6;

function venomCharge(frame: number, fromX: number, fromY: number): Color | undefined {
  const core = 3 + frame * 1.25;
  for (let spark = 0; spark < 9; spark++) {
    const angle = spark * 0.698 + frame * 0.4;
    const reach = core + 2.5 + (5 - frame) * 1.3 + hash(spark, 2) * 2.4;
    if (Math.hypot(fromX - Math.cos(angle) * reach, fromY - Math.sin(angle) * reach) < 0.75) return GREEN[2 + (spark % 2)];
  }
  return frame > 2 && fromX > 0 && Math.abs(Math.hypot(fromX / 0.42, fromY) - 13) < 1 ? GREEN[1] : undefined;
}

function venomWake(x: number, y: number, fromX: number, fromY: number): Color | undefined {
  const wake = fromX / 37;
  if (wake > 0 && Math.abs(fromY) < 10 * (1 - wake) && noise(x * 0.25 + 3, y * 0.5, 2) > 0.25 + wake * 0.3) return toneAt(GREEN, 0.8 - wake * 0.6);
  const ring = [16, 24].some((centre) => Math.abs(Math.hypot((fromX - centre + 6) / 0.36, fromY) - (13 - (centre - 16) * 0.5)) < 1);
  return ring ? GREEN[2] : undefined;
}

export function venomBlast(frame: number): Pixels {
  const flying = frame === VENOM_FLIGHT;
  const core = flying ? 10 : 3 + frame * 1.25;
  return sampled(52, 30, (x, y) => {
    const [fromX, fromY] = [x - 14, y - 15];
    const distance = Math.hypot(fromX, fromY);
    if (distance < core) return toneAt(GREEN, 1.2 - (distance / core) * 0.95 + (noise(x * 0.4, y * 0.4, frame) - 0.5) * 0.3);
    return flying ? venomWake(x, y, fromX, fromY) : venomCharge(frame, fromX, fromY);
  });
}
