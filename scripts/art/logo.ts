import { glowAround } from './glow.ts';
import { mixed, Pixels, type Color } from './pixels.ts';
import { shapeRows } from './shapes.ts';
import { columnSlices, rowSlices, shineFrames } from './slices.ts';
import { SPACE } from './space.ts';

const BORDER = 6;
const SWOOSH_START = 4;
const SWOOSH_END = 151;
const SWOOSH_COLORS = ['#2a36ff', '#4a3cf0', '#8030d6', '#c42482', '#e8223c', '#ff3c28'];
const SWOOSH_SHADOW = '#120e46';
const SWOOSH_PATH = [[4, 46], [14, 49], [26, 53], [40, 57], [56, 59], [80, 60], [96, 61], [112, 62.6], [150, 63], [170, 63]] as const;
const LETTER_EDGE = '#080828';
const NEAR_DEPTH = '#382cbe';
const FAR_DEPTH = '#1e1478';
const DOT_OF_THE_I = '#3c78ff';
export const LOGO_GLOW_REACH = 20;

const rows = shapeRows('logo');
const [WIDTH, HEIGHT] = [rows[0]!.length, rows.length];
const isMetal = (x: number, y: number) => rows[y]?.[x] === '#';
const isLetter = (x: number, y: number) => isMetal(x, y) || rows[y]?.[x] === 'b';
const nearLetter = (x: number, y: number) => [-1, 0, 1].some((stepY) => [-1, 0, 1].some((stepX) => isLetter(x + stepX, y + stepY)));

function swooshHeight(x: number): number {
  const next = Math.max(1, SWOOSH_PATH.findIndex(([end]) => x <= end));
  const [[startX, startY], [endX, endY]] = [SWOOSH_PATH[next - 1]!, SWOOSH_PATH[next]!];
  return startY + ((endY - startY) * (x - startX)) / (endX - startX);
}

function swooshThickness(progress: number): number {
  if (progress < 0.12 || progress > 0.93) return 1;
  return progress < 0.3 || progress > 0.8 ? 2 : 3;
}

function swoosh(): Pixels {
  const line = new Pixels(WIDTH, HEIGHT);
  for (let x = SWOOSH_START; x < SWOOSH_END; x++) {
    const progress = (x - SWOOSH_START) / (SWOOSH_END - 1 - SWOOSH_START);
    const [left, top, thickness] = [x + BORDER, Math.round(swooshHeight(x)) + BORDER, swooshThickness(progress)];
    const color = SWOOSH_COLORS[Math.min(5, Math.floor(progress * 6))]!;
    line.fill(left + 1, top + 1, 1, thickness + 1, SWOOSH_SHADOW);
    line.fill(left, top, 1, thickness, color);
    if (thickness > 1) line.set(left, top, mixed(color, '#ffffff', 0.45));
  }
  return line;
}

function metalColor(x: number, y: number): Color {
  const height = (y - BORDER) / 56;
  const checkered = (x + y) % 2 === 1;
  const bands: ReadonlyArray<readonly [number, Color]> = [
    [0.2, '#807aec'], [0.27, checkered ? '#807aec' : '#b0b0ff'], [0.42, '#d6daff'], [0.5, '#ffffff'], [0.56, checkered ? '#ffffff' : '#78beff'],
    [0.7, '#78beff'], [0.76, checkered ? '#78beff' : '#cdf0ff'], [Infinity, '#e8f8ff']];
  const color = bands.find(([limit]) => height < limit)![1];
  if (!isMetal(x, y - 1) || !isMetal(x - 1, y)) return '#ffffff';
  return isMetal(x, y + 1) ? color : mixed(color, '#3c32be', 0.55);
}

function depthColor(x: number, y: number): Color | undefined {
  const depth = [1, 2, 3, 4].find((distance) => nearLetter(x - distance, y - distance));
  if (depth === undefined) return undefined;
  return depth > 2 ? FAR_DEPTH : NEAR_DEPTH;
}

function letters(): Pixels {
  return Pixels.drawn(WIDTH, HEIGHT, (x, y) => {
    if (isMetal(x, y)) return metalColor(x, y);
    if (isLetter(x, y)) return DOT_OF_THE_I;
    return nearLetter(x, y) ? LETTER_EDGE : depthColor(x, y);
  });
}

export type Logo = { letters: Pixels; letterRows: Pixels[]; swoosh: Pixels; swooshColumns: Pixels[]; litColumns: Pixels[]; shine: Pixels[]; glow: Pixels };

export function logo(): Logo {
  const [title, line] = [letters(), swoosh()];
  const whole = new Pixels(WIDTH, HEIGHT).paste(line, 0, 0).paste(title, 0, 0);
  return {
    letters: title,
    letterRows: rowSlices(title, 4),
    swoosh: line,
    swooshColumns: columnSlices(line, 8),
    litColumns: columnSlices(line.recolored((color) => mixed(color, '#ffffff', 0.65)), 8),
    shine: shineFrames(title.kept(isMetal), 17, 14, [[0, 7], [10, 2]]),
    glow: glowAround(whole, { reach: LOGO_GLOW_REACH, radius: 6, strength: 0.62, color: '#3a34d8', over: SPACE }),
  };
}
