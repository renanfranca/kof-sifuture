import assert from 'node:assert/strict';

import type { Page } from 'playwright';

import { fromBase64, type Picture } from './image.ts';
import { pageFunction } from './journey-browser.ts';

export type Status = Record<string, number>;

export async function statusOf(page: Page, selector: string, pattern: RegExp): Promise<Status> {
  const text = await page.locator(selector).innerText();
  return Object.fromEntries([...text.matchAll(pattern)].map((match) => [match[1]!, Number.parseInt(match[2]!, 10)]));
}

export async function bitmap(page: Page): Promise<Picture> {
  return fromBase64(await page.locator('canvas:visible').evaluate(pageFunction<string>("n => n.toDataURL().split(',')[1]"))).worldUnits();
}

export async function pausedClock(page: Page): Promise<void> {
  await page.clock.install({ time: new Date(2026, 0, 1) });
  await page.clock.pauseAt(new Date(2026, 0, 1));
}

export async function advance(page: Page, steps = 1): Promise<void> {
  await page.clock.runFor(steps * 30);
}

export const exactButton = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

export async function button(page: Page, name: string): Promise<void> {
  await exactButton(page, name).click();
}

export const TAKE_OFF_STEPS = 26;

export async function skipToMenu(page: Page): Promise<void> {
  await button(page, 'Pular abertura');
  await button(page, 'Pular créditos');
}

export async function startMatch(page: Page, fighter = 'Pesado'): Promise<void> {
  await button(page, 'Novo Jogo');
  await button(page, fighter);
  await advance(page, TAKE_OFF_STEPS);
}

export async function startMatchByTouch(page: Page): Promise<void> {
  await exactButton(page, 'Novo Jogo').tap();
  await exactButton(page, 'Pesado').tap();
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
