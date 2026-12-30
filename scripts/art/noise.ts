export function hash(x: number, y: number, z = 0): number {
  let value = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1440662683);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

const smooth = (amount: number): number => amount * amount * (3 - 2 * amount);
const between = (from: number, to: number, amount: number): number => from + (to - from) * amount;

export function noise(x: number, y: number, z = 0): number {
  const [cellX, cellY, cellZ] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [acrossX, acrossY] = [smooth(x - cellX), smooth(y - cellY)];
  const layer = (depth: number) => between(
    between(hash(cellX, cellY, depth), hash(cellX + 1, cellY, depth), acrossX),
    between(hash(cellX, cellY + 1, depth), hash(cellX + 1, cellY + 1, depth), acrossX),
    acrossY,
  );
  return between(layer(cellZ), layer(cellZ + 1), smooth(z - cellZ));
}

export const wrapped = (value: number, size: number): number => ((value % size) + size) % size;

export const ramp = (from: number, to: number, value: number): number => Math.max(0, Math.min(1, (value - from) / (to - from)));
