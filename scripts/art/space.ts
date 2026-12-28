import { sampled } from './fields.ts';
import { hash, noise } from './noise.ts';
import { NEIGHBOURS, Pixels, type Color } from './pixels.ts';
import { toneAt } from './tones.ts';

export const SPACE = '#04060d';

const ROCK = ['#1c0d24', '#3a1a34', '#5e2c3e', '#8a4640', '#b86c4c', '#e8a670'];
const LAVA = ['#a81c10', '#e8401a', '#ff8a22', '#ffd25a', '#fff4c0'];
const ROCK_OUTLINE = '#14081c';
const FIRE = ['#5a1420', '#a82420', '#e84a1c', '#ff8c22', '#ffc840', '#fff09a', '#ffffff'];
const SMOKE = ['#1c1a30', '#2e2a44', '#4a4460', '#6c6480'];

function rockColor(x: number, y: number, angle: number): Color | undefined {
  const [fromX, fromY] = [(x - 12) / 10, (y - 11) / 9.2];
  const turned = Math.atan2(fromY, fromX) - angle;
  const distance = Math.hypot(fromX, fromY) / (0.81 + 0.17 * noise(Math.cos(turned) * 1.6 + 5, Math.sin(turned) * 1.6 + 5, 3));
  if (distance > 1) return undefined;
  const bulge = Math.sqrt(1 - distance * distance);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [across, down] = [fromX * cos + fromY * sin, -fromX * sin + fromY * cos];
  const crack = Math.abs(noise(across * 2.3 + 20, down * 2.3 + 20, bulge * 2.3 + 4) - 0.5);
  if (crack < 0.045) return LAVA[Math.max(0, Math.min(4, Math.floor((1 - crack / 0.045) * 3 + bulge * 1.8)))];
  if (crack < 0.075) return ROCK[0];
  const bump = (noise(across * 3 + 9, down * 3 + 9, bulge * 3) - 0.5) * 0.9;
  return toneAt(ROCK, 0.42 + (-fromX * 0.45 - fromY * 0.62 + bulge * 0.5) * 0.5 + bump * 0.5);
}

export function meteor(turn: number): Pixels {
  const rock = sampled(24, 22, (x, y) => rockColor(x, y, turn * Math.PI * 2));
  return Pixels.drawn(rock.width, rock.height, (x, y) =>
    rock.at(x, y) ?? (NEIGHBOURS.some(([stepX, stepY]) => rock.at(x + stepX, y + stepY)) ? ROCK_OUTLINE : undefined));
}

const SHARDS = 7;

export function shatteredMeteor(frame: number): Pixels {
  return sampled(26, 24, (x, y) => {
    const [fromX, fromY] = [x - 13, y - 12];
    const shard = Math.floor(((Math.atan2(fromY, fromX) + Math.PI) / 6.284) * SHARDS);
    const angle = ((shard + 0.5) / SHARDS) * 6.284 - Math.PI;
    const reach = 3.2 + frame * 3.1;
    const [awayX, awayY] = [fromX - Math.cos(angle) * reach, fromY - Math.sin(angle) * reach];
    const size = (3.3 - frame * 0.7) * (0.7 + hash(shard, 3) * 0.5);
    const distance = Math.abs(awayX) + Math.abs(awayY);
    if (distance < size) {
      if (distance < size * 0.35 && frame < 2) return LAVA[3];
      return awayX + awayY < 0 ? ROCK[4] : ROCK[2];
    }
    const flash = Math.hypot(fromX, fromY);
    if (frame === 0 && flash < 6) return LAVA[4];
    return frame === 1 && flash < 3 ? LAVA[2] : undefined;
  });
}

const EXPLOSION_SPAN = 10.5;

export function explosion(frame: number): Pixels {
  const time = frame / EXPLOSION_SPAN;
  return sampled(52, 46, (x, y) => {
    const [fromX, fromY] = [x - 26, y - 23 + time * 2];
    const distance = Math.hypot(fromX, fromY * 1.1);
    const angle = Math.atan2(fromY, fromX);
    const edge = noise(Math.cos(angle) * 2 + 7, Math.sin(angle) * 2 + 7, frame * 0.35);
    const radius = (9 + 15 * Math.min(1, time * 2.2)) * (0.7 + edge * 0.55);
    if (distance > radius) return undefined;
    const billow = noise(x * 0.24, y * 0.24 + frame * 0.5, frame * 0.5);
    if (billow < (time - 0.42) * 1.75 + (distance / radius) * 0.12) return undefined;
    const heat = 1.25 - time * 1.55 - (distance / radius) * 0.75 + billow * 0.55;
    if (heat > 0.18) return toneAt(FIRE, heat);
    return toneAt(SMOKE, 0.9 - time * 0.7 + (billow - 0.5) * 0.7 - (fromX + fromY) * 0.012);
  });
}

const TILE = 60;
const TILE_STARS = 9;
const STAR_COLORS = ['#2c3060', '#5a5cc8', '#8f8fe0', '#dfe6ff'];

export function starTile(): Pixels {
  const tile = Pixels.drawn(TILE, TILE, () => SPACE);
  for (let star = 0; star < TILE_STARS; star++) {
    tile.set(Math.floor(hash(star, 11) * TILE), Math.floor(hash(star, 23) * TILE), STAR_COLORS[star % STAR_COLORS.length]);
  }
  return tile;
}

export const skyStars = (): Pixels[] => [
  ...['#2c2f58', '#5a5cc8', '#dfe6ff'].map((color) => Pixels.drawn(1, 1, () => color)),
  ...[[4, '#2c2f58'], [8, '#5a5cc8'], [12, '#dfe6ff']].map(([length, color]) => Pixels.drawn(Number(length), 1, () => String(color)))];
