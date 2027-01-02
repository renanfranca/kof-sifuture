import { wrapped } from './noise.ts';

const { PI, floor, sin } = Math;

export const TEXTURE_WIDTH = 128;
export const TEXTURE_HEIGHT = 64;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((value) => (value + 0.5) / 16);

export const dither = (x: number, y: number): number => BAYER[wrapped(x, 4) + wrapped(y, 4) * 4]!;

export const limited = (value: number, low = 0, high = 1): number => Math.min(high, Math.max(low, value));

export const between = (from: number, to: number, part: number): number => from + (to - from) * part;

export const eased = (part: number): number => limited(part) ** 2 * (3 - 2 * limited(part));

export const settling = (part: number): number => 1 - (1 - limited(part)) ** 3;

export const span = (now: number, from: number, to: number): number => limited((now - from) / (to - from));

export const TURN = PI * 2;

export const random = (index: number): number => {
  const wave = sin(index * 127.1 + 311.7) * 43758.5453;
  return wave - floor(wave);
};

export type Texture = (x: number, y: number) => number;

const OCTAVES = [{ columns: 8, weight: 1 }, { columns: 16, weight: 0.5 }, { columns: 32, weight: 0.25 }];

function octaveAt(x: number, y: number, columns: number, seed: number): number {
  const [across, down] = [x / TEXTURE_WIDTH * columns, y / TEXTURE_HEIGHT * columns / 2];
  const [column, row] = [floor(across), floor(down)];
  const corner = (right: number, below: number) => random(((column + right) % columns) * 7.3 + (row + below) * 57.9 + columns * 3.1 + seed * 19);
  const [partX, partY] = [eased(across - column), eased(down - row)];
  return between(between(corner(0, 0), corner(1, 0), partX), between(corner(0, 1), corner(1, 1), partX), partY);
}

export function wrappingTexture(seed: number): Texture {
  const total = OCTAVES.reduce((sum, { weight }) => sum + weight, 0);
  const values = Array.from({ length: TEXTURE_WIDTH * TEXTURE_HEIGHT }, (_value, index) =>
    OCTAVES.reduce((sum, { columns, weight }) => sum + weight * octaveAt(index % TEXTURE_WIDTH, floor(index / TEXTURE_WIDTH), columns, seed), 0) / total);
  return (x, y) => values[limited(floor(y), 0, TEXTURE_HEIGHT - 1) * TEXTURE_WIDTH + wrapped(floor(x), TEXTURE_WIDTH)]!;
}
