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

function glyph(shape: string): Pixels {
  const rows = shape.split(' ');
  const filled = (x: number, y: number) => rows[y]?.[x] === '#';
  return Pixels.drawn(rows[0]!.length + 2, rows.length + 2, (column, row) => {
    const [x, y] = [column - 1, row - 1];
    if (filled(x, y)) return y < 6 ? '#ffffff' : y < 8 ? '#cfd0ff' : '#9a9ae8';
    return [-1, 0, 1].some((stepY) => [-1, 0, 1].some((stepX) => filled(x + stepX, y + stepY))) ? OUTLINE : undefined;
  });
}

export const digits = (): Pixels[] => DIGITS.map(glyph);
export const timesSign = (): Pixels => glyph(TIMES);

export const trackTile = (): Pixels => Pixels.drawn(18, 2, (x) => (x % 4 < 2 ? '#23405e' : undefined));

export function trackStart(): Pixels {
  const cap = new Pixels(8, 16);
  cap.fill(0, 0, 3, 15, '#8fe6ff');
  cap.fill(3, 1, 2, 13, '#46a8f0');
  cap.fill(5, 3, 1, 9, '#2368c8');
  return cap;
}
