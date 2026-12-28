import { PNG } from 'pngjs';

export type Color = string;

export const PIXELS_PER_UNIT = 4;
export const MARGIN = 4;

export const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

const channels = (color: Color): [number, number, number] => [
  Number.parseInt(color.slice(1, 3), 16), Number.parseInt(color.slice(3, 5), 16), Number.parseInt(color.slice(5, 7), 16)];

export const mixed = (from: Color, to: Color, amount: number): Color => {
  const end = channels(to);
  return `#${channels(from).map((value, index) => Math.round(value + (end[index]! - value) * amount).toString(16).padStart(2, '0')).join('')}`;
};

export class Pixels {
  readonly width: number;
  readonly height: number;
  private readonly colors: Array<Color | undefined>;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.colors = new Array(width * height);
  }

  static drawn(width: number, height: number, colorAt: (x: number, y: number) => Color | undefined): Pixels {
    const pixels = new Pixels(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) pixels.set(x, y, colorAt(x, y));
    }
    return pixels;
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  at(x: number, y: number): Color | undefined {
    return this.inside(x, y) ? this.colors[y * this.width + x] : undefined;
  }

  set(x: number, y: number, color: Color | undefined): void {
    if (this.inside(x, y)) this.colors[y * this.width + x] = color;
  }

  fill(left: number, top: number, width: number, height: number, color: Color): void {
    for (let y = top; y < top + height; y++) {
      for (let x = left; x < left + width; x++) this.set(x, y, color);
    }
  }

  paste(source: Pixels, left: number, top: number): this {
    for (let y = 0; y < source.height; y++) {
      for (let x = 0; x < source.width; x++) {
        const color = source.at(x, y);
        if (color) this.set(left + x, top + y, color);
      }
    }
    return this;
  }

  kept(keep: (x: number, y: number) => boolean): Pixels {
    return Pixels.drawn(this.width, this.height, (x, y) => (keep(x, y) ? this.at(x, y) : undefined));
  }

  recolored(color: (current: Color) => Color): Pixels {
    return Pixels.drawn(this.width, this.height, (x, y) => {
      const current = this.at(x, y);
      return current && color(current);
    });
  }

  enlarged(pixelsPerCell: number): PNG {
    const image = new PNG({ width: this.width * pixelsPerCell, height: this.height * pixelsPerCell });
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const color = this.at(Math.floor(x / pixelsPerCell), Math.floor(y / pixelsPerCell));
        if (color) image.data.set([...channels(color), 255], (y * image.width + x) * 4);
      }
    }
    return image;
  }
}

export type Sprite = { pixels: Pixels; left: number; top: number; cellsPerUnit: number };

export const sprite = (pixels: Pixels, left = 0, top = 0, cellsPerUnit = 1): Sprite => ({ pixels, left, top, cellsPerUnit });

export function spriteFile({ pixels, left, top, cellsPerUnit }: Sprite): Buffer {
  const startX = (MARGIN + left) * cellsPerUnit;
  const startY = (MARGIN + top) * cellsPerUnit;
  const canvas = new Pixels(Math.max(startX + pixels.width, cellsPerUnit), Math.max(startY + pixels.height, cellsPerUnit)).paste(pixels, startX, startY);
  return PNG.sync.write(canvas.enlarged(PIXELS_PER_UNIT / cellsPerUnit));
}
