import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import type { Page } from 'playwright';

import { sprite, type Box } from './browser-stage.ts';
import { advance, bitmap, button, exactButton, freeze as frozenBy, pausedClock, redraws as redrawnBy, statusOf } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const EVIDENCE = path.join(ROOT, '.agent/tmp/subchief-browser');

const state = (page: Page) => statusOf(page, '#subchief-status', /(\w+):(-?\d+)/g);
const redraws = (page: Page) => redrawnBy(page, state);
const freeze = (page: Page) => frozenBy(page, state);
const canvasShot = (page: Page, name: string) => page.locator('canvas:visible').screenshot({ path: path.join(EVIDENCE, name) });

async function journey(page: Page, width: number): Promise<void> {
  assert.equal((await state(page)).position, 87);
  assert.equal((await state(page)).normal, 0);
  await advance(page);
  assert.equal((await state(page)).position, 89);
  assert.equal((await state(page)).normal, 1);
  await advance(page, 10);
  assert.equal((await state(page)).position, 89);
  assert.equal((await state(page)).steps, 840);
  await freeze(page);
  await redraws(page);

  await button(page, 'Encounter');
  await advance(page);
  await sprite(page, 'subchief.png', 121, 100);
  await canvasShot(page, `combat-${width}.png`);
  await redraws(page);
  await button(page, 'Shots');
  await advance(page);
  assert.equal((await state(page)).shots, 1);
  assert.equal((await state(page)).shotX, 154);
  await sprite(page, 'laser0.png', 154, 113, { occluded: [[165, 100, 193, 126]] });
  await freeze(page);
  await advance(page);
  assert.equal((await state(page)).shotX, 150);
  await advance(page, 11);
  assert.equal((await state(page)).shots, 2);
  await advance(page, 12);
  assert.equal((await state(page)).shots, 3);
  assert.equal((await state(page)).lifetime, 1);
  await redraws(page);

  await button(page, 'Body contact');
  await advance(page);
  assert.equal((await state(page)).shipExplosion, 1);
  assert.equal((await state(page)).hp, 29);
  await button(page, 'Invulnerable contact');
  await advance(page);
  assert.equal((await state(page)).shipExplosion, 0);
  assert.equal((await state(page)).hp, 30);

  await button(page, 'Prepare special');
  await page.locator('#game-keyboard').click();
  await page.keyboard.down('1');
  await page.keyboard.down('1');
  assert.equal(await exactButton(page, 'Especial').count(), 1);
  await advance(page, 36);
  assert.equal((await state(page)).charges, 1);
  assert.ok((await state(page)).blueLives! < 10);
  assert.ok((await state(page)).hp! < 30);
  await sprite(page, 'especialActivated1.png', 50, 21);
  await canvasShot(page, `special-hud-${width}.png`);
  await page.keyboard.up('1');
  await freeze(page);
  await redraws(page);

  await button(page, 'Fatal laser');
  await advance(page);
  assert.equal((await state(page)).score, 600);
  assert.equal((await state(page)).explosion, 1);
  assert.equal((await state(page)).frame, 0);
  assert.equal((await state(page)).position, 89);
  const offsets = [0, 1, 4, 7, 10, 16, 22, 31, 40, 55];
  for (const [frame, offset] of offsets.entries()) {
    if (frame) await advance(page, 3);
    assert.equal((await state(page)).frame, frame);
    assert.equal((await state(page)).explosionX, 120 - offset);
    assert.equal((await state(page)).position, 89);
    assert.equal((await state(page)).score, 600);
    const occluded: Box[] = frame === 0 ? [[125, 100, 130, 125]] : [];
    await sprite(page, `explosion${frame}.png`, 120 - offset, 100, { occluded });
    await redraws(page);
    if (frame === 4) await freeze(page);
    await canvasShot(page, `explosion-${frame}-${width}.png`);
  }
  await advance(page, 3);
  assert.equal((await state(page)).normal, 0);
  assert.equal((await state(page)).explosion, 0);
  await advance(page, 10);
  assert.equal((await state(page)).position, 90);
  assert.equal((await state(page)).score, 600);

  await button(page, 'Defeat encounter');
  await advance(page);
  assert.equal((await state(page)).result, 1);
  assert.equal((await state(page)).lives, 0);
  const x = (await state(page)).x;
  await advance(page, 20);
  assert.notEqual((await state(page)).x, x);
  assert.equal((await state(page)).score, 17);
  assert.equal((await state(page)).hp, 1);
  assert.equal((await state(page)).lives, 0);
  assert.equal((await state(page)).position, 89);
  await redraws(page);
  await button(page, 'Voltar ao menu');
  await button(page, 'Novo Jogo');
  await advance(page);
  assert.equal((await state(page)).hp, 30);
  assert.equal((await state(page)).position, 5);
  assert.equal((await state(page)).normal, 0);
  assert.equal((await state(page)).shots, 0);
  assert.equal((await state(page)).score, 0);

  await button(page, 'Complete journey');
  assert.equal((await state(page)).result, 1);
  assert.equal((await state(page)).position, 176);
  assert.ok((await state(page)).steps! > 1710);
  assert.equal((await state(page)).normal, 0);
  const total = (await state(page)).score;
  console.log(`PASS full seeded encounter journey at ${width}px: ${(await state(page)).steps} steps, score ${total}, position 176`);
  await button(page, 'Concluir contagem');
  await advance(page);
  assert.equal((await state(page)).displayed, total);
  await button(page, 'Voltar ao menu');
}

async function repairJourney(page: Page, width: number): Promise<void> {
  for (const [lifetime, reward] of [[30, 600], [60, 300]] as const) {
    for (const weapon of ['body', 'laser', 'blaster', 'special']) {
      await button(page, `Boundary ${lifetime} ${weapon}`);
      await advance(page);
      const observed = await state(page);
      assert.ok(observed.score === reward && observed.lifetime === lifetime);
      assert.ok(observed.clock === 35 && observed.x === 120 && observed.frame === 0);
      assert.ok(observed.explosionX === 120 && observed.shots === 0);
      if (weapon === 'body') await sprite(page, 'explosion0.png', 100, 100);
      if (weapon === 'laser') await sprite(page, 'explosion0.png', 120, 100, { occluded: [[125, 100, 130, 125]] });
      if (weapon === 'blaster') await sprite(page, 'explosion0.png', 120, 100);
      if (weapon === 'special') await sprite(page, 'e6.png', 5, 100);
      const digits = String(reward);
      const columns = [128, 144, 160];
      for (let index = 0; index < Math.min(digits.length, columns.length); index++) {
        await sprite(page, `${digits[index]}.png`, columns[index]!, 0);
      }
      await canvasShot(page, `r1-${lifetime}-${weapon}-${width}.png`);
      await redraws(page);
      await freeze(page);
      await advance(page);
      assert.equal((await state(page)).score, reward);
      assert.equal((await state(page)).frame, 0);
    }
  }

  await button(page, 'New shot boundary');
  await advance(page);
  assert.equal((await state(page)).shipNormal, 1);
  assert.equal((await state(page)).shotX, 90);
  assert.equal((await state(page)).shots, 1);
  await sprite(page, 'laser0.png', 90, 113, { occluded: [[101, 100, 129, 126]] });
  await canvasShot(page, `r2-new-shot-${width}.png`);
  await redraws(page);
  await freeze(page);
  await advance(page);
  assert.equal((await state(page)).shipExplosion, 1);
  assert.equal((await state(page)).shots, 0);
  await sprite(page, 'explosion0.png', 40, 100);

  await button(page, 'Existing shot boundary');
  await advance(page);
  assert.equal((await state(page)).shipNormal, 1);
  assert.equal((await state(page)).shotX, 47);
  assert.equal((await state(page)).shots, 1);
  await sprite(page, 'laser0.png', 47, 113, { occluded: [[0, 100, 50, 133]] });
  await canvasShot(page, `r2-existing-shot-${width}.png`);
  await advance(page);
  assert.equal((await state(page)).shipExplosion, 1);
  assert.equal((await state(page)).shots, 0);
  await sprite(page, 'explosion0.png', 0, 100);

  await button(page, 'Reuse shot slot');
  await advance(page);
  let observed = await state(page);
  assert.ok(observed.shipExplosion === 1 && observed.shots === 3 && observed.shotX === 90);
  assert.ok(observed.shot1X === 146 && observed.shot2X === 156);
  await sprite(page, 'laser0.png', 90, 113, { occluded: [[101, 100, 129, 126]] });

  await button(page, 'Exhausted special');
  for (const lives of [0, -1, -2]) {
    await advance(page);
    assert.equal((await state(page)).orangeLives, lives);
    assert.equal((await state(page)).orangeDeath, 0);
  }
  await advance(page, 4);
  observed = await state(page);
  assert.ok(observed.orangeActive === 1 && observed.orangeDeath === 4 && observed.orangeMarker === 6);
  await sprite(page, 'e2.png', 5, 100, { occluded: [[observed.blueX!, 110, observed.blueX! + 319, 142], [observed.darkX!, 120, observed.darkX! + 319, 152]] });
  await canvasShot(page, `r3-seventh-step-${width}.png`);
  await freeze(page);
  await redraws(page);
  await advance(page);
  assert.equal((await state(page)).orangeLives, -3);
  assert.equal((await state(page)).orangeDeath, 0);
  await advance(page);
  assert.equal((await state(page)).orangeLives, -4);
  assert.equal((await state(page)).orangeDeath, 0);
  await button(page, 'Stop special contacts');
  for (let step = 1; step < 6; step++) {
    await advance(page);
    assert.equal((await state(page)).orangeActive, 1);
    assert.equal((await state(page)).orangeDeath, step);
    await sprite(page, step < 3 ? 'e1.png' : 'e2.png', 5, 100);
  }
  const before = (await bitmap(page)).crop(5, 100, 176, 132).rgbBytes();
  await advance(page);
  assert.equal((await state(page)).orangeActive, 0);
  assert.equal((await state(page)).orangeMarker, 0);
  assert.ok(!(await bitmap(page)).crop(5, 100, 176, 132).rgbBytes().equals(before));
  await canvasShot(page, `r3-six-steps-after-last-hit-${width}.png`);
  console.log(`PASS R1 eight fatal boundaries; R2 new/existing/reused shots; R3 reapplication and six-step cleanup at ${width}px`);
}

async function main(): Promise<void> {
  journeyArguments(import.meta.filename, {});
  mkdirSync(EVIDENCE, { recursive: true });
  await servedBuild({ fixture: path.join(ROOT, 'tests/subchief.kf') }, (url) => servedBuild({}, async (appUrl) => {
    const browser = await launch();
    try {
      for (const width of [320, 1200]) {
        const page = await browser.newPage({ viewport: { width, height: 1000 }, hasTouch: true });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await pausedClock(page);
        await page.goto(url);
        await journey(page, width);
        await repairJourney(page, width);
        assert.deepEqual(errors, []);
        await page.close();
        const app = await browser.newPage({ viewport: { width, height: 1000 } });
        await pausedClock(app);
        await app.goto(appUrl);
        await button(app, 'Pular créditos');
        await button(app, 'Novo Jogo');
        await advance(app, 10);
        await app.screenshot({ path: path.join(EVIDENCE, `app-${width}.png`) });
        await app.close();
      }
      console.log('PASS midpoint combat, three shots, invulnerability, real special controls, ten explosion sprites, resumed track, defeat and new game');
      console.log(`PASS Chrome ${browser.version()} at 320 and 1200 pixels; pause and repaint preserve simulation`);
    } finally {
      await browser.close();
    }
  }));
}

if (import.meta.main) await main();
