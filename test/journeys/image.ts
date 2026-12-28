import { readFileSync } from 'node:fs';

import { PNG } from 'pngjs';

export type Rgb = readonly [number, number, number];
export type Rgba = readonly [number, number, number, number];

export class Picture {
  readonly width: number;
  readonly height: number;
  readonly data: Buffer;

  constructor(width: number, height: number, data: Buffer) {
    this.width = width;
    this.height = height;
    this.data = data;
  }

  rgba(x: number, y: number): Rgba {
    const at = (y * this.width + x) * 4;
    return [this.data[at]!, this.data[at + 1]!, this.data[at + 2]!, this.data[at + 3]!];
  }

  rgb(x: number, y: number): Rgb {
    const [red, green, blue] = this.rgba(x, y);
    return [red, green, blue];
  }

  crop(left: number, top: number, right: number, bottom: number): Picture {
    const width = right - left;
    const height = bottom - top;
    const data = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const sourceX = left + x;
        const sourceY = top + y;
        if (sourceX < 0 || sourceY < 0 || sourceX >= this.width || sourceY >= this.height) continue;
        this.data.copy(data, (y * width + x) * 4, (sourceY * this.width + sourceX) * 4, (sourceY * this.width + sourceX) * 4 + 4);
      }
    }
    return new Picture(width, height, data);
  }

  everyOtherPixel(): Picture {
    const half = filled(this.width / 2, this.height / 2, [0, 0, 0]);
    for (let y = 0; y < half.height; y++) {
      for (let x = 0; x < half.width; x++) half.data.set(this.rgba(x * 2, y * 2), (y * half.width + x) * 4);
    }
    return half;
  }

  rgbBytes(): Buffer {
    const bytes = Buffer.alloc(this.width * this.height * 3);
    for (let index = 0; index < this.width * this.height; index++) this.data.copy(bytes, index * 3, index * 4, index * 4 + 3);
    return bytes;
  }
}

export function decoded(png: Buffer): Picture {
  const image = PNG.sync.read(png);
  return new Picture(image.width, image.height, image.data);
}

export const fromBase64 = (encoded: string): Picture => decoded(Buffer.from(encoded, 'base64'));

export const fromFile = (file: string): Picture => decoded(readFileSync(file));

export const sameRgb = (first: Rgb, second: Rgb): boolean => first[0] === second[0] && first[1] === second[1] && first[2] === second[2];

export function filled(width: number, height: number, color: Rgb | Rgba): Picture {
  const pixel = [color[0], color[1], color[2], color[3] ?? 255];
  const data = Buffer.alloc(width * height * 4);
  for (let index = 0; index < width * height; index++) data.set(pixel, index * 4);
  return new Picture(width, height, data);
}

const PRECISION_BITS = 7;
const shiftForDiv255 = (value: number): number => (((value >>> 8) + value) >>> 8);

export function alphaComposite(background: Picture, foreground: Picture): Picture {
  const data = Buffer.alloc(background.data.length);
  for (let at = 0; at < data.length; at += 4) {
    const sourceAlpha = foreground.data[at + 3]!;
    if (sourceAlpha === 0) {
      background.data.copy(data, at, at, at + 4);
      continue;
    }
    const blend = background.data[at + 3]! * (255 - sourceAlpha);
    const outAlpha255 = sourceAlpha * 255 + blend;
    const first = Math.floor((sourceAlpha * 255 * 255 * (1 << PRECISION_BITS)) / outAlpha255);
    const second = 255 * (1 << PRECISION_BITS) - first;
    for (let channel = 0; channel < 3; channel++) {
      const mixed = foreground.data[at + channel]! * first + background.data[at + channel]! * second;
      data[at + channel] = shiftForDiv255(mixed + (0x80 << PRECISION_BITS)) >>> PRECISION_BITS;
    }
    data[at + 3] = shiftForDiv255(outAlpha255 + 0x80);
  }
  return new Picture(background.width, background.height, data);
}

export function largestDifference(first: Picture, second: Picture): Rgb {
  const largest = [0, 0, 0];
  for (let at = 0; at < first.data.length; at += 4) {
    for (let channel = 0; channel < 3; channel++) {
      largest[channel] = Math.max(largest[channel]!, Math.abs(first.data[at + channel]! - second.data[at + channel]!));
    }
  }
  return [largest[0]!, largest[1]!, largest[2]!];
}

const COLOR_PATTERNS: Array<[RegExp, (match: RegExpMatchArray) => Rgb | Rgba]> = [
  [/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/, (match) => [Number(match[1]), Number(match[2]), Number(match[3])]],
  [/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/, (match) => [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])]],
  [/^white$/, () => [255, 255, 255]],
];

export function colorOf(css: string): Rgb | Rgba {
  const color = css.toLowerCase();
  for (const [pattern, parsed] of COLOR_PATTERNS) {
    const match = color.match(pattern);
    if (match) return parsed(match);
  }
  throw new Error(`unknown color specifier: ${JSON.stringify(css)}`);
}

export function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const fraction = value - floor;
  if (fraction !== 0.5) return Math.round(value);
  return floor % 2 === 0 ? floor : floor + 1;
}
