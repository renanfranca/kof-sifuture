import { Pixels, type Color } from './pixels.ts';

const HAND = [
  '....##.......',
  '...#oo#......',
  '...#oo#......',
  '...#oo#......',
  '...#oo###....',
  '...#oo#oo##..',
  '.###oo#oo#o#.',
  '#oo#ooooooo##',
  '#oooooooooos#',
  '.#ooooooooos#',
  '..#ooooooos#.',
  '..#ssssssss#.',
  '...########..'];
const HAND_COLORS: Record<string, Color> = { '#': '#5a5cc8', o: '#eef2ff', s: '#a9acd6' };

const drawn = (rows: readonly string[], colors: Record<string, Color>): Pixels =>
  Pixels.drawn(rows[0]!.length, rows.length, (x, y) => colors[rows[y]![x]!]);

export const pointingHand = (): Pixels => drawn(HAND, HAND_COLORS);

export function pauseBars(): Pixels {
  const bars = new Pixels(11, 11);
  for (const left of [0, 7]) {
    bars.fill(left, 0, 4, 11, '#dfe6ff');
    bars.fill(left + 3, 1, 1, 10, '#8f8fe0');
    bars.fill(left, 10, 4, 1, '#5a5cc8');
  }
  return bars;
}

export const nightShade = (): Pixels => Pixels.drawn(176, 220, () => '#04060d');

const MEDAL = [
  '...####...',
  '.##llll##.',
  '.#lmmmmm#.',
  '#lmmmmmmd#',
  '#lmmmmmmd#',
  '#lmmmmmmd#',
  '#mmmmmmmd#',
  '.#mmmmmd#.',
  '.##dddd##.',
  '...####...'];
const MEDAL_METALS: ReadonlyArray<Record<string, Color>> = [
  { '#': '#8a4a08', l: '#fff6c0', m: '#ffcb3d', d: '#e08a18' },
  { '#': '#4c5478', l: '#ffffff', m: '#c6cfe8', d: '#8b95b8' },
  { '#': '#5a2210', l: '#ffd0a0', m: '#dc8446', d: '#a4542a' },
];

export const medals = (): Pixels[] => MEDAL_METALS.map((metal) => drawn(MEDAL, metal));
