import { mixed, Pixels, type Color } from './pixels.ts';
import { dither, eased, limited, random, settling, span, TEXTURE_HEIGHT, TEXTURE_WIDTH, TURN, wrappingTexture } from './story-noise.ts';

const { abs, asin, atan2, cos, floor, hypot, PI, round, sin, sqrt } = Math;

type Tones = readonly [Color, Color, Color, Color];
type Kind = { sea: Tones; land: Tones; halo: Color; level: number; banded?: true; cloudy?: true; ringed?: true };

const EARTH: Kind = { sea: ['#0a1250', '#1638b8', '#2f6bff', '#7cc4ff'], land: ['#0d3a34', '#1b7a48', '#54c860', '#c4f08a'], halo: '#2f6bff', level: 0.5, cloudy: true };
const MARS: Kind = { sea: ['#3a0c20', '#8a1f28', '#d8483a', '#ff9a62'], land: ['#2a0a20', '#64182c', '#a83238', '#e86c4a'], halo: '#d8483a', level: 0.52 };
const RINGED: Kind = { sea: ['#3c1e10', '#94501c', '#e8a038', '#ffe27a'], land: ['#50280f', '#b06a24', '#f0b850', '#fff0a8'], halo: '#e8a038', level: 0.5, banded: true, ringed: true };
const ICE: Kind = { sea: ['#0c2a58', '#2470b0', '#62c4e8', '#d8fbff'], land: ['#1c1e70', '#4a4cc8', '#9a98f4', '#e8e4ff'], halo: '#62c4e8', level: 0.5 };
const DEAD: Tones = ['#160a14', '#32161e', '#54282a', '#7c4434'];
const EMBER = '#ff8a2a';
const CLOUD = '#ffffff';
const CLOUD_SHADE = '#96a0dc';

const RELIEF = wrappingTexture(4);
const WEATHER = wrappingTexture(9);

const BITES = [{ angle: 0.9, size: 0.3 }, { angle: 2.6, size: 0.26 }, { angle: 4.1, size: 0.34 }, { angle: 5.4, size: 0.22 }] as const;
const RING_BANDS = [1.45, 1.6, 1.72] as const;
const HALO_WIDTH = 4;

export type PlanetLook = { radius: number; seconds: number; drained: number };
type Spot = { across: number; down: number; tone: number };

const bitten = (x: number, y: number, { radius, drained }: PlanetLook): boolean => drained > 0.55 && BITES.some(({ angle, size }, index) =>
  hypot(x - cos(angle) * radius * 1.02, y - sin(angle) * radius * 1.02) < radius * size * eased(span(drained, 0.55 + index * 0.08, 1)));

function spotAt(x: number, y: number, { radius, seconds }: PlanetLook): Spot {
  const [fromX, fromY] = [x / radius, y / radius];
  const depth = sqrt(limited(1 - fromX * fromX - fromY * fromY));
  const light = limited(0.16 + 0.95 * (-0.52 * fromX - 0.5 * fromY + 0.69 * depth));
  return {
    across: atan2(fromX, depth) / TURN * TEXTURE_WIDTH + seconds * 4,
    down: (asin(limited(fromY, -1, 1)) / PI + 0.5) * TEXTURE_HEIGHT,
    tone: limited(floor(light * 3.6 + (dither(x, y) - 0.5) * 0.7), 0, 3),
  };
}

function livingColor(kind: Kind, { across, down, tone }: Spot, seconds: number): Color {
  const relief = RELIEF(across, down);
  if (kind.cloudy && tone > 0 && WEATHER(across * 1.15 + seconds * 2, down) > 0.66) return tone > 1 ? CLOUD : CLOUD_SHADE;
  const land = kind.banded ? sin(down * 0.55 + relief * 5) > 0 : relief > kind.level;
  return (land ? kind.land : kind.sea)[tone]!;
}

function groundColor(kind: Kind, x: number, y: number, look: PlanetLook): Color {
  const spot = spotAt(x, y, look);
  const relief = RELIEF(spot.across, spot.down);
  const exhausted = WEATHER(spot.across + 31, spot.down) * 0.55 + 0.28 + relief * 0.1 < look.drained * 1.02;
  if (!exhausted) return livingColor(kind, spot, look.seconds);
  return look.drained > 0.25 && abs(relief - 0.5) < 0.022 ? EMBER : DEAD[spot.tone]!;
}

function planetColor(kind: Kind, x: number, y: number, look: PlanetLook): Color | undefined {
  const distance = hypot(x, y);
  if (distance >= look.radius + HALO_WIDTH || bitten(x, y, look)) return undefined;
  if (distance > look.radius) return (1 - (distance - look.radius) / HALO_WIDTH) * 0.8 * (1 - look.drained) > dither(x, y) ? kind.halo : undefined;
  const color = groundColor(kind, x, y, look);
  return distance > look.radius - 1 ? mixed(color, '#000000', 0.45) : color;
}

function ring(picture: Pixels, half: number, { radius, drained }: PlanetLook, front: boolean): void {
  for (let angle = 0; angle < TURN; angle += 0.02) {
    if ((sin(angle) > 0) !== front) continue;
    for (const band of RING_BANDS) {
      if (random(floor(angle * 18) + band * 9) < drained * 0.75) continue;
      const reach = radius * band;
      const dusty = drained > 0.6 ? '#7c4434' : '#c8843a';
      picture.set(half + round(cos(angle) * reach), half + round(sin(angle) * reach * 0.24 + cos(angle) * reach * 0.16), band === 1.6 ? '#fff0a8' : dusty);
    }
  }
}

function planet(kind: Kind, half: number, look: PlanetLook): Pixels {
  const picture = new Pixels(half * 2 + 1, half * 2 + 1);
  if (kind.ringed) ring(picture, half, look, false);
  picture.paste(Pixels.drawn(picture.width, picture.height, (x, y) => planetColor(kind, x - half, y - half, look)), 0, 0);
  if (kind.ringed) ring(picture, half, look, true);
  return picture;
}

const EARTH_RADIUS = 32;
const TURNING = 0.25;

const film = (kind: Kind, half: number, count: number, lookAt: (frame: number) => PlanetLook): Pixels[] =>
  Array.from({ length: count }, (_picture, frame) => planet(kind, half, lookAt(frame)));

const earth = (count: number, start: number, drained: (seconds: number) => number): Pixels[] =>
  film(EARTH, 36, count, (frame) => ({ radius: EARTH_RADIUS, seconds: start + frame * TURNING, drained: drained(frame * TURNING) }));

const drainedFrom = (start: number) => (seconds: number): number => eased((seconds - start) / 1.5);

function visited(kind: Kind, [half, radius]: readonly [number, number], count: number, arrival: number): Pixels[] {
  const drained = drainedFrom(1.1);
  return film(kind, half, count, (frame) => ({ radius, seconds: 25 + arrival + frame * TURNING, drained: drained(frame * TURNING) }));
}

function halves(): Pixels[] {
  const whole = planet(EARTH, 36, { radius: EARTH_RADIUS, seconds: 30, drained: 1 });
  const crack = (y: number) => 36 + round(sin(y * 1.3) * 2 + sin(y * 0.5) * 3);
  return [0, 1].map((side) => Pixels.drawn(whole.width, whole.height, (x, y) => {
    const fromCrack = side === 0 ? crack(y) - 1 - x : x - crack(y);
    if (fromCrack < 0) return undefined;
    return fromCrack === 0 && y % 3 !== 0 && whole.at(x, y) ? '#ffc44d' : whole.at(x, y);
  }));
}

export const storyPlanets = (): Record<string, Pixels[]> => ({
  'earth-born': film(EARTH, 36, 18, (frame) => ({ radius: EARTH_RADIUS * settling((frame + 1) * 0.06 / 1.1), seconds: 10 + frame * 0.06, drained: 0 })),
  earth: earth(20, 10, () => 0),
  'earth-drying': earth(20, 15, (seconds) => eased(span(seconds, 1.2, 4.8))),
  'earth-dead': earth(18, 20, () => 1),
  'earth-half': halves(),
  mars: visited(MARS, [27, 23], 15, 0),
  ringed: visited(RINGED, [41, 23], 14, 2.5),
  ice: visited(ICE, [31, 27], 11, 4.75),
  'ice-gone': film(ICE, 31, 6, (frame) => ({ radius: 27 * (1 - eased(frame * 0.15 / 0.9)), seconds: 32 + frame * 0.15, drained: 1 })),
});

