import { sampled } from './fields.ts';
import { hash, noise } from './noise.ts';
import { mixed, type Pixels } from './pixels.ts';
import { meteor } from './space.ts';
import { toneAt, type Tones } from './tones.ts';

const rock = meteor(0.1);
const SHARDS = Array.from({ length: 9 }, (_, i) => {
  const outer = i < 6, angle = outer ? i * 1.047 + 0.3 : (i - 6) * 2.094 + 0.8;
  return { x: Math.cos(angle) * (outer ? 7.5 : 3), y: Math.sin(angle) * (outer ? 7.5 : 3), angle, pace: outer ? 1 : 0.62 };
});
const shardOf = (x: number, y: number) => {
  let best = 0, near = 99, second = 99;
  SHARDS.forEach((s, i) => {
    const d = Math.hypot(x - s.x, y - s.y);
    if (d < near) { second = near; near = d; best = i; } else if (d < second) second = d;
  });
  return { best, crack: second - near };
};
export function starHeart(f: number, tones: Tones): Pixels {
  const t = f / 11, size = 64, half = size / 2;
  const away = f < 1 ? 0 : 1.5 + 23 * (1 - (1 - t) ** 1.8);
  const halo = f < 2 ? 0 : 9 + 14 * (1 - (1 - (f - 2) / 9) ** 2);
  return sampled(size, size, (x, y) => {
    const dx = x - half, dy = y - half, d = Math.hypot(dx, dy), angle = Math.atan2(dy, dx);
    const heart = f < 2 ? 0 : 11 * (1 - (f - 2) / 7);
    if (heart > 0) {
      const ray = Math.abs(dx) * Math.abs(dy);
      if (d < heart * 0.42) return tones[6];
      if (ray < heart * 0.55 && d < heart * 1.5) return d < heart * 0.8 ? tones[5] : tones[4];
      if (d < heart * 0.62) return tones[4];
    }
    if (f < 10) {
      for (let i = 0; i < SHARDS.length; i++) {
        const s = SHARDS[i]!, turn = (i % 2 ? 1 : -1) * t * 2.4;
        const [ox, oy] = [dx - s.x - Math.cos(s.angle) * away * s.pace, dy - s.y - Math.sin(s.angle) * away * s.pace];
        const shrink = 1 / Math.max(0.25, 1 - t * 0.6);
        const [rx, ry] = [(ox * Math.cos(turn) + oy * Math.sin(turn)) * shrink + s.x, (oy * Math.cos(turn) - ox * Math.sin(turn)) * shrink + s.y];
        const color = rock.at(Math.floor(rx + rock.width / 2), Math.floor(ry + rock.height / 2));
        if (!color) continue;
        const { best, crack } = shardOf(rx, ry);
        if (best !== i) continue;
        if (crack < (f === 0 ? 1.6 : 1.3)) return f < 2 ? tones[6] : f < 5 ? tones[4] : tones[2];
        return f === 0 ? mixed(color, tones[4]!, 0.25) : f < 5 ? color : mixed(color, '#1a0c1c', (f - 4) * 0.13);
      }
    }
    if (f === 1 && d < 13) return d < 8 ? tones[6] : tones[5];
    if (halo > 0) {
      const thin = (1.9 * (1 - (f - 2) / 10) + 0.35) * (0.62 + 0.62 * Math.cos((angle + 0.85) / 2) ** 2);
      const off = Math.abs(d - halo);
      const jewel = Math.hypot(dx - Math.cos(-0.85) * halo, dy - Math.sin(-0.85) * halo);
      const shine = 5.5 * (1 - (f - 2) / 9.5);
      if (jewel < shine * 0.5 || (Math.abs((dx - Math.cos(-0.85) * halo) * (dy - Math.sin(-0.85) * halo)) < 0.8 && jewel < shine * 1.35)) return tones[6];
      const broken = noise(Math.cos(angle) * 4 + 9, Math.sin(angle) * 4 + 9, 2) < (f - 5) * 0.12;
      if (off < thin && !broken) return toneAt(tones, 1.05 - t * 0.5 - off * 0.15 + 0.18 * Math.cos(angle + 0.85));
      if (d > halo && d < halo + 4 * (1 - t) && hash(Math.floor(angle * 9), 4) > 0.55 && !broken) return tones[2];
      const inner = halo - 4.5;
      if (f > 2 && f < 8 && Math.abs(d - inner) < 0.5 && (Math.floor(x) + Math.floor(y)) % 2 === 0) return tones[2];
    }
    for (let i = 0; i < 12; i++) {
      const g = i * 0.5236 + hash(i, 5), r = (8 + hash(i, 6) * 20) * (0.4 + t * 0.75);
      if (f > 4 && Math.abs(dx - Math.cos(g) * r) < 0.7 && Math.abs(dy - Math.sin(g) * r) < 0.7 && hash(i, f) > 0.3) return tones[i % 2 ? 5 : 3];
    }
    return undefined;
  });
}
