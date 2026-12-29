import { COMET_COLORS } from './comets.ts';
import { wrapped } from './noise.ts';
import { Pixels, type Color } from './pixels.ts';

export const REACTOR = { width: 96, height: 72 } as const;
const [LEFT, TOP, WIDTH, HEIGHT] = [18, 16, 60, 44];
const TUBE = { left: 5, top: 3, spacing: 7, width: 50, height: 5 } as const;

const LETTERS: Record<string, string> = {
  E: '##### ##... ##... ####. ##... ##... ##### ..... .....',
  s: '..... ..... .#### ##... .###. ...## ####. ..... .....',
  p: '..... ..... ####. ##.## ##.## ##.## ####. ##... ##...',
  e: '..... ..... .###. ##.## ##### ##... .#### ..... .....',
  c: '.... .... .### ##.. ##.. ##.. .### .... ....',
  i: '## .. ## ## ## ## ## .. ..',
  a: '..... ..... .###. ...## .#### ##.## .#### ..... .....',
  l: '## ## ## ## ## ## ## .. ..',
  F: '##### ##... ##... ####. ##... ##... ##... ..... .....',
  O: '.###. ##.## ##.## ##.## ##.## ##.## .###. ..... .....',
  G: '.#### ##... ##... ##.## ##.## ##.## .#### ..... .....',
  '!': '## ## ## ## .. ## ## .. ..',
};

function write(panel: Pixels, text: string, left: number, top: number, color: Color): void {
  let x = left;
  for (const letter of text) {
    const rows = LETTERS[letter]!.split(' ');
    rows.forEach((row, y) => [...row].forEach((cell, column) => { if (cell === '#') panel.set(x + column, top + y, color); }));
    x += rows[0]!.length + 1;
  }
}

type Look = { edges: readonly [Color, Color, Color, Color]; panel: Color; text: string; ink: Color };

const RESTING: Omit<Look, 'text' | 'ink'> = { edges: ['#5a5cc8', '#26284a', '#3a3cc0', '#30325a'], panel: '#0a0c1e' };
const LOOKS: readonly Look[] = [
  { ...RESTING, text: 'Especial', ink: '#8587b0' },
  { ...RESTING, text: 'FOGO!', ink: '#ffd27a' },
  { edges: ['#ffffff', '#ffe9c4', '#ffffff', '#ffffff'], panel: '#ffe9c4', text: 'FOGO!', ink: '#7a1408' },
  { edges: ['#ffd27a', '#b3131b', '#ff9a2e', '#e0521a'], panel: '#180a18', text: 'Especial', ink: '#ffffff' },
  { edges: ['#ff6a5a', '#7a0f18', '#c0202c', '#90141f'], panel: '#22060c', text: 'Especial', ink: '#ff8a7a' },
];
const TEXT_LEFT: Record<string, number> = { Especial: 11, 'FOGO!': 17 };

function body({ edges, panel, text, ink }: Look): Pixels {
  const picture = new Pixels(WIDTH + 6, HEIGHT + 6);
  picture.fill(3, 0, WIDTH, 3, edges[0]);
  picture.fill(3, HEIGHT + 3, WIDTH, 3, edges[1]);
  picture.fill(0, 3, 3, HEIGHT, edges[2]);
  picture.fill(WIDTH + 3, 3, 3, HEIGHT, edges[3]);
  picture.fill(3, 3, WIDTH, HEIGHT, panel);
  for (let tube = 0; tube < COMET_COLORS.length; tube++) {
    const [x, y] = [3 + TUBE.left, 3 + TUBE.top + tube * TUBE.spacing];
    picture.fill(x - 1, y - 1, TUBE.width + 2, TUBE.height + 2, '#2b2f55');
    picture.fill(x, y, TUBE.width, TUBE.height, '#04060d');
    picture.fill(x, y, TUBE.width, 1, '#3a3f5e');
  }
  write(picture, text, TEXT_LEFT[text]!, 32, ink);
  return picture;
}

export const reactorBodies = (): Pixels[] => LOOKS.map(body);

export const TUBE_STAGES = 10;

function tubeFill(color: number, length: number): Pixels {
  const tones = COMET_COLORS[color]!;
  const tube = new Pixels(TUBE.width, TUBE.height);
  tube.fill(0, 1, length, 3, tones[1]);
  tube.fill(Math.round(length * 0.25), 0, Math.round(length * 0.7), 5, tones[1]);
  tube.fill(Math.round(length * 0.35), 1, Math.round(length * 0.6), 3, tones[2]);
  tube.fill(Math.round(length * 0.6), 2, Math.round(length * 0.38), 1, '#ffffff');
  return tube;
}

function fillingTube(color: number, stage: number): Pixels {
  const length = Math.round((TUBE.width * (stage + 1)) / TUBE_STAGES);
  const tube = tubeFill(color, length);
  tube.fill(length - 2, 0, 2, TUBE.height, '#ffffff');
  return tube;
}

function liveTube(color: number, frame: number): Pixels {
  const tube = tubeFill(color, TUBE.width);
  const tones = COMET_COLORS[color]!;
  for (let streak = 0; streak < 4; streak++) tube.fill(Math.floor(wrapped(streak * 13 - frame * 12.5 + color * 5, TUBE.width)), (streak * 3 + color) % 5, 3, 1, tones[4]);
  const head = TUBE.width - 8 + [0, 1, 0, -1][frame]!;
  tube.fill(head, 0, 6, 5, tones[4]);
  tube.fill(head + 1, 1, 6, 3, '#ffffff');
  return tube;
}

const everyColor = (count: number, draw: (color: number, index: number) => Pixels): Pixels[] =>
  COMET_COLORS.flatMap((_tones, color) => Array.from({ length: count }, (_picture, index) => draw(color, index)));

export const fillingTubes = (): Pixels[] => everyColor(TUBE_STAGES, fillingTube);
export const liveTubes = (): Pixels[] => everyColor(4, liveTube);

export const reactorHalo = (): Pixels => Pixels.drawn(WIDTH + 16, HEIGHT + 16, (x, y) => (x < 3 || y < 3 || x >= WIDTH + 13 || y >= HEIGHT + 13 ? '#8468ff' : '#ff9a2e'));

export function glassBurst(frame: number): Pixels {
  const steps = frame * 2;
  const size = steps < 6 ? 3 : steps < 10 ? 2 : 1;
  const burst = new Pixels(REACTOR.width, REACTOR.height);
  for (let shard = 0; shard < 18; shard++) {
    const angle = shard * 0.35 + 0.2;
    const pace = 1.2 + ((shard * 7) % 5) * 0.55;
    const [x, y] = [LEFT + WIDTH / 2 + Math.cos(angle) * (14 + pace * steps * 1.6), TOP + 13 + Math.sin(angle) * (6 + pace * steps) + steps * steps * 0.08];
    burst.fill(Math.round(x), Math.round(y), size, size, shard % 4 ? ['#ffffff', '#bfe9ff', '#8fdcff'][shard % 3]! : COMET_COLORS[shard % 3]![2]);
  }
  return burst;
}

export function readyGlint(frame: number): Pixels {
  const start = frame * 14 + 2;
  const glint = Pixels.drawn(REACTOR.width, REACTOR.height, (x, y) => {
    if (x < LEFT || x >= LEFT + WIDTH || y < TOP || y >= TOP + HEIGHT) return undefined;
    const across = x - LEFT + ((y - TOP) >> 1) - start;
    return (across >= 0 && across < 6) || across === 9 || across === 10 ? '#ffffff' : undefined;
  });
  for (let ray = 0; ray < 16; ray++) {
    const angle = ray * 0.393;
    glint.fill(Math.round(LEFT + WIDTH / 2 + Math.cos(angle) * (30 + frame * 4)), Math.round(TOP + HEIGHT / 2 + Math.sin(angle) * (22 + frame * 3)), 2, 2, COMET_COLORS[ray % 3]![3]);
  }
  return glint;
}

export function refusal(frame: number): Pixels {
  const steps = frame * 2;
  const sparks = new Pixels(TUBE.width, 24);
  for (let tube = 0; tube < 3; tube++) {
    for (let x = 0; x < TUBE.width; x += 3) {
      if ((x + steps * 3 + tube * 5) % 11 < 7) sparks.fill(x, 4 + tube * 7 + Math.round(Math.sin(x * 1.7 + steps * 2.3 + tube) * 2), 3, 1, frame % 2 ? '#ff5a4a' : '#ffffff');
    }
  }
  return sparks;
}

export const DASHES = 7;

export function chargeDashes(charges: number): Pixels {
  const dashes = new Pixels(WIDTH, 3);
  if (charges === 0) dashes.fill(24, 0, 12, 1, '#5a5c8a');
  const shown = Math.min(DASHES, charges);
  const left = Math.round((WIDTH - shown * 8 + 3) / 2);
  for (let dash = 0; dash < shown; dash++) dashes.fill(left + dash * 8, 0, 5, 2, '#ffd27a');
  if (charges > DASHES) {
    dashes.fill(WIDTH - 3, 1, 3, 1, '#ffd27a');
    dashes.fill(WIDTH - 2, 0, 1, 3, '#ffd27a');
  }
  return dashes;
}
