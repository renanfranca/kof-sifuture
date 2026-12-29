import { SPARK_TONES } from './palettes.ts';
import { Pixels, type Color } from './pixels.ts';

const SHADES = [6, 4, 3, 2] as const;
const DOT_SIZES = [1, 2, 4] as const;

export const dots = (): Pixels[] => SPARK_TONES.flatMap((tones) => SHADES.flatMap((shade) => DOT_SIZES.map((size) => Pixels.drawn(size, size, () => tones[shade]!))));

const CHUNK_COLORS: ReadonlyArray<readonly [Color, Color]> = [
  ['#dbe1f4', '#7e86ae'], ['#fff6d8', '#d8c48c'], ['#ff6a5e', '#b3203c'], ['#5a5cc8', '#2c2f78']];
const TUMBLE = [[4, 3], [3, 3], [1, 4], [3, 2]] as const;

export const chunks = (): Pixels[] => CHUNK_COLORS.flatMap(([face, edge]) => TUMBLE.map(([width, height]) => {
  const chunk = new Pixels(width, height);
  chunk.fill(0, 0, width, height, face);
  chunk.fill(0, height - 1, width, 1, edge);
  return chunk;
}));
