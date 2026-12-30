import { mixed, Pixels, type Color } from './pixels.ts';

const THRESHOLDS = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const LEVELS = 3;
const LEVEL_OPACITY = 0.15;

function blurredLine(values: Float32Array, start: number, step: number, count: number, kernel: number[]): Float32Array {
  const reach = (kernel.length - 1) / 2;
  return Float32Array.from({ length: count }, (_value, index) => kernel.reduce((total, weight, offset) => {
    const at = index + offset - reach;
    return at < 0 || at >= count ? total : total + weight * values[start + at * step]!;
  }, 0));
}

function blurred(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  const weights = Array.from({ length: radius * 6 + 1 }, (_weight, index) => Math.exp(-((index - radius * 3) ** 2) / (2 * radius * radius)));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const kernel = weights.map((weight) => weight / total);
  const across = new Float32Array(width * height);
  for (let y = 0; y < height; y++) across.set(blurredLine(values, y * width, 1, width, kernel), y * width);
  const result = new Float32Array(width * height);
  for (let x = 0; x < width; x++) blurredLine(across, x, width, height, kernel).forEach((value, y) => { result[y * width + x] = value; });
  return result;
}

export function glowAround(source: Pixels, { reach, radius, strength, color, over }: { reach: number; radius: number; strength: number; color: Color; over: Color }): Pixels {
  const [width, height] = [source.width + reach * 2, source.height + reach * 2];
  const opacity = new Float32Array(width * height);
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) opacity[(y + reach) * width + x + reach] = source.at(x, y) ? 1 : 0;
  }
  const soft = blurred(opacity, width, height, radius);
  return Pixels.drawn(width, height, (x, y) => {
    const doubled = 1 - (1 - soft[y * width + x]!) ** 2;
    const level = Math.min(LEVELS, Math.floor(doubled * 3.4 * strength + THRESHOLDS[(y % 4) * 4 + (x % 4)]! / 16));
    return level > 0 ? mixed(over, color, level * LEVEL_OPACITY) : undefined;
  });
}
