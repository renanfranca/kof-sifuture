import { sampled } from './fields.ts';
import { noise } from './noise.ts';
import type { Pixels } from './pixels.ts';
import { toneAt, type Tones } from './tones.ts';

const RED = ['#6a0a24', '#c0182c', '#ff4a34', '#ffb070', '#ffffff'];

type Bolt = { radius: number; frame: number; roughness: number; pointsLeft?: boolean };

function bolt(width: number, height: number, tones: Tones, { radius, frame, roughness, pointsLeft = false }: Bolt): Pixels {
  const head = width - radius;
  return sampled(width, height, (x, y) => {
    const along = pointsLeft ? width - x : x;
    const progress = along / width;
    const away = Math.abs(y - height / 2);
    const tail = radius * ((along / head) ** 1.5) * (1 + (noise(along * 0.5 + frame * 3, y * 0.7, frame) - 0.5) * roughness * (1 - progress));
    const reach = along > head ? Math.sqrt(Math.max(0, radius * radius - (along - head) ** 2)) : tail;
    return away > reach ? undefined : toneAt(tones, (1 - away / reach) * 0.75 + progress * 0.4 - 0.1);
  });
}

export const spine = (frame: number): Pixels => bolt(30, 8, RED, { radius: 2.3, frame, roughness: 0.7, pointsLeft: true });
