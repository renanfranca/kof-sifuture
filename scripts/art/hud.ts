import { Pixels } from './pixels.ts';

const DIGITS = [
  '..####.. .##..##. ###..### ###..### ###..### ###..### ###..### .##..##. ..####..',
  '..### ##### ..### ..### ..### ..### ..### ..### #####',
  '.#####. ##..### #...### ....### ...###. ..##... .##...# ####### #######',
  '.#####. ##..### ....### ..####. ....### ....### #...### ##..### .#####.',
  '....###. ...####. ..#.###. .#..###. #...###. ######## ....###. ....###. ...#####',
  '####### ######. ##..... ######. ##..### ....### #...### ##..### .#####.',
  '..####. .##...# ###.... ######. ###.### ###.### ###.### .##.##. ..###..',
  '####### ####### #....## ....##. ...###. ...###. ..###.. ..###.. ..###..',
  '.#####. ##..### ###.### .#####. #.##### ##..### ##...## ##..### .#####.',
  '..###.. .##.##. ###.### ###.### ###.### .###### ....### #..###. .####..'];
const TIMES = '....... ....... ##...## .##.##. ..###.. ..###.. .##.##. ##...## .......';
const OUTLINE = '#0a0a34';

type Ink = readonly [string, string, string];
const WHITE: Ink = ['#ffffff', '#cfd0ff', '#9a9ae8'];
const SCORE_INKS: readonly Ink[] = [['#f0ffe0', '#b4ffa0', '#56ec62'], ['#fffbd8', '#ffe45c', '#ffa81c'], ['#ffb0a0', '#ff5040', '#d01c24']];

export function glyph(shape: string, ink = WHITE): Pixels {
  const rows = shape.split(' ');
  const filled = (x: number, y: number) => rows[y]?.[x] === '#';
  return Pixels.drawn(rows[0]!.length + 2, rows.length + 2, (column, row) => {
    const [x, y] = [column - 1, row - 1];
    if (filled(x, y)) return y < 6 ? ink[0] : y < 8 ? ink[1] : ink[2];
    return [-1, 0, 1].some((stepY) => [-1, 0, 1].some((stepX) => filled(x + stepX, y + stepY))) ? OUTLINE : undefined;
  });
}

export const digits = (): Pixels[] => DIGITS.map((shape) => glyph(shape));
export const scoreDigits = (): Pixels[] => SCORE_INKS.flatMap((ink) => DIGITS.map((shape) => glyph(shape, ink)));
export const scoreShines = (): Pixels[] => ['#ffe45c', '#56ec62', '#ffe45c', '#ff5040'].map((shade) => Pixels.drawn(40, 1, () => shade));
export const timesSign = (): Pixels => glyph(TIMES);

const ENERGY_PERIOD = 46;
const PULSE = 8;

export const trackEnergy = (): Pixels => Pixels.drawn(ENERGY_PERIOD * 5, 3, (x, y) => {
  if (x % ENERGY_PERIOD < PULSE) return '#ffffff';
  return y === 1 ? '#dffaff' : '#3fb4e8';
});

export const trackRest = (): Pixels => Pixels.drawn(176, 3, (x, y) => (y === 1 && x % 4 < 2 ? '#23405e' : '#04060d'));

export function trackStart(): Pixels {
  const cap = Pixels.drawn(8, 15, () => '#04060d');
  cap.fill(0, 0, 3, 15, '#8fe6ff');
  cap.fill(3, 1, 2, 13, '#46a8f0');
  cap.fill(5, 3, 1, 9, '#2368c8');
  return cap;
}
