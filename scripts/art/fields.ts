import { Pixels, type Color } from './pixels.ts';
import { mostFrequent } from './tones.ts';

export type Field = (x: number, y: number) => Color | undefined;

export function sampled(width: number, height: number, field: Field, samples = 3): Pixels {
  return Pixels.drawn(width, height, (x, y) => {
    const colors: Color[] = [];
    for (let row = 0; row < samples; row++) {
      for (let column = 0; column < samples; column++) {
        const color = field(x + (column + 0.5) / samples, y + (row + 0.5) / samples);
        if (color) colors.push(color);
      }
    }
    return colors.length >= samples * samples * 0.45 ? mostFrequent(colors) : undefined;
  });
}
