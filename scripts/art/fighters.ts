import { NEIGHBOURS, Pixels, type Color } from './pixels.ts';
import { mostFrequent, type Tones } from './tones.ts';

type Vector = readonly [number, number, number];

const PAINTS = {
  hull: ['#2b2f55', '#50567f', '#7e86ae', '#aeb6d6', '#dbe1f4', '#ffffff'],
  dark: ['#141631', '#23264a', '#363b63', '#4f557f', '#70779f', '#99a0c2'],
  red: ['#4a0f2c', '#7d1735', '#b3203c', '#e0354a', '#ff6a5e', '#ffb09a'],
  glass: ['#0d1a52', '#16308a', '#2558cc', '#3f97f0', '#8fdcff', '#f2fdff'],
  nozzle: ['#10101f', '#1e1e33', '#35354f', '#55556e', '#7c7c92', '#a8a8b8'],
  black: ['#07081a', '#0a0c22', '#0f122c', '#151938', '#1c2146', '#262c56'],
} satisfies Record<string, Tones>;

type Paint = keyof typeof PAINTS;
type Triangle = { corners: [Vector, Vector, Vector]; paint: Paint; flat?: { rear: number; rise: number; panelled: boolean } };
type Section = readonly [x: number, centreY: number, centreZ: number, halfWidth: number, halfHeight: number, squareness?: number];

const OUTLINE = '#0b0d2a';

const subtracted = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vector): Vector => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

class Mesh {
  readonly triangles: Triangle[] = [];

  tube(sections: Section[], paint: Paint | ((x: number) => Paint), sides = 28): void {
    const rings = sections.map(([x, centreY, centreZ, halfWidth, halfHeight, squareness = 2]) => Array.from({ length: sides }, (_side, index): Vector => {
      const angle = (index / sides) * 2 * Math.PI;
      const rounded = (value: number) => Math.sign(value) * Math.abs(value) ** (2 / squareness);
      return [x, centreY + halfWidth * rounded(Math.cos(angle)), centreZ + halfHeight * rounded(Math.sin(angle))];
    }));
    for (let ring = 0; ring < rings.length - 1; ring++) {
      const middle = (sections[ring]![0] + sections[ring + 1]![0]) / 2;
      const color = typeof paint === 'function' ? paint(middle) : paint;
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        const [a, b, c, d] = [rings[ring]![side]!, rings[ring + 1]![side]!, rings[ring + 1]![next]!, rings[ring]![next]!];
        this.triangles.push({ corners: [a, b, c], paint: color }, { corners: [a, c, d], paint: color });
      }
    }
  }

  panel(points: Vector[], paint: Paint, panelled = false): void {
    const heights = points.map((point) => point[2]);
    const flat = { rear: Math.min(...points.map((point) => point[0])), rise: Math.max(...heights) - Math.min(...heights), panelled };
    for (let index = 1; index < points.length - 1; index++) this.triangles.push({ corners: [points[0]!, points[index]!, points[index + 1]!], paint, flat });
  }
}

const SIDES = [1, -1] as const;

function heavyFighter(): Mesh {
  const mesh = new Mesh();
  mesh.tube([[25, 0, -0.2, 0.05, 0.05], [23, 0, -0.1, 0.55, 0.55], [19.5, 0, 0, 1.15, 1.2], [15, 0, 0.2, 1.6, 1.7], [10, 0, 0.4, 1.9, 2.1], [5, 0, 0.4, 2.4, 2.1, 2.4], [-4, 0, 0.3, 3, 1.7, 3], [-14, 0, 0.2, 3, 1.3, 3], [-19, 0, 0.2, 1.4, 0.7, 2]], (x) => (x > 20.6 ? 'dark' : 'hull'));
  for (const s of SIDES) {
    mesh.tube([[7.4, s * 3, -0.4, 1.35, 1.75, 5], [2, s * 3.1, -0.3, 1.5, 1.7, 5], [-6, s * 2.7, -0.1, 1.6, 1.6, 3], [-16, s * 2.1, 0, 1.55, 1.5, 2.2], [-19.5, s * 2.1, 0, 1.5, 1.45]], 'hull');
    mesh.tube([[-19.4, s * 2.1, 0, 1.5, 1.45], [-22.4, s * 2.1, 0, 1.1, 1.05]], 'nozzle');
    mesh.panel([[-22.3, s * 1.1, 0], [-22.3, s * 2.1, 1], [-22.3, s * 3.1, 0], [-22.3, s * 2.1, -1]], 'black');
    mesh.panel([[7.6, s * 1.8, 1.2], [7.9, s * 4.3, 1.2], [7, s * 4.3, -2.1], [7, s * 1.8, -2.1]], 'black');
    mesh.panel([[6.4, s * 3.6, 0.7], [-1, s * 9, 0.5], [-6.2, s * 15.6, 0.3], [-10.4, s * 15.6, 0.3], [-10.6, s * 3.6, 0.6]], 'hull', true);
    mesh.panel([[-5, s * 13.9, 0.42], [-6.2, s * 15.6, 0.4], [-10.4, s * 15.6, 0.4], [-10.4, s * 13.9, 0.42]], 'red');
    mesh.panel([[-15, s * 3.4, 0.1], [-20, s * 8.8, 0], [-23.4, s * 8.8, 0], [-22, s * 3.4, 0.1]], 'hull', true);
    mesh.panel([[-9.5, s * 3.3, 1.4], [-16.4, s * 3.9, 8.6], [-19.6, s * 3.9, 8.6], [-18.4, s * 3.3, 1.4]], 'red');
    mesh.panel([[-15.4, s * 3.95, 7.6], [-16.4, s * 4, 8.7], [-19.7, s * 4, 8.7], [-19.5, s * 3.95, 7.6]], 'hull');
  }
  mesh.tube([[17, 0, 1.3, 0.1, 0.1], [15, 0, 1.9, 0.8, 1], [12, 0, 2.5, 1.15, 1.35], [9, 0, 2.5, 1.1, 1.2], [5.4, 0, 2.2, 0.4, 0.4]], 'glass');
  return mesh;
}

function stealthFighter(): Mesh {
  const mesh = new Mesh();
  mesh.tube([[25, 0, 0, 0.05, 0.05], [21, 0, 0.1, 1.1, 0.75, 1.4], [16, 0, 0.3, 2, 1.35, 1.3], [10, 0, 0.5, 3, 1.8, 1.35], [4, 0, 0.4, 4.2, 1.9, 1.5], [-6, 0, 0.3, 4.4, 1.7, 1.6], [-15, 0, 0.2, 3.8, 1.2, 1.8], [-19, 0, 0.1, 3, 0.7, 2]], (x) => (x > 22 ? 'dark' : 'hull'), 16);
  for (const s of SIDES) {
    mesh.panel([[8.6, s * 2.8, 1], [9.6, s * 5, -0.1], [8, s * 4.4, -1.5], [7.4, s * 2.8, -1.2]], 'black');
    mesh.tube([[8, s * 3.8, -0.2, 1, 1.2, 4], [2, s * 4, -0.1, 1.2, 1.3, 3], [-6, s * 3.8, 0, 1, 1.2, 3]], 'hull', 12);
    mesh.panel([[9, s * 3.6, 0.4], [-3, s * 14, 0.1], [-7.6, s * 15.4, 0.1], [-11.6, s * 12.6, 0.2], [-10.6, s * 4, 0.4]], 'hull', true);
    mesh.panel([[-3, s * 14, 0.2], [-7.6, s * 15.4, 0.2], [-9.8, s * 13.8, 0.2], [-5.4, s * 12, 0.2]], 'red');
    mesh.panel([[-11.5, s * 3.8, 0.2], [-17, s * 9.4, 0.1], [-21, s * 9, 0.1], [-22, s * 5, 0.1], [-19, s * 3, 0.2]], 'hull', true);
    mesh.panel([[-7, s * 3.6, 1.2], [-13.4, s * 6.6, 7.6], [-17.4, s * 6.6, 7.6], [-17.4, s * 3.9, 1.1]], 'hull', true);
    mesh.panel([[-11.3, s * 5.7, 5.6], [-13.4, s * 6.7, 7.7], [-17.5, s * 6.7, 7.7], [-17.5, s * 5.8, 5.6]], 'red');
    mesh.tube([[-18.6, s * 1.6, 0.1, 1.4, 0.8, 4], [-22, s * 1.6, 0.1, 1.2, 0.5, 4]], 'nozzle', 12);
  }
  mesh.tube([[17.5, 0, 1.1, 0.1, 0.1], [15, 0, 1.7, 0.95, 0.9], [11.5, 0, 2.3, 1.35, 1.2], [8, 0, 2.3, 1.2, 1], [3.6, 0, 2, 0.3, 0.3]], 'glass');
  return mesh;
}

export type FighterModel = 'heavy' | 'stealth';
export const FIGHTER_MODELS: readonly FighterModel[] = ['heavy', 'stealth'];

const MESHES: Record<FighterModel, Mesh> = { heavy: heavyFighter(), stealth: stealthFighter() };

export type FighterView = { cellsPerUnit?: number; roll?: number; elevation?: number; yaw?: number; scale?: number; width?: number; height?: number };

type Sample = { paint: Paint; tone: number; depth: number };

const SAMPLES = 4;
const LIGHT = unit([0.2, 0.6, 0.8]);
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

function flatShade(position: Vector, { rear, rise, panelled }: NonNullable<Triangle['flat']>): number {
  if (!panelled) return 0;
  const fromRear = position[0] - rear;
  const seam = rise < 2 && Math.abs(Math.abs(position[1]) - 9.4) < 0.26 && fromRear > 2.6 ? 0.17 : 0;
  if (fromRear < 2.4) return -0.17 - seam;
  if (fromRear < 2.9) return -0.34 - seam;
  return (fromRear > 7 ? 0.1 : 0) - seam;
}

function hullShade(position: Vector): number {
  return Math.abs(position[0] - 5.2) < 0.26 || Math.abs(position[0] + 7.6) < 0.26 ? -0.17 : 0;
}

export function fighter(model: FighterModel, { cellsPerUnit = 1, roll = 0, elevation = 30, yaw = 0, scale = 1, width = 50, height = 20 }: FighterView = {}): Pixels {
  const [columns, rows] = [(width + 2) * cellsPerUnit, (height + 2) * cellsPerUnit];
  const zoom = cellsPerUnit * SAMPLES;
  const [rollCos, rollSin, yawCos, yawSin] = [Math.cos(radians(roll)), Math.sin(radians(roll)), Math.cos(radians(yaw)), Math.sin(radians(yaw))];
  const [tiltCos, tiltSin] = [Math.cos(radians(elevation)), Math.sin(radians(elevation))];
  const viewer: Vector = [0, tiltCos, tiltSin];
  const halfway = unit([LIGHT[0] + viewer[0], LIGHT[1] + viewer[1], LIGHT[2] + viewer[2]]);
  const turned = ([x, y, z]: Vector): Vector => {
    const [rolledY, rolledZ] = [y * rollCos - z * rollSin, y * rollSin + z * rollCos];
    return [(x * yawCos - rolledY * yawSin) * scale, (x * yawSin + rolledY * yawCos) * scale, rolledZ * scale];
  };
  const onScreen = ([x, y, z]: Vector): Vector => [(x + width / 2 + 1) * zoom, (height / 2 + 1 + y * tiltSin - z * tiltCos + 1.6 * scale) * zoom, y * tiltCos + z * tiltSin];
  const samples: Array<Sample | undefined> = new Array(columns * SAMPLES * rows * SAMPLES);

  const brightness = (corners: [Vector, Vector, Vector], paint: Paint, flat: boolean): number => {
    const facing = unit(cross(subtracted(corners[1], corners[0]), subtracted(corners[2], corners[0])));
    const normal: Vector = dot(facing, viewer) < 0 ? [-facing[0], -facing[1], -facing[2]] : facing;
    const lit = Math.max(0, dot(normal, LIGHT));
    const gloss = Math.max(0, dot(normal, halfway)) ** 24;
    if (paint === 'glass') return 0.12 + lit * 0.5 + gloss * 0.9;
    return (0.2 + lit * 0.66) * (flat ? 0.84 : 1) + gloss * 0.22;
  };

  for (const { corners, paint, flat } of MESHES[model].triangles) {
    const moved = corners.map(turned) as [Vector, Vector, Vector];
    const base = brightness(moved, paint, flat !== undefined);
    const [a, b, c] = moved.map(onScreen) as [Vector, Vector, Vector];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-6) continue;
    const [left, right] = [Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), Math.min(columns * SAMPLES - 1, Math.ceil(Math.max(a[0], b[0], c[0])))];
    const [top, bottom] = [Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), Math.min(rows * SAMPLES - 1, Math.ceil(Math.max(a[1], b[1], c[1])))];
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const nearA = ((b[0] - x - 0.5) * (c[1] - y - 0.5) - (b[1] - y - 0.5) * (c[0] - x - 0.5)) / area;
        const nearB = ((c[0] - x - 0.5) * (a[1] - y - 0.5) - (c[1] - y - 0.5) * (a[0] - x - 0.5)) / area;
        const nearC = 1 - nearA - nearB;
        if (nearA < 0 || nearB < 0 || nearC < 0) continue;
        const depth = nearA * a[2] + nearB * b[2] + nearC * c[2];
        const at = y * columns * SAMPLES + x;
        if (samples[at] && samples[at].depth >= depth) continue;
        const position = [0, 1, 2].map((axis) => nearA * corners[0][axis]! + nearB * corners[1][axis]! + nearC * corners[2][axis]!) as unknown as Vector;
        const detail = flat ? flatShade(position, flat) : paint === 'hull' ? hullShade(position) : 0;
        samples[at] = { paint, tone: Math.max(0, Math.min(5, Math.floor((base + detail) * 6))), depth };
      }
    }
  }
  return resolved(samples, columns, rows, (3.2 / cellsPerUnit) * scale);
}

function resolved(samples: Array<Sample | undefined>, columns: number, rows: number, shadowStep: number): Pixels {
  const cells = Array.from({ length: columns * rows }, (_cell, index): Sample | undefined => {
    const [column, row] = [index % columns, Math.floor(index / columns)];
    const inside: Sample[] = [];
    for (let y = 0; y < SAMPLES; y++) {
      for (let x = 0; x < SAMPLES; x++) {
        const sample = samples[(row * SAMPLES + y) * columns * SAMPLES + column * SAMPLES + x];
        if (sample) inside.push(sample);
      }
    }
    if (inside.length < SAMPLES * SAMPLES * 0.42) return undefined;
    const [paint, tone] = mostFrequent(inside.map((sample) => `${sample.paint}|${sample.tone}`))!.split('|') as [Paint, string];
    return { paint, tone: Number(tone), depth: inside.reduce((total, sample) => total + sample.depth, 0) / inside.length };
  });
  const cellAt = (x: number, y: number) => (x < 0 || y < 0 || x >= columns || y >= rows ? undefined : cells[y * columns + x]);
  return Pixels.drawn(columns, rows, (x, y): Color | undefined => {
    const around = NEIGHBOURS.map(([stepX, stepY]) => cellAt(x + stepX, y + stepY)).filter((cell) => cell !== undefined);
    const cell = cellAt(x, y);
    if (!cell) return around.length > 0 ? OUTLINE : undefined;
    const tones = PAINTS[cell.paint];
    if (around.some((other) => other.depth - cell.depth > shadowStep)) return tones[Math.max(0, cell.tone - 2)];
    const topEdge = !cellAt(x, y - 1) && cell.tone > 1 && cell.tone < 5;
    return tones[topEdge ? cell.tone + 1 : cell.tone];
  });
}

const FLAME = ['#ffffff', '#9fe4ff', '#4f8cff', '#3a3cc0'];
const NOZZLES: Record<FighterModel, readonly [number, number]> = { heavy: [8, 11], stealth: [9, 11] };
const ENGINE_FLAME = { width: 24, height: 18 } as const;

export function engineFlame(model: FighterModel, length: number): Pixels {
  const flame = new Pixels(ENGINE_FLAME.width, ENGINE_FLAME.height);
  for (const nozzle of NOZZLES[model]) {
    for (let behind = 0; behind < length; behind++) {
      const fade = behind / length;
      const height = fade < 0.5 ? 2 : 1;
      flame.fill(ENGINE_FLAME.width - 1 - behind, nozzle - height + 1, 1, height, FLAME[fade < 0.3 ? 0 : fade < 0.55 ? 1 : fade < 0.8 ? 2 : 3]!);
    }
  }
  return flame;
}

const SELECTOR_FLAME_WIDTH = 18;

export function selectorFlame(length: number): Pixels {
  const flame = new Pixels(SELECTOR_FLAME_WIDTH, 6);
  for (const nozzle of [2, 4]) {
    for (let behind = 0; behind < length; behind++) {
      const fade = behind / length;
      flame.fill(SELECTOR_FLAME_WIDTH - 1 - behind, nozzle - (fade < 0.5 ? 1 : 0), 1, fade < 0.5 ? 2 : 1, FLAME[Math.min(3, Math.floor(fade * 4))]!);
    }
  }
  return flame;
}
