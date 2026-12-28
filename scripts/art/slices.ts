import type { Pixels } from './pixels.ts';

export function rowSlices(picture: Pixels, height: number): Pixels[] {
  return Array.from({ length: Math.ceil(picture.height / height) }, (_slice, index) => picture.kept((_x, y) => Math.floor(y / height) === index));
}

export function columnSlices(picture: Pixels, width: number): Pixels[] {
  return Array.from({ length: Math.ceil(picture.width / width) }, (_slice, index) => picture.kept((x) => Math.floor(x / width) === index));
}

export function shineFrames(shiny: Pixels, frames: number, pixelsPerFrame: number, stripes: ReadonlyArray<readonly [number, number]>): Pixels[] {
  return Array.from({ length: frames }, (_frame, index) => shiny.kept((x, y) => {
    const fromEdge = x - index * pixelsPerFrame + y;
    return stripes.some(([start, width]) => fromEdge >= start && fromEdge < start + width);
  }).recolored(() => '#ffffff'));
}
