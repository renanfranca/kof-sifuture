import assert from 'node:assert/strict';

import type { Page } from 'playwright';

import { ART_PIXEL, asset, centerOfEachBlock, Picture, sameRgb, type Rgb } from './image.ts';
import { pageFunction } from './journey-browser.ts';

export type Status = Record<string, number>;

export async function statusOf(page: Page, selector: string, pattern: RegExp): Promise<Status> {
  const text = await page.locator(selector).innerText();
  return Object.fromEntries([...text.matchAll(pattern)].map((match) => [match[1]!, Number.parseInt(match[2]!, 10)]));
}

const FIELD_HEIGHT = 880;

export const gamePicture = (page: Page) => page.locator('div:has(> #game-field):visible');

const FIELD_IN_WORLD_UNITS = `canvas => {
  const { data, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, ${FIELD_HEIGHT});
  return (${centerOfEachBlock})(data, width, height, ${ART_PIXEL}).toBase64();
}`;

export async function bitmap(page: Page): Promise<Picture> {
  const canvas = page.locator('canvas[height="1600"]:visible');
  const pixels = Buffer.from(await canvas.evaluate(pageFunction<string>(FIELD_IN_WORLD_UNITS)), 'base64');
  const height = FIELD_HEIGHT / ART_PIXEL;
  return new Picture(pixels.length / 4 / height, height, pixels);
}

export async function openLoaded(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.locator('canvas').first().waitFor({ state: 'attached' });
}

export async function pausedClock(page: Page): Promise<void> {
  await page.clock.install({ time: new Date(2026, 0, 1) });
  await page.clock.pauseAt(new Date(2026, 0, 1));
}

export async function advance(page: Page, steps = 1): Promise<void> {
  await page.clock.runFor(steps * 30);
}

export const FIRST_FIGHTER = 'Pesado';
const FIGHTERS = [FIRST_FIGHTER, 'Furtivo'];

const labelOf = (name: string): string | RegExp => FIGHTERS.includes(name) ? new RegExp(`^${name}(\\s+Toque para decolar)?$`) : name;

export const exactButton = (page: Page, name: string) => page.getByRole('button', { name: labelOf(name), exact: true });

export async function button(page: Page, name: string): Promise<void> {
  await exactButton(page, name).click();
}

export const TAKE_OFF_STEPS = 26;

export async function skipToMenu(page: Page): Promise<void> {
  await button(page, 'Pular abertura');
  await button(page, 'Pular história');
}

const SCENES_BEFORE_THE_CREDITS = 9;
const CREDITS_WRITTEN = 105;

export const finishAnimations = (page: Page, selector: string): Promise<void> =>
  page.locator(selector).evaluateAll((elements) => elements.flatMap((element) => element.getAnimations({ subtree: true })).forEach((animation) => animation.finish()));

export async function reachTheCredits(page: Page): Promise<void> {
  for (let scene = 0; scene < SCENES_BEFORE_THE_CREDITS; scene++) await button(page, 'Próxima cena');
  await advance(page, CREDITS_WRITTEN);
  await finishAnimations(page, '#credits');
}

export async function startMatch(page: Page, fighter = FIRST_FIGHTER): Promise<void> {
  await button(page, 'Novo Jogo');
  await button(page, fighter);
  if (fighter !== FIRST_FIGHTER) await button(page, fighter);
  await advance(page, TAKE_OFF_STEPS);
}

export async function startMatchByTouch(page: Page): Promise<void> {
  await exactButton(page, 'Novo Jogo').tap();
  await exactButton(page, FIRST_FIGHTER).tap();
  await advance(page, TAKE_OFF_STEPS);
}

export async function noMatchButtons(page: Page): Promise<void> {
  for (const id of ['game-action', 'game-special']) {
    const box = await page.locator(`#${id}`).boundingBox();
    assert.ok(box === null || box.x + box.width <= 0, `${id} is on the picture: ${JSON.stringify(box)}`);
  }
}

export async function redraws(page: Page, state: (page: Page) => Promise<Status>): Promise<void> {
  const before = await state(page);
  const pixels = (await bitmap(page)).rgbBytes();
  for (let repaint = 0; repaint < 3; repaint++) await button(page, 'Repaint');
  assert.deepEqual(await state(page), before);
  assert.ok((await bitmap(page)).rgbBytes().equals(pixels));
}

export async function freeze(page: Page, state: (page: Page) => Promise<Status>): Promise<void> {
  await button(page, 'Pausar');
  const before = await state(page);
  const pixels = (await bitmap(page)).rgbBytes();
  await advance(page, 20);
  assert.deepEqual(await state(page), before);
  assert.ok((await bitmap(page)).rgbBytes().equals(pixels));
  await button(page, 'Continuar');
}

export function spriteMatches(actual: Picture, name: string, x: number, y: number, share = 0.9): void {
  const sprite = asset(name);
  const included: Array<[number, number, Rgb]> = [];
  for (let py = 0; py < sprite.height; py++) {
    for (let px = 0; px < sprite.width; px++) {
      if (sprite.rgba(px, py)[3] === 255 && 0 <= x + px && x + px < 176 && 0 <= y + py && y + py < 220) included.push([px, py, sprite.rgb(px, py)]);
    }
  }
  const samples = included.filter((_sample, index) => index % 3 === 0);
  assert.ok(samples.length > 0, name);
  const matches = samples.filter(([px, py, rgb]) => sameRgb(actual.rgb(x + px, y + py), rgb)).length;
  assert.ok(matches >= samples.length * share, JSON.stringify([name, x, y, matches, samples.length]));
}

const THRUSTING = [asset('flame-heavy-2.png'), asset('flame-heavy-3.png')];
const THRUST_ROWS = [8, 11];
const THRUST_COLUMNS = [9, 10, 11, 12, 13, 14];
const FLAME_LEFT = 20;
const FLAME_TOP = 1;

export function thrusts(canvas: Picture, x: number, y: number): boolean {
  return THRUSTING.some((flame) => THRUST_ROWS.every((py) => THRUST_COLUMNS.every((px) => {
    const left = x - FLAME_LEFT + px;
    return left < 0 || sameRgb(canvas.rgb(left, y - FLAME_TOP + py), flame.rgb(px, py));
  })));
}

export async function recordPictures(page: Page): Promise<void> {
  await page.addInitScript(String.raw`
        window.pictures = { field: [], reactor: [] };
        const boardOf = canvas => canvas.height === 1600 ? 'field' : 'reactor';
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        const clear = CanvasRenderingContext2D.prototype.clearRect;
        CanvasRenderingContext2D.prototype.clearRect = function(...args) {
            if (args[2] === this.canvas.width && args[3] === this.canvas.height) window.pictures[boardOf(this.canvas)] = [];
            return clear.apply(this, args);
        };
        CanvasRenderingContext2D.prototype.drawImage = function(image, x, y, ...args) {
            window.pictures[boardOf(this.canvas)].push([image.src.split('/').pop(), x / 4 + 4, y / 4 + 4]);
            return draw.call(this, image, x, y, ...args);
        };
    `);
}

type Drawn = [name: string, x: number, y: number];

export async function reactorShows(page: Page, picture: string): Promise<boolean> {
  return (await page.evaluate<Drawn[]>('pictures.reactor')).some(([name]) => name === picture);
}

export async function drawnFromTheShip(page: Page): Promise<string[]> {
  const drawn = await page.evaluate<Drawn[]>('pictures.field');
  const [, shipX, shipY] = drawn.find(([name]) => name === 'Middle.png')!;
  return drawn.map(([name, x, y]) => [name, Math.round(x - shipX), Math.round(y - shipY)].join(' '));
}

export async function draws(page: Page, ...expected: string[]): Promise<void> {
  const drawn = await drawnFromTheShip(page);
  assert.deepEqual(expected.filter((picture) => !drawn.includes(picture)), [], JSON.stringify(drawn));
}

export type Drift = { sky: string; rush: string; moving: string[] };

export const drift = (page: Page): Promise<Drift> => page.evaluate(`({
  sky: document.querySelector('[id^="sky-"]').id,
  rush: document.querySelector('[id^="rush-"]').id,
  moving: document.getAnimations().filter(a => a.animationName.startsWith('sky-')).map(a => a.animationName + ' ' + a.playState + ' ' + a.effect.getTiming().duration).sort(),
})`);
