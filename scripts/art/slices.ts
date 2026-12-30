import { Pixels } from './pixels.ts';

export function rowSlices(picture: Pixels, height: number): Pixels[] {
  return Array.from({ length: Math.ceil(picture.height / height) }, (_slice, index) => Pixels.drawn(picture.width, height, (x, y) => picture.at(x, y + index * height)));
}

export function columnSlices(picture: Pixels, width: number): Pixels[] {
  return Array.from({ length: Math.ceil(picture.width / width) }, (_slice, index) => Pixels.drawn(width, picture.height, (x, y) => picture.at(x + index * width, y)));
}

export function shineFrames(shiny: Pixels, frames: number, pixelsPerFrame: number, stripes: ReadonlyArray<readonly [number, number]>): Pixels[] {
  return Array.from({ length: frames }, (_frame, index) => shiny.kept((x, y) => {
    const fromEdge = x - index * pixelsPerFrame + y;
    return stripes.some(([start, width]) => fromEdge >= start && fromEdge < start + width);
  }).recolored(() => '#ffffff'));
}
