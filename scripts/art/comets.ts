import { hash, wrapped } from './noise.ts';
import { mixed, Pixels } from './pixels.ts';

export const COMET_COLORS = [
  ['#7c1a10', '#d8400f', '#ff8420', '#ffc04a', '#fff0a8', '#ffffff'],
  ['#0b357c', '#1468d4', '#30aefc', '#84e4ff', '#dcfaff', '#ffffff'],
  ['#2c1290', '#5230e4', '#8468ff', '#b8a8ff', '#e6e0ff', '#ffffff'],
] as const;

const WIDTH = 320;
const HEIGHT = 34;
const TIP = 318;
const HEAD_START = 200;
const GAP = -1;

function headTone(x: number, below: boolean, away: number): number | undefined {
  const front = TIP - away * away * 0.17;
  if (x > front) return GAP;
  const length = (17 - away) * 4.2 + hash(Math.floor(away), below ? 5 : 9) * 15;
  const behind = front - x;
  if (away < 16.5 && behind < length && away > 6) {
    if (behind < 2) return 4;
    if (behind < 5) return 3;
    if (wrapped(behind + away * 2, 13) < 2.4 && away > 9) return GAP;
    if (behind < length * 0.45) return 2;
    return behind < length * 0.75 ? 1 : 0;
  }
  const swell = Math.max(0, 1 - Math.abs(x - 300) / 22);
  if (away < 3.4 + swell * 4.4) return 5;
  if (away < 4.8 + swell * 4) return 4;
  return x > 270 && away < 8.6 ? 3 : undefined;
}

function tailTone(x: number, below: boolean, away: number, frame: number): number | undefined {
  const shift = frame * 5;
  if (x < away * 6.5 + hash(Math.floor(away), below ? 1 : 2) * 16) return undefined;
  const pulsing = wrapped(x + away * 1.6 - shift * 2, 80) < 9;
  const core = away - (pulsing ? 1.3 : 0);
  const limits = [3.4, 4.6, 6, 7.4];
  const band = limits.findIndex((limit) => core < limit);
  if (band >= 0) return 5 - band;
  if (core < 8.8) return pulsing ? 2 : 1;
  const row = Math.floor(away);
  const streak = row >= 10 && row <= 14 && x > 40 && wrapped(x + shift * 2 + hash(row, below ? 3 : 4) * 80, 80) < 20 - row;
  if (!streak) return undefined;
  return row < 12 ? 2 : 1;
}

export function comet(color: number, frame: number): Pixels {
  const tones = COMET_COLORS[color]!;
  return Pixels.drawn(WIDTH, HEIGHT, (column, row) => {
    const [x, y] = [column + 0.5, row + 0.5 - HEIGHT / 2];
    const away = Math.abs(y);
    const head = x > HEAD_START ? headTone(x, y > 0, away) : undefined;
    const tone = head ?? tailTone(x, y > 0, away, frame);
    return tone === undefined || tone === GAP ? undefined : tones[tone];
  });
}

const BRIGHTER = [0, 0.4, 0.72] as const;

export const cometStruck = (color: number, brightness: number): Pixels => comet(color, 0).recolored((current) => mixed(current, '#ffffff', BRIGHTER[brightness]!));
