import { crc32, deflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const PALETTE_COLOR = 3;
const DEPTHS = [1, 2, 4, 8];

function chunk(type: string, data: Buffer): Buffer {
  const named = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const size = Buffer.alloc(4);
  const check = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  check.writeUInt32BE(crc32(named));
  return Buffer.concat([size, named, check]);
}

function header(width: number, height: number, depth: number): Buffer {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data.set([depth, PALETTE_COLOR], 8);
  return data;
}

function packedRow(entries: number[], depth: number): Buffer {
  const row = Buffer.alloc(1 + Math.ceil((entries.length * depth) / 8));
  entries.forEach((entry, x) => {
    const bit = x * depth;
    row[1 + (bit >> 3)]! |= entry << (8 - depth - (bit & 7));
  });
  return row;
}

const depthFor = (colors: number): number => {
  const depth = DEPTHS.find((bits) => 2 ** bits >= colors);
  if (depth === undefined) throw new RangeError(`a picture has ${colors} colors; an indexed PNG holds 256`);
  return depth;
};

export function indexedPng(width: number, height: number, colorAt: (x: number, y: number) => readonly [number, number, number] | undefined): Buffer {
  const palette = new Map<string, number>([['none', 0]]);
  const colors: number[][] = [[0, 0, 0]];
  const entryOf = (color: readonly [number, number, number] | undefined): number => {
    const key = color?.join() ?? 'none';
    const known = palette.get(key);
    if (known !== undefined) return known;
    palette.set(key, colors.length);
    return colors.push([...color!]) - 1;
  };
  const rows = Array.from({ length: height }, (_row, y) => Array.from({ length: width }, (_cell, x) => entryOf(colorAt(x, y))));
  const depth = depthFor(colors.length);
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header(width, height, depth)),
    chunk('PLTE', Buffer.from(colors.flat())),
    chunk('tRNS', Buffer.from([0])),
    chunk('IDAT', deflateSync(Buffer.concat(rows.map((row) => packedRow(row, depth))), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
