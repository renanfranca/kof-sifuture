import { Pixels, type Color } from './pixels.ts';
import { shapeRows } from './shapes.ts';

type Line = { left: number; top: number; baseline: number; cell: number; color: Color; tint: number };

const SMALL = { baseline: 21, cell: 1.5 } as const;
const LINES: readonly Line[] = [
  { left: 60, top: 76, ...SMALL, color: '#ffffff', tint: 0 },
  { left: 41, top: 108, baseline: 43, cell: 3, color: '#ffffff', tint: 0 },
  { left: 135, top: 186, ...SMALL, color: '#ffffff', tint: 0 },
  { left: 13, top: 218, ...SMALL, color: '#5fb0ff', tint: 1 },
  { left: 55, top: 256, ...SMALL, color: '#a8dcff', tint: 2 },
  { left: 31, top: 294, ...SMALL, color: '#5fb0ff', tint: 1 },
];
const TINTS = ['#ffffff', '#5fb0ff', '#a8dcff'] as const;

const ROWS = 20;
const BASELINE_ROW = 16;
const PIXELS_PER_CSS = 2;
const SIZES = [[4, 2], [2, 4], [3, 2], [2, 3], [2, 2], [4, 1], [1, 4], [3, 1], [1, 3], [2, 1], [1, 2], [1, 1]] as const;

type Cut = { x: number; y: number; width: number; height: number };

const shownAt = (grid: boolean[][], { x, y, width, height }: Cut): boolean =>
  grid.slice(y, y + height).filter((row) => row.slice(x, x + width).filter(Boolean).length === width).length === height;

function cuts(rows: string[]): Cut[] {
  const grid = rows.map((row) => [...row].map((cell) => cell === '#'));
  return grid.flatMap((row, y) => row.flatMap((_cell, x) => {
    const fitting = SIZES.map(([width, height]) => ({ x, y, width, height })).find((cut) => shownAt(grid, cut));
    if (!fitting) return [];
    grid.slice(y, y + fitting.height).forEach((covered) => covered.fill(false, x, x + fitting.width));
    return [fitting];
  }));
}

type Shape = { width: number; height: number; color: Color };
type Piece = { x: number; y: number; shape: Shape };

const keyOf = ({ width, height, color }: Shape): string => `${color} ${width} ${height}`;

function piecesOf({ left, top, baseline, cell, color }: Line, rows: string[]): Piece[] {
  const pixels = cell * PIXELS_PER_CSS;
  return cuts(rows).map(({ x, y, width, height }) => ({
    x: left * PIXELS_PER_CSS + x * pixels,
    y: (top + baseline) * PIXELS_PER_CSS + (y - BASELINE_ROW) * pixels,
    shape: { width: width * pixels, height: height * pixels, color },
  }));
}

function creditLines(): Array<{ tint: number; pieces: Piece[] }> {
  const rows = shapeRows('credits');
  return LINES.map((line, index) => ({ tint: line.tint, pieces: piecesOf(line, rows.slice(index * (ROWS + 1), index * (ROWS + 1) + ROWS)) }));
}

const CREDITS = creditLines();
const SHAPES = new Map(CREDITS.flatMap(({ pieces }) => pieces.map(({ shape }) => [keyOf(shape), shape] as const)));
const SHAPE_ORDER = [...SHAPES.keys()].sort();

export const letterPieces = (): Pixels[] => SHAPE_ORDER.map((key) => {
  const { width, height, color } = SHAPES.get(key)!;
  return Pixels.drawn(width, height, () => color);
});

export const letterStreaks = (): Pixels[] => TINTS.map((color) => Pixels.drawn(3, 1, () => color));

const PER_ROW = 24;

const numbersOf = (pieces: Piece[]): string[] => Array.from({ length: Math.ceil(pieces.length / PER_ROW) }, (_row, index) =>
  `        ${pieces.slice(index * PER_ROW, (index + 1) * PER_ROW).map(({ x, y, shape }) => `${x}, ${y}, ${SHAPE_ORDER.indexOf(keyOf(shape))}`).join(', ')}`);

const lineFunction = ({ tint, pieces }: { tint: number; pieces: Piece[] }, index: number): string =>
  `CreditLine creditLine${index}() {\n    return CreditLine(${tint}, listOf(\n${numbersOf(pieces).join(',\n')}))\n}\n`;

export const lettersSource = (): string => [
  'package sifuture\n',
  'record CreditLine(Int tint, List<Int> pieces)\n',
  `List<CreditLine> creditLines() { return listOf(${CREDITS.map((_line, index) => `creditLine${index}()`).join(', ')}) }\n`,
  ...CREDITS.map(lineFunction),
].join('\n');
