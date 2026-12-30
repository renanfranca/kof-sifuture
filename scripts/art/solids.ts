import { noise } from './noise.ts';
import { NEIGHBOURS, Pixels, type Color } from './pixels.ts';
import { mostFrequent, type Tones } from './tones.ts';

export const MATERIALS = {
  metal: ['#14162c', '#30344f', '#565c7c', '#858cab', '#bcc3da', '#f4f7ff'],
  fishFlesh: ['#14122e', '#262359', '#3f3c8c', '#6360bd', '#9390e4', '#d0d0ff'],
  greenFlesh: ['#141a10', '#2b3418', '#4b5a22', '#768438', '#a8b45c', '#e4eaa0'],
  orangeFlesh: ['#240c0c', '#4e1a12', '#83321a', '#b85a28', '#e29048', '#ffd694'],
  redFlesh: ['#26060e', '#5a0c1c', '#96182a', '#d23434', '#ff7048', '#ffc890'],
  bone: ['#3a2c24', '#6e5a40', '#a08a5e', '#d0bc88', '#f0e4bc', '#fffcec'],
  green: ['#0a3a1c', '#127a30', '#28c04a', '#6cf06a', '#c4ffb0', '#ffffff'],
  yellow: ['#5a2a00', '#a85800', '#e89410', '#ffc83a', '#fff09a', '#ffffff'],
  pink: ['#5c0a3c', '#a01460', '#e03490', '#ff70b8', '#ffb8e0', '#ffffff'],
  red: ['#4a0820', '#8c1430', '#d02a3c', '#ff5a48', '#ffa080', '#ffffff'],
  brown: ['#2e140c', '#52281a', '#7c4228', '#a8623c', '#cc8a58', '#f0c090'],
  water: ['#0c3a8c', '#1870dc', '#3cb8ff', '#96ecff', '#e4fcff', '#ffffff'],
  black: ['#06060f', '#0a0a18', '#101022', '#18182e', '#24243e', '#34345a'],
} satisfies Record<string, Tones>;

export type Material = keyof typeof MATERIALS;
export type Point = readonly [number, number];

type Common = { material: Material; depth?: number };
export type Ball = Common & { x: number; y: number; radiusX: number; radiusY: number; radiusZ?: number; angle?: number; glow?: number; pattern?: (x: number, y: number) => number };
export type Plate = Common & { points: Point[]; light?: number; slope?: number };
export type Solid = Ball | Plate;

export const ball = (x: number, y: number, radiusX: number, radiusY: number, material: Material, more: Partial<Ball> = {}): Ball => ({ x, y, radiusX, radiusY, material, ...more });
export const plate = (material: Material, points: Point[], more: Partial<Plate> = {}): Plate => ({ points, material, ...more });

const SAMPLES = 3;
const OUTLINE = '#08081c';
const SHADOW_STEP = 2.6;
const LIGHT = ((): readonly [number, number, number] => {
  const length = Math.hypot(-0.5, -0.7, 0.62);
  return [-0.5 / length, -0.7 / length, 0.62 / length];
})();
const GLOWING = new Set<Material>(['green', 'yellow']);

type Surface = { depth: number; brightness: number } | undefined;

function insidePolygon(points: Point[], x: number, y: number): boolean {
  let inside = false;
  points.forEach(([endX, endY], index) => {
    const [startX, startY] = points[(index + points.length - 1) % points.length]!;
    if ((endY > y) !== (startY > y) && x < ((startX - endX) * (y - endY)) / (startY - endY) + endX) inside = !inside;
  });
  return inside;
}

function plateSurface({ points, depth = 0, light = 0.5, slope = 0 }: Plate, x: number, y: number): Surface {
  if (!insidePolygon(points, x, y)) return undefined;
  const heights = points.map((point) => point[1]);
  const top = Math.min(...heights);
  return { depth, brightness: light + (slope * (y - top)) / (Math.max(...heights) - top) };
}

function ballSurface(solid: Ball, x: number, y: number): Surface {
  const { radiusX, radiusY, depth = 0, glow } = solid;
  const radiusZ = solid.radiusZ ?? Math.min(radiusX, radiusY);
  const angle = ((solid.angle ?? 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [offsetX, offsetY] = [x - solid.x, y - solid.y];
  const across = (offsetX * cos + offsetY * sin) / radiusX;
  const down = (-offsetX * sin + offsetY * cos) / radiusY;
  const distance = across * across + down * down;
  if (distance > 1) return undefined;
  const bulge = Math.sqrt(1 - distance);
  const surface = depth + bulge * radiusZ;
  if (glow) return { depth: surface, brightness: glow * (0.55 + 0.45 * bulge) };
  const [slopeX, slopeY, normalZ] = [across / radiusX, down / radiusY, bulge / radiusZ];
  const [normalX, normalY] = [slopeX * cos - slopeY * sin, slopeX * sin + slopeY * cos];
  const lit = Math.max(0, (normalX * LIGHT[0] + normalY * LIGHT[1] + normalZ * LIGHT[2]) / Math.hypot(normalX, normalY, normalZ));
  return { depth: surface, brightness: 0.14 + lit * 0.78 + lit ** 14 * 0.2 };
}

type Cell = { material: Material; tone: number; depth: number };

function sceneCell(solids: Solid[], x: number, y: number, grain: number, seed: number): Cell | undefined {
  let nearest: Cell | undefined;
  for (const solid of solids) {
    const surface = 'points' in solid ? plateSurface(solid, x, y) : ballSurface(solid, x, y);
    if (!surface || (nearest && surface.depth <= nearest.depth)) continue;
    const glows = 'glow' in solid && solid.glow;
    const rough = grain && !glows ? (noise(x * 1.1 + seed, y * 1.1, 3) - 0.5) * grain : 0;
    const pattern = 'pattern' in solid && solid.pattern ? solid.pattern(x, y) : 0;
    const tone = Math.max(0, Math.min(5, Math.floor((surface.brightness + rough + pattern) * 6)));
    nearest = { material: solid.material, tone, depth: surface.depth };
  }
  return nearest;
}

function pixelCell(cells: Cell[]): Cell | undefined {
  if (cells.length < 4) return undefined;
  const [material, tone] = mostFrequent(cells.map((cell) => `${cell.material}|${cell.tone}`))!.split('|') as [Material, string];
  return { material, tone: Number(tone), depth: cells.reduce((total, cell) => total + cell.depth, 0) / cells.length };
}

export function sculpted(width: number, height: number, solids: Solid[], { grain = 0, seed = 0 } = {}): Pixels {
  const cells: Array<Cell | undefined> = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inPixel: Cell[] = [];
      for (let row = 0; row < SAMPLES; row++) {
        for (let column = 0; column < SAMPLES; column++) {
          const cell = sceneCell(solids, x + (column + 0.5) / SAMPLES, y + (row + 0.5) / SAMPLES, grain, seed);
          if (cell) inPixel.push(cell);
        }
      }
      cells.push(pixelCell(inPixel));
    }
  }
  const cellAt = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? undefined : cells[y * width + x]);
  return Pixels.drawn(width, height, (x, y): Color | undefined => {
    const around = NEIGHBOURS.map(([stepX, stepY]) => cellAt(x + stepX, y + stepY)).filter((cell) => cell !== undefined);
    const cell = cellAt(x, y);
    if (!cell) return around.length > 0 ? OUTLINE : undefined;
    const shaded = !GLOWING.has(cell.material) && around.some((other) => other.depth - cell.depth > SHADOW_STEP);
    return MATERIALS[cell.material][shaded ? Math.max(0, cell.tone - 2) : cell.tone];
  });
}
