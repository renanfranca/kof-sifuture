import type { Color } from './pixels.ts';

export type Tones = readonly Color[];

export const toneAt = (tones: Tones, brightness: number): Color =>
  tones[Math.max(0, Math.min(tones.length - 1, Math.floor(brightness * tones.length)))]!;

export function mostFrequent<T>(values: T[]): T | undefined {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].reduce<[T, number] | undefined>((best, entry) => (best && best[1] >= entry[1] ? best : entry), undefined)?.[0];
}
