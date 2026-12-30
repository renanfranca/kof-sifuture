import { hash } from './noise.ts';
import { Pixels, type Color } from './pixels.ts';

const EXHAUST = 9;
const DAMAGE_FRAMES = 4;

const FIRE = ['#fff4c0', '#ffd25a', '#ff8a22', '#e8401a'];
const DYING_FIRE = ['#ff8a22', '#a82420'];
const SMOKE = ['#6c6480', '#4a4460', '#3a3550'];
const SPARKS = ['#fff4c0', '#ffd25a', '#8fdcff'];
const FULL_FLAME = [8, 6, 9, 7];
const FAILING_FLAME = [4, 0, 2, 0];

function withExhaust(ship: Pixels): Pixels {
  return new Pixels(ship.width + EXHAUST, ship.height).paste(ship, EXHAUST, 0);
}

function flame(picture: Pixels, length: number, tones: readonly Color[]): void {
  for (let along = 0; along < length; along++) {
    const tone = tones[Math.min(tones.length - 1, Math.floor((along * tones.length) / length))]!;
    const thickness = along < length / 2 ? 3 : 1;
    picture.fill(EXHAUST + 1 - along, 8 - Math.floor(thickness / 2), 1, thickness, tone);
  }
}

function burning(ship: Pixels, frame: number): Pixels {
  const picture = withExhaust(ship);
  flame(picture, FULL_FLAME[frame]!, FIRE);
  return picture;
}

function failing(ship: Pixels, frame: number): Pixels {
  const picture = withExhaust(ship);
  flame(picture, FAILING_FLAME[frame]!, DYING_FIRE);
  if (FAILING_FLAME[frame] === 0) picture.fill(EXHAUST - 3 - frame, 6, 2, 2, SMOKE[2]!);
  return picture;
}

const intact = (x: number, y: number): boolean => y > 5 + (x % 3 === 0 ? 1 : 0) && y < 11 - (x % 4 === 1 ? 1 : 0);

function broken(ship: Pixels, frame: number): Pixels {
  const picture = withExhaust(ship.kept(intact));
  for (let puff = 0; puff < 4; puff++) {
    const age = (puff + frame / DAMAGE_FRAMES) % 4;
    const size = age < 2 ? 2 : 3;
    picture.fill(Math.round(EXHAUST + 3 - age * 3.4), Math.round(5 - age * 1.4), size, size, SMOKE[Math.min(2, Math.floor(age))]!);
  }
  for (let spark = 0; spark < 3; spark++) {
    picture.set(EXHAUST + 2 + Math.floor(hash(spark, frame + 3) * 14), 3 + Math.floor(hash(spark, frame + 17) * 9), SPARKS[spark]);
  }
  return picture;
}

export function damagedShips(ship: Pixels): Pixels[] {
  return [burning, failing, broken].flatMap((draw) => Array.from({ length: DAMAGE_FRAMES }, (_picture, frame) => draw(ship, frame)));
}
