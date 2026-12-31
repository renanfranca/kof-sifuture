import { fighter } from './fighters.ts';
import { glyph } from './hud.ts';
import { mixed, Pixels } from './pixels.ts';

const TONES = ['#c79bff', '#ffc44d', '#7cc4ff', '#62e6a6', '#ff7ab8'] as const;
const QUIET = '#8b93b8';
const LOOKS = [...TONES, QUIET];

const SMALL_DIGITS = [
  '### #.# #.# #.# ###',
  '.#. ##. .#. .#. ###',
  '### ..# ### #.. ###',
  '### ..# .## ..# ###',
  '#.# #.# ### ..# ..#',
  '### #.. ### ..# ###',
  '### #.. ### #.# ###',
  '### ..# ..# .#. .#.',
  '### #.# ### #.# ###',
  '### #.# ### ..# ###'];

export function rivalShips(): Pixels[] {
  const ship = fighter('heavy', { scale: 0.36, width: 18, height: 9 });
  return LOOKS.map((look) => ship.recolored((color) => mixed(color, look, 0.7)));
}

export const rivalDots = (): Pixels[] => LOOKS.map((look) => Pixels.drawn(2, 1, () => look));
export const smallDigits = (): Pixels[] => SMALL_DIGITS.map((shape) => glyph(shape));
