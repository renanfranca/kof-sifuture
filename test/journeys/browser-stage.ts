import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import type { Page } from 'playwright';

import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { advance, bitmap, drift, exactButton, gamePicture, openLoaded, pausedClock, skipToMenu, spriteMatches, startMatch, startMatchByTouch, statusOf, thrusts } from './fixture-page.ts';
import { asset, roundHalfEven } from './image.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const EVIDENCE = path.join(ROOT, '.agent/tmp/stage-browser');

export type Box = readonly [number, number, number, number];

const OUTLINE_REACH = 3;
const UNDER_SPARKS = 0.75;

const covers = ([left, top, right, bottom]: Box, x: number, y: number): boolean =>
  left - OUTLINE_REACH <= x && x < right + OUTLINE_REACH && top - OUTLINE_REACH <= y && y < bottom + OUTLINE_REACH;

export async function sprite(page: Page, name: string, x: number, y: number, { occluded = [], backgroundOffset }: { occluded?: Box[]; backgroundOffset?: number } = {}): Promise<void> {
  const actual = await bitmap(page);
  const expected = asset(name);
  const background = backgroundOffset !== undefined ? asset('background.png') : undefined;
  let samples = 0;
  for (let py = 0; py < expected.height; py++) {
    for (let px = 0; px < expected.width; px++) {
      const rgba = expected.rgba(px, py);
      if (occluded.some((box) => covers(box, x + px, y + py))) continue;
      if (!(0 <= x + px && x + px < 176 && 0 <= y + py && y + py < 220)) continue;
      if (rgba[3] === 255) {
        assert.deepEqual(actual.rgb(x + px, y + py), rgba.slice(0, 3), JSON.stringify([name, x + px, y + py]));
      } else if (rgba[3] > 0 && background !== undefined && backgroundOffset !== undefined) {
        const base = background.rgb((((x + px + backgroundOffset) % 60) + 60) % 60, (((y + py - 30) % 60) + 60) % 60);
        const blended = [0, 1, 2].map((channel) => roundHalfEven((rgba[channel]! * rgba[3] + base[channel]! * (255 - rgba[3])) / 255));
        const observed = actual.rgb(x + px, y + py);
        assert.ok(observed.every((value, channel) => Math.abs(value - blended[channel]!) <= 1), JSON.stringify([name, x + px, y + py]));
      } else {
        continue;
      }
      samples += 1;
    }
  }
  assert.ok(samples > 0, name);
}

const state = (page: Page) => statusOf(page, '#stage-status', /(\w+):(\d+)/g);

async function openScene(browser: JourneyBrowser, url: string, width: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: 1000 }, hasTouch: true });
  await pausedClock(page);
  await openLoaded(page, url);
  await advance(page);
  return page;
}

const canvasShot = (page: Page, name: string) => gamePicture(page).screenshot({ path: path.join(EVIDENCE, name) });

async function hudAndPause(page: Page, width: number): Promise<void> {
  await sprite(page, 'StageBeginer.png', 0, 1, { occluded: [[0, 6, 5, 11], [5, 0, 34, 16]] });
  await sprite(page, 'damage-heavy-0.png', -4, -1);
  await sprite(page, 'track-rest.png', 11, 7, { occluded: [[5, 0, 34, 16]] });
  for (const [name, x] of [['1.png', 4], ['5.png', 13], ['0.png', 22], ['0.png', 31]] as const) {
    await sprite(page, name, x, 17, { occluded: [[x + 9, 17, x + 20, 30]] });
  }
  await sprite(page, '2lives.png', 146, 14);
  await sprite(page, 'x.png', 138, 17, { occluded: [[146, 14, 176, 30]] });
  await sprite(page, '3.png', 128, 17, { occluded: [[138, 17, 176, 30]] });
  for (const [label, name] of [['One life', 'damage-heavy-8.png'], ['Two lives', 'damage-heavy-4.png'], ['Four lives', 'damage-heavy-0.png']] as const) {
    await exactButton(page, label).click();
    await sprite(page, name, -4, -1);
  }
  await advance(page, 8);
  assert.equal((await state(page)).steps, 9);
  assert.equal((await state(page)).position, 5);
  await advance(page);
  assert.equal((await state(page)).position, 6);
  await sprite(page, 'damage-heavy-3.png', -3, -1);
  await exactButton(page, 'Pausar').click();
  const frozen = (await bitmap(page)).rgbBytes();
  const before = await state(page);
  await advance(page, 20);
  assert.deepEqual(await state(page), before);
  assert.ok((await bitmap(page)).rgbBytes().equals(frozen));
  for (let repaint = 0; repaint < 3; repaint++) await exactButton(page, 'Repaint').click();
  assert.deepEqual(await state(page), before);
  assert.ok((await bitmap(page)).rgbBytes().equals(frozen));
  await exactButton(page, 'Continuar').click();
  await advance(page);
  assert.equal((await state(page)).steps, 11);
  await canvasShot(page, `hud-${width}.png`);
}

async function rightInputClearing(page: Page, width: number): Promise<void> {
  for (const action of ['Pausar', 'Repaint']) {
    await exactButton(page, 'Prepare right finish').click();
    await page.locator('#game-keyboard').click();
    await page.keyboard.down('ArrowRight');
    await advance(page);
    await sprite(page, 'Middle.png', 45, 150);
    assert.equal(thrusts(await bitmap(page), 45, 150), true);
    await exactButton(page, action).click();
    if (action === 'Pausar') await exactButton(page, 'Continuar').click();
    await sprite(page, 'Middle.png', 45, 150);
    assert.equal(thrusts(await bitmap(page), 45, 150), false);
    await page.keyboard.up('ArrowRight');
    await advance(page);
    assert.equal((await state(page)).shipX, 45);
    await sprite(page, 'Middle.png', 45, 150);
    await canvasShot(page, `right-cleared-${action}-${width}.png`);
  }
}

async function rightHeldResult(page: Page, width: number): Promise<void> {
  await exactButton(page, 'Prepare right finish').click();
  await page.locator('#game-keyboard').click();
  await page.keyboard.down('ArrowRight');
  await advance(page);
  assert.equal((await state(page)).shipX, 45);
  await sprite(page, 'Middle.png', 45, 150);
  assert.equal(thrusts(await bitmap(page), 45, 150), true);
  await advance(page);
  assert.equal(await exactButton(page, 'Concluir contagem').count(), 1);
  assert.equal((await state(page)).shipX, 50);
  assert.equal((await state(page)).shipY, 150);
  await sprite(page, 'Middle.png', 50, 150);
  await canvasShot(page, `right-result-entry-${width}.png`);
  await page.keyboard.up('ArrowRight');
  for (const expected of [5, 10, 15, 17]) {
    await advance(page);
    assert.equal((await state(page)).displayed, expected);
    assert.equal((await state(page)).shipX, 50);
    assert.equal((await state(page)).shipY, 150);
    await sprite(page, 'Middle.png', 50, 150);
  }
  assert.equal((await state(page)).steps, 1710);
  assert.equal((await state(page)).score, 17);
  await canvasShot(page, `right-result-release-${width}.png`);
}

async function verdictShown(page: Page, emoticon: number, phrase: string): Promise<void> {
  const verdict = page.locator('#verdict');
  assert.equal(await verdict.innerText(), phrase);
  assert.equal(await verdict.isVisible(), true);
  assert.equal(await verdict.locator(`#emoticon-${emoticon}`).count(), 1);
}

async function movingResult(page: Page, width: number): Promise<void> {
  await exactButton(page, 'Finish stage').click();
  assert.equal(await exactButton(page, 'Concluir contagem').count(), 1);
  assert.deepEqual(await drift(page), { sky: 'sky-result', rush: 'rush-none', moving: ['sky-drift running 948', 'sky-drift running 948'] });
  await sprite(page, '0.png', 83, 47);
  const initial = await state(page);
  const initialPixels = (await bitmap(page)).rgbBytes();
  for (let repaint = 0; repaint < 3; repaint++) await exactButton(page, 'Repaint').click();
  assert.deepEqual(await state(page), initial);
  assert.ok((await bitmap(page)).rgbBytes().equals(initialPixels));
  await advance(page);
  assert.equal((await state(page)).displayed, 5);
  assert.equal((await state(page)).explosion, 30);
  await sprite(page, '5.png', 83, 47);
  assert.ok(!(await bitmap(page)).rgbBytes().equals(initialPixels));
  await page.locator('#game-keyboard').focus();
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('1');
  await page.keyboard.up('1');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  assert.equal(await exactButton(page, 'Voltar ao menu').count(), 1);
  await sprite(page, '1.png', 79, 47);
  await sprite(page, '7.png', 88, 47);
  await verdictShown(page, 0, 'Deu ruim!');
  await advance(page, 20);
  const final = await state(page);
  assert.ok(final.lasers! > 0);
  assert.equal(final.blaster, 1);
  assert.equal(final.score, 17);
  assert.equal(final.displayed, 17);
  assert.equal(final.steps, 1710);
  assert.equal(final.lives, initial.lives);
  assert.equal(final.charges, 2);
  assert.equal(final.level, 3);
  assert.equal(final.position, 176);
  assert.equal(final.explosion, 30);
  assert.equal(await exactButton(page, 'Voltar ao menu').count(), 1);
  await canvasShot(page, `result-${width}.png`);
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
  await exactButton(page, 'Zero result').click();
  assert.equal(await exactButton(page, 'Voltar ao menu').count(), 1);
  await sprite(page, '0.png', 83, 47);
  await exactButton(page, 'Voltar ao menu').tap();
  assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
}

async function naturalCountAndTouch(page: Page): Promise<void> {
  await exactButton(page, 'Finish stage').click();
  for (const expected of [5, 10, 15, 17]) {
    await advance(page);
    assert.equal((await state(page)).displayed, expected);
  }
  assert.equal(await exactButton(page, 'Voltar ao menu').count(), 1);
  await exactButton(page, 'Voltar ao menu').tap();
  await exactButton(page, 'Finish stage').click();
  await exactButton(page, 'Concluir contagem').tap();
  assert.equal(await exactButton(page, 'Voltar ao menu').count(), 1);
  await exactButton(page, 'Voltar ao menu').tap();
  assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
}

async function nativeConfirmation(page: Page): Promise<void> {
  await exactButton(page, 'Finish stage').click();
  const action = page.locator('#game-action');
  await action.focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  assert.equal(await action.innerText(), 'Voltar ao menu');
  await advance(page, 10);
  assert.equal(await action.innerText(), 'Voltar ao menu');
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await action.innerText(), 'Confirmar');
  assert.ok(await exactButton(page, 'Novo Jogo').isVisible());
}

async function verticalAndFullJourney(page: Page): Promise<void> {
  await exactButton(page, 'Vertical impact').click();
  await advance(page, 3);
  spriteMatches(await bitmap(page), 'star-heart-1.png', 58, 38, UNDER_SPARKS);
  await exactButton(page, 'Full journey').click();
  assert.ok((await state(page)).steps! > 1709);
  assert.equal((await state(page)).position, 175);
  const matchSteps = (await state(page)).steps!;
  assert.equal(await exactButton(page, 'Pausar').count(), 1);
  await advance(page);
  assert.equal((await state(page)).steps, matchSteps + 1);
  assert.equal((await state(page)).position, 176);
  const score = (await state(page)).score;
  await advance(page, 100);
  assert.equal((await state(page)).steps, matchSteps + 1);
  assert.equal((await state(page)).score, score);
  if (await exactButton(page, 'Concluir contagem').count()) await exactButton(page, 'Concluir contagem').click();
  assert.equal(await exactButton(page, 'Voltar ao menu').count(), 1);
}

const projectiles = (current: Record<string, number>) => [current.lasers, current.blaster, current.beams];

async function defeat(page: Page): Promise<void> {
  await exactButton(page, 'Defeat').click();
  assert.equal((await state(page)).lives, 0);
  assert.equal((await state(page)).explosion, 30);
  for (let step = 0; step < 100; step++) {
    await advance(page);
    const current = await state(page);
    assert.deepEqual(projectiles(current), [0, 0, 0]);
  }
  assert.equal((await state(page)).lives, 0);
  assert.equal((await state(page)).explosion, 30);
  assert.equal((await state(page)).steps, 2);
  assert.equal((await state(page)).score, 1450);
  assert.equal((await state(page)).displayed, 500);
  await exactButton(page, 'Concluir contagem').click();
  assert.equal(await exactButton(page, 'Voltar ao menu').count(), 1);
  await exactButton(page, 'Voltar ao menu').click();
  assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
}

const RESULT_NUMBERS: Box[] = [[70, 46, 106, 60]];
const STEPS_BEFORE_THE_SHADE = 5;

async function defeatProjectiles(page: Page, width: number): Promise<void> {
  await exactButton(page, 'Defeat flight').click();
  const entry = await state(page);
  assert.deepEqual([entry.lives, entry.lasers, entry.blaster, entry.beams], [0, 3, 1, 3]);
  for (const [name, x, y] of [['laser-0.png', 15, 132], ['fireball-birth-0.png', 36, 61], ['e0.png', 0, 40], ['e3.png', 0, 160], ['e6.png', 0, 190]] as const) {
    await sprite(page, name, x, y, { occluded: RESULT_NUMBERS });
  }
  await canvasShot(page, `defeat-flight-entry-${width}.png`);
  await advance(page);
  for (const [name, x, y] of [['laser-1.png', 20, 132], ['fireball-birth-1.png', 36, 61], ['e0.png', 5, 40], ['e3.png', 6, 160], ['e6.png', 5, 190]] as const) {
    await sprite(page, name, x, y, { occluded: RESULT_NUMBERS });
  }
  await advance(page, 169);
  for (let step = 0; step < 52; step++) {
    const current = await state(page);
    assert.deepEqual(projectiles(current), [0, 0, 0]);
    assert.equal(current.score, current.displayed);
    assert.equal(current.displayed, 17);
    assert.equal(current.steps, entry.steps);
    await advance(page);
  }
  const current = await state(page);
  assert.deepEqual(projectiles(current), [0, 0, 0]);
  await canvasShot(page, `defeat-flight-finished-${width}.png`);
  await exactButton(page, 'Voltar ao menu').click();
  await startMatch(page);
  await advance(page);
  assert.equal((await state(page)).lives, 3);
  assert.equal((await state(page)).score, 0);
  await advance(page, 56);
  assert.equal((await state(page)).lasers, 0);
  await advance(page);
  assert.equal((await state(page)).lasers, 1);
}

async function defeatEffects(page: Page, width: number): Promise<void> {
  await exactButton(page, 'Defeat effects').click();
  assert.deepEqual([(await state(page)).lasers, (await state(page)).blaster, (await state(page)).beams], [1, 1, 1]);
  await sprite(page, 'e4.png', 0, 40, { occluded: RESULT_NUMBERS });
  await canvasShot(page, `defeat-effects-entry-${width}.png`);
  for (let step = 1; step < 7; step++) {
    await advance(page);
    const current = await state(page);
    assert.equal(current.lasers, 0);
    assert.equal(current.blaster, step < 4 ? 1 : 0);
    assert.equal(current.beams, step < 6 ? 1 : 0);
    if (step < STEPS_BEFORE_THE_SHADE) await sprite(page, step < 3 ? 'e4.png' : 'e5.png', 0, 40, { occluded: RESULT_NUMBERS });
    await canvasShot(page, `defeat-effects-${step}-${width}.png`);
  }
  for (let step = 0; step < 52; step++) {
    await advance(page);
    const current = await state(page);
    assert.deepEqual(projectiles(current), [0, 0, 0]);
  }
}

async function boundaries(page: Page): Promise<void> {
  for (const [total, emoticon, phrase] of [[1699, 0, 'Deu ruim!'], [1700, 1, 'Dá para melhorar!'], [2499, 1, 'Dá para melhorar!'], [2500, 2, 'Mandou bem!'], [3799, 2, 'Mandou bem!'], [3800, 3, 'Não acredito!']] as const) {
    await exactButton(page, `Result ${total}`).click();
    assert.equal(await page.locator('#verdict').isVisible(), false);
    await page.locator('#score-heading').scrollIntoViewIfNeeded();
    if (emoticon === 0) await page.mouse.click(4, 100);
    else await exactButton(page, 'Concluir contagem').click();
    await verdictShown(page, emoticon, phrase);
    await advance(page);
    assert.equal((await state(page)).score, total);
    assert.equal((await state(page)).displayed, total);
    assert.equal((await state(page)).lives, 0);
    assert.equal((await state(page)).explosion, 0);
    await exactButton(page, 'Voltar ao menu').click();
    assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
  }
}

async function pauseNavigation(page: Page, width: number): Promise<void> {
  const overlay = page.locator('#game-keyboard');
  await overlay.focus();
  await page.keyboard.down('ArrowRight');
  await advance(page, 13);
  const evolved = await state(page);
  assert.ok(evolved.lasers! > 0);
  assert.ok(evolved.shipX! > 40);
  await page.keyboard.press('Enter');
  await advance(page, 10);
  const frozen = await state(page);
  assert.equal(frozen.steps, evolved.steps);
  assert.equal(frozen.shipX, evolved.shipX);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await advance(page);
  const continued = await state(page);
  assert.equal(continued.steps, frozen.steps! + 1);
  assert.equal(continued.shipX, frozen.shipX);
  await page.keyboard.down('ArrowRight');
  await advance(page);
  assert.equal((await state(page)).shipX, continued.shipX);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await exactButton(page, 'Observe').click();
  const reset = await state(page);
  const expected: Record<string, number> = {
    steps: 0, position: 5, score: 0, displayed: 0, lives: 3,
    shipX: 0, shipY: 100, level: 0, charges: 0, restartFrame: 0,
    fireSteps: 0, bossActive: 0, subchiefActive: 0,
    lasers: 0, blaster: 0, beams: 0,
  };
  assert.deepEqual(Object.fromEntries(Object.keys(expected).map((key) => [key, reset[key]])), expected);
  assert.equal(await exactButton(page, 'Pausar').count(), 1);
  await overlay.focus();
  await page.keyboard.down('Enter');
  assert.equal(await exactButton(page, 'Pausar').count(), 1);
  await page.keyboard.up('Enter');
  await advance(page);
  const first = await state(page);
  assert.equal(first.steps, 1);
  assert.equal(first.restartFrame, 1);
  assert.equal(first.shipX, 0);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await advance(page);
  assert.equal((await state(page)).shipX, 0);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('Enter');
  await exactButton(page, 'Menu principal').tap();
  await advance(page, 20);
  const ended = await state(page);
  assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
  assert.equal(ended.steps, 2);
  await sprite(page, '2lives.png', 63, 120);
  await startMatchByTouch(page);
  await advance(page);
  assert.equal((await state(page)).steps, 1);
  assert.equal((await state(page)).shipX, 0);
  await page.keyboard.up('ArrowRight');
  await exactButton(page, 'Pausar').tap();
  await exactButton(page, 'Reiniciar').tap();
  await exactButton(page, 'Observe').click();
  assert.equal((await state(page)).steps, 0);
  assert.equal((await state(page)).shipX, 0);
  assert.equal((await state(page)).lives, 3);
  await page.screenshot({ path: path.join(EVIDENCE, `navigation-reset-${width}.png`), fullPage: true });
  console.log(`PASS pause freezes active combat, navigation continues once, Restart resets and held input cannot leak through Main Menu at ${width}px`);
}

async function main(): Promise<void> {
  journeyArguments(import.meta.filename, {});
  mkdirSync(EVIDENCE, { recursive: true });
  await servedBuild({ fixture: path.join(ROOT, 'tests/stage.kf') }, (url) => servedBuild({}, async (appUrl) => {
    const browser = await launch();
    try {
      for (const width of [360, 1200]) {
        for (const journey of [pauseNavigation, hudAndPause, movingResult, rightHeldResult, rightInputClearing, defeatProjectiles, defeatEffects]) {
          const page = await openScene(browser, url, width);
          const errors: string[] = [];
          page.on('pageerror', (error) => errors.push(error.message));
          await journey(page, width);
          assert.deepEqual(errors, []);
          await page.close();
        }
        for (const journey of [naturalCountAndTouch, nativeConfirmation, verticalAndFullJourney, boundaries, defeat]) {
          const page = await openScene(browser, url, width);
          const errors: string[] = [];
          page.on('pageerror', (error) => errors.push(error.message));
          await journey(page);
          assert.deepEqual(errors, []);
          await page.close();
        }
        const page = await openScene(browser, appUrl, width);
        await skipToMenu(page);
        await startMatch(page);
        await advance(page, 10);
        await sprite(page, 'damage-heavy-3.png', -3, -1);
        assert.equal((await gamePicture(page).boundingBox())!.width, 352);
        await page.screenshot({ path: path.join(EVIDENCE, `app-${width}.png`) });
        await page.close();
      }
      console.log('PASS stage HUD, vertical impacts, full journey, moving result, exact count, boundaries and two confirmations');
      console.log('PASS held right burns the engine and it rests on result entry and release, frozen ship and exact score at both widths');
      console.log('PASS pause and lost canvas focus immediately rest the engine at both widths');
      console.log('PASS defeat projectiles finish without respawn, effects finish at 1/4/6 steps, and restart restores fire');
      console.log('PASS Chrome', browser.version(), 'at 360 and 1200 pixels; repaint does not advance simulation');
    } finally {
      await browser.close();
    }
  }));
}

if (import.meta.main) {
  enterOwnCpuGroup();
  await main();
}
