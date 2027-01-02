import { NEIGHBOURS, Pixels, type Color } from './pixels.ts';
import { dither, limited, TURN } from './story-noise.ts';

const { abs, atan2, cos, floor, hypot, PI, round, sin } = Math;

const STEEL = ['#2a2c48', '#555a7c', '#8b90b4', '#c0c5de', '#f4f6ff'] as const;
const OUTLINE = '#0a0a24';
const SOCKET = '#06081a';

const steel = (brightness: number): Color => STEEL[limited(floor(brightness * 5), 0, 4)]!;

const fromCenter = (half: number, colorAt: (x: number, y: number) => Color | undefined): Pixels =>
  Pixels.drawn(half * 2 + 1, half * 2 + 1, (x, y) => colorAt(x - half, y - half));

const outlined = (picture: Pixels): Pixels => Pixels.drawn(picture.width, picture.height, (x, y) =>
  picture.at(x, y) ?? (NEIGHBOURS.some(([stepX, stepY]) => picture.at(x + stepX, y + stepY)) ? OUTLINE : undefined));

const EYE_RADII = Array.from({ length: 12 }, (_radius, index) => 17 + index);

function shellColor(x: number, y: number, radius: number): Color | undefined {
  const distance = hypot(x, y);
  if (distance > radius) return undefined;
  if (distance <= radius * 0.54) return SOCKET;
  if (distance <= radius * 0.62) return '#5a5cc8';
  const seam = abs((atan2(y, x) / TURN * 8 + 8) % 1 - 0.5) > 0.45;
  return seam ? '#181a34' : steel(limited(0.34 + (-x * 0.6 - y * 0.7) / radius * 0.8));
}

const shell = (radius: number): Pixels => outlined(fromCenter(30, (x, y) => shellColor(x, y, radius)));

type Iris = { radius: number; open: number; gazeX: number; gazeY: number; colors: readonly [Color, Color, Color] };

const BLUE = ['#1c3fd0', '#4fa8ff', '#e8fbff'] as const;
const GOLD = ['#a04c00', '#ffc44d', '#fff0a8'] as const;

function irisColor(x: number, y: number, { radius, open, gazeX, gazeY, colors }: Iris): Color | undefined {
  if (hypot(x, y) > radius || abs(y) > radius * open) return undefined;
  const distance = hypot(x - gazeX, y - gazeY);
  if (distance < radius * 0.22) return colors[2];
  if (distance < radius * 0.58) return colors[1];
  return 1 - distance / radius / 1.5 > dither(x, y) ? colors[0] : undefined;
}

function iris(look: Iris): Pixels {
  const picture = fromCenter(14, (x, y) => irisColor(x, y, look));
  if (look.open > 0.6) picture.fill(11, 10, 2, 2, '#ffffff');
  return picture;
}

const MONEY = ['.111.', '1.1..', '.111.', '..1.1', '.111.', '..1..'];

function moneyIris(radius: number): Pixels {
  const picture = fromCenter(14, (x, y) => irisColor(x, y, { radius, open: 1, gazeX: 0, gazeY: 0, colors: GOLD }));
  MONEY.forEach((row, y) => [...row].forEach((cell, x) => { if (cell === '1') picture.fill(10 + x * 2, 8 + y * 2, 2, 2, '#3a1c00'); }));
  return picture;
}

const gazes = (): Pixels[] => [-2, -1, 0, 1, 2].flatMap((gazeX) => [0, 1, 2].map((gazeY) => iris({ radius: 8.5, open: 1, gazeX, gazeY, colors: BLUE })));

const irises = (): Pixels[] => [
  ...[0.2, 0.45, 0.7, 1].map((open) => iris({ radius: 8.5, open, gazeX: 1, gazeY: 0, colors: BLUE })),
  ...gazes(),
  ...EYE_RADII.slice(1, 4).map((radius) => iris({ radius: radius / 2, open: 1, gazeX: 0, gazeY: 2, colors: GOLD })),
  ...EYE_RADII.slice(3).map((radius) => moneyIris(radius / 2)),
];

const ORBIT_FRAMES = 8;
const ORBIT_RADII = [17, 20, 23, 26];

function dashedOrbit(radius: number, dashes: number, turn: number, color: Color): Pixels {
  const picture = new Pixels(81, 81);
  for (let angle = 0; angle < TURN; angle += 0.9 / radius) {
    if (floor(angle / TURN * dashes * 2 + turn * 2 + 2) % 2 === 0) picture.set(40 + round(cos(angle) * radius), 40 + round(sin(angle) * radius * 0.42), color);
  }
  return picture;
}

const orbits = (reach: number, dashes: number, direction: number, color: Color): Pixels[] =>
  ORBIT_RADII.flatMap((radius) => Array.from({ length: ORBIT_FRAMES }, (_orbit, frame) => dashedOrbit(radius + reach, dashes, direction * frame / ORBIT_FRAMES, color)));

const SIGNAL_WIDTHS = 8;

const signals = (): Pixels[] => Array.from({ length: SIGNAL_WIDTHS }, (_width, width) => ['#5a5cc8', '#4fa8ff'].map((color) => {
  const picture = new Pixels(59, 59);
  for (let across = -1; across <= 1; across += 0.02) picture.set(29 + round(across * (5 + width * 3)), 29 + round(Math.sqrt(1 - across * across) * 4), color);
  return picture;
})).flat();

const DRILL_LIGHT = '#f4e6b8';
const DRILL_SHADE = '#967046';

function armColor(along: number, out: number): Color | undefined {
  if (abs(along) > 6 && abs(along) < 10 && abs(out) < 3.2) return abs(along) > 8.6 ? '#c83040' : steel(out < -1 ? 0.7 : 0.3);
  if (abs(abs(along) - 4) < 0.7 && out < -5 && out > -10) return out < -9 ? '#ffe27a' : STEEL[2];
  return undefined;
}

function minerColor(x: number, y: number, angle: number, frame: number): Color | undefined {
  const along = x * cos(angle) + y * sin(angle);
  const out = y * cos(angle) - x * sin(angle);
  if (hypot(along, out) < 6.9) return hypot(x, y + 0.3) < 3.8 ? '#080818' : steel(limited(0.35 + (-x * 0.6 - y * 0.7) / 8));
  if (out > 4 && out < 14 && abs(along) < (14.5 - out) * 0.48) return (floor(out + along * 0.6) - frame + 40) % 4 < 2 ? DRILL_LIGHT : DRILL_SHADE;
  return armColor(along, out);
}

const SPOTS = [0.15, 0.95, 1.75, 2.55, 3.5, 4.15, 5.28, 5.95];
const ANGLES = 24;

const DRILL_DOWN = 0;
const DRILL_LEFT = PI / 2;

const miners = (): Pixels[] => [...SPOTS.map((spot) => spot + PI / 2), DRILL_DOWN, DRILL_LEFT].flatMap((aim) => {
  const angle = round(aim / TURN * ANGLES) / ANGLES * TURN;
  return [0, 1, 2, 3].map((frame) => outlined(fromCenter(18, (x, y) => minerColor(x, y, angle, frame))));
});

const minerEye = ([glow, pupil]: readonly [Color, Color]): Pixels => fromCenter(2, (x, y) => {
  const distance = hypot(x, y + 0.3);
  if (distance < 1.3) return pupil;
  return distance < 2.5 ? glow : undefined;
});

const coins = (): Pixels[] => [5, 3, 1].map((width) => {
  const picture = new Pixels(7, 7);
  const left = floor((7 - width) / 2);
  picture.fill(left - 1, 1, width + 2, 5, '#5a2c00');
  picture.fill(left, 0, width, 7, '#5a2c00');
  picture.fill(left, 1, width, 5, '#ffc44d');
  if (width > 1) picture.fill(left, 1, 1, 4, '#fff6c0');
  return picture;
});

const DOT_COLORS = ['#fff0d0', '#5a5cc8', '#7cc4ff', '#c79bff', '#3a3cc0', '#ff4a4a', '#ff8a2a', '#8c1228', '#54c860', '#c4f08a', '#ffffff', '#d8483a', '#e8a038', '#62c4e8', '#54ff90', '#ffb8d8', '#4fa8ff'];

const dots = (): Pixels[] => DOT_COLORS.flatMap((color) => [1, 2].map((size) => Pixels.drawn(size, size, () => color)));

const galaxyCore = (edge: Color): Pixels => fromCenter(9, (x, y) => {
  const distance = hypot(x / 9, y / 6);
  if (distance >= 1 || (1 - distance) * 1.3 <= dither(x, y)) return undefined;
  return distance < 0.5 ? '#ffffff' : edge;
});

const ALARM_WIDTH = 9;
const ALARM_HEIGHT = 400;
const ALARM_FADE = 60;

const alarmLight = (fromEdge: number, y: number): number => (1 - fromEdge / ALARM_WIDTH) * limited((ALARM_HEIGHT - y) / ALARM_FADE);

const alarms = (): Pixels[] => [0, ALARM_WIDTH - 1].map((edge) =>
  Pixels.drawn(ALARM_WIDTH, ALARM_HEIGHT, (x, y) => (alarmLight(abs(x - edge), y) > dither(x, y) ? '#ff3040' : undefined)));

export const storyMachines = (): Record<string, Pixels[]> => ({
  eye: EYE_RADII.map(shell),
  iris: irises(),
  'orbit-near': orbits(9, 5, -1, '#5a5cc8'),
  'orbit-far': orbits(12, 9, 1, '#3a3cc0'),
  signal: signals(),
  miner: miners(),
  'miner-eye': ([['#3fe070', '#e8ffe0'], ['#ffb02a', '#fff6c0'], ['#ff3040', '#ffe0c0']] as const).map(minerEye),
  coin: coins(),
  dot: dots(),
  core: ['#ffe9b0', '#ff8a2a'].map(galaxyCore),
  alarm: alarms(),
});
