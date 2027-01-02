import { Pixels, type Color } from './pixels.ts';
import { dither, limited, random, TURN, wrappingTexture } from './story-noise.ts';

const { abs, cos, floor, round, sin } = Math;

const PANEL_LOOKS = [
  { face: '#0c0e2a', top: '#8f8fe0', bottom: '#1c22d8', left: '#5a5cc8', right: '#3a3cc0', checks: [] },
  { face: '#0c0e2a', top: '#8f8fe0', bottom: '#1c22d8', left: '#5a5cc8', right: '#3a3cc0', checks: ['#54c860'] },
  { face: '#2a0c18', top: '#ff8a7a', bottom: '#8c1228', left: '#d0304a', right: '#a01c38', checks: ['#54c860', '#ff3040'] },
] as const;
const BOX_TOPS = [26, 42] as const;

function check(picture: Pixels, left: number, top: number, color: Color): void {
  for (let step = 0; step < 3; step++) picture.fill(left + 2 + step, top + 5 + step, 2, 2, color);
  for (let step = 0; step < 4; step++) picture.fill(left + 5 + step, top + 6 - step, 2, 2, color);
}

const panels = (): Pixels[] => PANEL_LOOKS.map(({ face, top, bottom, left, right, checks }) => {
  const picture = new Pixels(126, 64);
  picture.fill(1, 1, 124, 62, face);
  picture.fill(1, 0, 124, 1, top);
  picture.fill(1, 63, 124, 1, bottom);
  picture.fill(0, 1, 1, 62, left);
  picture.fill(125, 1, 1, 62, right);
  BOX_TOPS.forEach((boxTop, index) => {
    picture.fill(11, boxTop, 11, 11, '#8f8fe0');
    picture.fill(12, boxTop + 1, 9, 9, '#04060d');
    const color = checks[index];
    if (color) check(picture, 11, boxTop, color);
  });
  return picture;
});

const FISH = ['...11...1', '.112211.1', '13222221.', '.112211.1', '...11...1'];
const TREE = ['...22...', '..2332..', '.233332.', '.222222.', '..2332..', '.233332.', '23333332', '...44...', '...44...', '...44...'];
const CREATURE = ['.1....1.', '.11..11.', '.111111.', '.131131.', '.111111.', '..1111..', '.111111.', '.111111.', '.11..11.'];

const cellOf = (rows: string[], x: number, y: number): string => rows[y]?.[x] ?? '.';

function quarter(rows: string[], x: number, y: number): string {
  const [column, row] = [floor(x / 2), floor(y / 2)];
  const side = cellOf(rows, column + (x % 2 ? 1 : -1), row);
  const otherSide = cellOf(rows, column + (x % 2 ? -1 : 1), row);
  const end = cellOf(rows, column, row + (y % 2 ? 1 : -1));
  const otherEnd = cellOf(rows, column, row + (y % 2 ? -1 : 1));
  return side === end && side !== otherEnd && end !== otherSide ? end : cellOf(rows, column, row);
}

const HALF = 13;

function living(rows: string[], colors: Record<string, Color>, bubble = false): Pixels {
  const [width, height] = [rows[0]!.length * 2, rows.length * 2];
  const picture = new Pixels(HALF * 2 + 1, HALF * 2 + 1);
  if (bubble) for (let angle = 0; angle < TURN; angle += 0.04) picture.set(HALF + round(cos(angle) * 12), HALF + round(sin(angle) * 10), '#4fa8ff');
  return picture.paste(Pixels.drawn(width, height, (x, y) => colors[quarter(rows, x, y)]), HALF - width / 2, HALF - height / 2);
}

const victims = (): Pixels[] => [
  living(TREE, { 2: '#1b7a48', 3: '#54c860', 4: '#8a5230' }),
  living(TREE, { 2: '#54282a', 3: '#7c4434', 4: '#32161e' }),
  living(FISH, { 1: '#2f6bff', 2: '#7cc4ff', 3: '#ffffff' }, true),
  living(FISH, { 1: '#555a7c', 2: '#8b90b4', 3: '#ffffff' }, true),
  living(CREATURE, { 1: '#ffb8d8', 3: '#2a0c30' }),
  living(CREATURE, { 1: '#8b90b4', 3: '#000000' }),
];

const BEAM_LENGTH = 84;
const BEAM_FRAMES = 8;

const beams = (): Pixels[] => Array.from({ length: BEAM_FRAMES }, (_beam, frame) => Pixels.drawn(35, BEAM_LENGTH, (x, y) => {
  const reach = 3 + y / 72 * 14;
  const across = abs(x - 17);
  if (across > reach || 0.34 + 0.28 * sin(y * 0.5 + frame / BEAM_FRAMES * TURN) <= dither(x, y)) return undefined;
  return across > reach - 1.5 ? '#3fe070' : '#a8ffb0';
}));

const GROUND_HEIGHT = 263;
const GROUND_FADE = 60;
const RELIEF = wrappingTexture(4);

function soil(x: number, depth: number): Color {
  if (random(x) < 0.3 && floor(5 + random(x + 9) * 14) === depth) return '#160a14';
  return depth < 9 ? '#54282a' : '#32161e';
}

const grounds = (): Pixels[] => ['#54c860', '#7c4434'].map((grass) => Pixels.drawn(176, GROUND_HEIGHT, (x, y) => {
  const surface = 3 + round((x - 88) ** 2 / (176 * 3.2) + (RELIEF(x * 2, 8) - 0.5) * 5);
  if (y < surface || limited((GROUND_HEIGHT - y) / GROUND_FADE) <= dither(x, y)) return undefined;
  return y - surface < 2 ? grass : soil(x, y - surface);
}));

export const storyVictims = (): Record<string, Pixels[]> => ({ panel: panels(), victim: victims(), beam: beams(), ground: grounds() });
