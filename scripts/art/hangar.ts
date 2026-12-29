import { Pixels } from './pixels.ts';

type PanelColors = { top: string; bottom: string; floor: string; back: string };

const WIDTH = 160;
const HEIGHT = 84;
const EDGE = 2;
const FLOOR = 64;
const LIT: PanelColors = { top: '#8f8fe0', bottom: '#1c22d8', back: '#0c0e2a', floor: '#20246a' };
const DARK: PanelColors = { top: '#23254a', bottom: '#15173a', back: '#070919', floor: '#10122e' };

export function hangarPanel(selected: boolean): Pixels {
  const colors = selected ? LIT : DARK;
  const panel = new Pixels(WIDTH + EDGE * 2, HEIGHT + EDGE * 2);
  panel.fill(EDGE, EDGE, WIDTH, HEIGHT, colors.back);
  for (let line = 0; line < 8; line++) panel.fill(EDGE, EDGE + Math.round(FLOOR + line * line * 0.33), WIDTH, 1, colors.floor);
  for (let line = -5; line < 6; line++) {
    for (let depth = 0; depth < HEIGHT - FLOOR; depth++) panel.set(EDGE + Math.round(WIDTH / 2 + line * (12 + depth * 1.1)), EDGE + FLOOR + depth, colors.floor);
  }
  panel.fill(EDGE + 52, EDGE + 70, 56, 3, '#02030a');
  panel.fill(EDGE, 0, WIDTH, EDGE, colors.top);
  panel.fill(EDGE, EDGE + HEIGHT, WIDTH, EDGE, colors.bottom);
  panel.fill(0, EDGE, EDGE, HEIGHT, colors.top);
  panel.fill(EDGE + WIDTH, EDGE, EDGE, HEIGHT, colors.bottom);
  return panel;
}

export const flash = (): Pixels => Pixels.drawn(200, 244, () => '#ffffff');

const TAKE_OFF_FLAME = ['#ffffff', '#9fe4ff', '#4f8cff'];

export function takeOffFlame(length: number): Pixels {
  const flame = new Pixels(length, 12);
  for (let behind = 0; behind < length; behind++) {
    const fade = behind / length;
    const height = Math.max(1, Math.round(5 * (1 - fade)));
    for (const nozzle of [3, 8]) flame.fill(length - 1 - behind, nozzle - (height >> 1), 1, height, TAKE_OFF_FLAME[fade < 0.3 ? 0 : fade < 0.6 ? 1 : 2]!);
  }
  return flame;
}
