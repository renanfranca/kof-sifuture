import { Pixels, type Color } from './pixels.ts';
import { shapeRows } from './shapes.ts';
import { rowSlices, shineFrames } from './slices.ts';

const rows = shapeRows('kof-symbol');
const isFilled = (x: number, y: number) => rows[y]?.[x] === '#';

function fillColor(y: number): Color {
  const height = y / rows.length;
  if (height < 0.45) return '#dcdffa';
  return height < 0.6 ? '#8fd8ff' : '#c8f0ff';
}

export function kofSymbol(): Pixels {
  return Pixels.drawn(rows[0]!.length, rows.length, (x, y) => {
    if (!isFilled(x, y)) return undefined;
    if (!isFilled(x, y - 1)) return '#ffffff';
    return isFilled(x, y + 1) ? fillColor(y) : '#5a5cc8';
  });
}

export type KofOpening = { symbol: Pixels; symbolRows: Pixels[]; shine: Pixels[]; underline: Pixels[] };

export function kofOpening(): KofOpening {
  const symbol = kofSymbol();
  return {
    symbol,
    symbolRows: rowSlices(symbol, 4),
    shine: shineFrames(symbol, 10, 14, [[0, 6]]),
    underline: Array.from({ length: 8 }, (_frame, index) => new Pixels(80, 1).paste(line((index + 1) * 10), 40 - (index + 1) * 5, 0)),
  };
}

const line = (length: number): Pixels => Pixels.drawn(length, 1, () => '#5a5cc8');
