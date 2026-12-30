import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PNG } from 'pngjs';

export type Rgb = readonly [number, number, number];
export type Rgba = readonly [number, number, number, number];

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const ART_PIXEL = 4;
const ART_MARGIN = 4;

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

  worldUnits(): Picture {
    const world = filled(this.width / ART_PIXEL, this.height / ART_PIXEL, [0, 0, 0]);
    for (let y = 0; y < world.height; y++) {
      for (let x = 0; x < world.width; x++) world.data.set(this.rgba(x * ART_PIXEL + ART_PIXEL / 2, y * ART_PIXEL + ART_PIXEL / 2), (y * world.width + x) * 4);
    }
    return world;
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

export function asset(name: string): Picture {
  const enlarged = decoded(readFileSync(path.join(ROOT, 'assets', name)));
  const art = enlarged.worldUnits();
  return art.crop(ART_MARGIN, ART_MARGIN, art.width, art.height);
}

export const sameRgb = (first: Rgb, second: Rgb): boolean => first[0] === second[0] && first[1] === second[1] && first[2] === second[2];

export function filled(width: number, height: number, color: Rgb | Rgba): Picture {
  const pixel = [color[0], color[1], color[2], color[3] ?? 255];
  const data = Buffer.alloc(width * height * 4);
  for (let index = 0; index < width * height; index++) data.set(pixel, index * 4);
  return new Picture(width, height, data);
}

export function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const fraction = value - floor;
  if (fraction !== 0.5) return Math.round(value);
  return floor % 2 === 0 ? floor : floor + 1;
}
