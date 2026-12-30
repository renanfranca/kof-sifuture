import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import type { Page } from 'playwright';

import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { sprite } from './browser-stage.ts';
import { advance, bitmap, button, freeze as frozenBy, gamePicture, openLoaded, pausedClock, redraws as redrawnBy, spriteMatches, startMatch, statusOf } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const EVIDENCE = path.join(ROOT, '.agent/tmp/boss-browser');

const state = (page: Page) => statusOf(page, '#boss-status', /(\w+):(-?\d+)/g);
const redraws = (page: Page) => redrawnBy(page, state);
const freeze = (page: Page) => frozenBy(page, state);
const canvasShot = (page: Page, name: string) => gamePicture(page).screenshot({ path: path.join(EVIDENCE, name) });

const UNDER_SPARKS = 0.75;
const LANCE_WIDTHS = [3, 8, 13, 15];

async function bossSprite(page: Page): Promise<void> {
  const s = await state(page);
  const name = ['bos.png', 'bos1.png', 'bos2.png'][s.sprite!]!;
  spriteMatches(await bitmap(page), name, s.x!, s.y!, UNDER_SPARKS);
}

async function journey(page: Page, width: number): Promise<void> {
  assert.equal((await state(page)).position, 145);
  assert.equal((await state(page)).phase, 0);
  await advance(page);
  assert.equal((await state(page)).position, 147);
  assert.equal((await state(page)).phase, 1);
  await advance(page, 10);
  assert.equal((await state(page)).position, 147);
  await freeze(page);
  await redraws(page);

  await button(page, 'Encounter');
  await advance(page);
  assert.equal((await state(page)).x, 121);
  assert.equal((await state(page)).y, 101);
  await bossSprite(page);
  await canvasShot(page, `normal-${width}.png`);
  for (const [label, phase, hp] of [['Fury', 2, 44], ['Frenzy', 3, 19]] as const) {
    await button(page, label);
    await advance(page);
    assert.equal((await state(page)).phase, phase);
    assert.equal((await state(page)).hp, hp);
    await advance(page);
    await bossSprite(page);
    await canvasShot(page, `${label.toLowerCase()}-${width}.png`);
    await redraws(page);
    await freeze(page);
  }
  await advance(page, 3);
  assert.equal((await state(page)).sprite, 1);
  await bossSprite(page);
  await advance(page, 4);
  assert.equal((await state(page)).sprite, 2);
  await bossSprite(page);

  await button(page, 'Shots');
  await advance(page);
  let s = await state(page);
  assert.ok(s.shots === 1 && s.shotX === 151 && s.shotFrame === 0);
  for (const growth of [0, 1, 2]) {
    if (growth > 0) await advance(page, 6);
    s = await state(page);
    assert.equal(s.shotFrame, growth);
    if (growth > 0) await sprite(page, `urchin-grown-${growth * 4 + s.steps! % 4}.png`, s.shotX! - 4, s.shotY! - 6, { occluded: [[s.x!, s.y!, s.x! + 40, s.y! + 51]] });
  }
  await canvasShot(page, `shots-${width}.png`);
  await advance(page, 19);
  assert.equal((await state(page)).shots, 2);

  await button(page, 'Boss special');
  await advance(page);
  const startX = (await state(page)).specialX;
  for (let step = 0; step < 18; step++) {
    const frame = Math.floor(step / 3);
    s = await state(page);
    assert.ok(s.special === 1 && s.specialFrame === frame && s.specialX === startX);
    if (step >= 14) await sprite(page, `lance-out-${Math.floor((step - 12) / 2)}.png`, startX! + 13 - LANCE_WIDTHS[Math.floor((step - 12) / 2)]!, s.specialY! - 4);
    await redraws(page);
    await advance(page);
  }
  s = await state(page);
  assert.ok(s.specialFrame === 6 && s.specialX === startX);
  await sprite(page, 'lance-out-3.png', startX! + 13 - LANCE_WIDTHS[3]!, s.specialY! - 4);
  await canvasShot(page, `special-${width}.png`);
  await freeze(page);
  await advance(page);
  assert.equal((await state(page)).specialX, startX! - 10);

  await button(page, 'Body contact');
  await advance(page);
  assert.equal((await state(page)).shipExplosion, 1);
  assert.equal((await state(page)).hp, 79);
  assert.equal((await state(page)).level, 0);
  await button(page, 'Invulnerable contact');
  await advance(page);
  assert.equal((await state(page)).shipExplosion, 0);
  assert.equal((await state(page)).hp, 100);
  for (const [label, x] of [['New shot', 78], ['Moving shot', 47]] as const) {
    await button(page, label);
    await advance(page);
    assert.equal((await state(page)).shipExplosion, 0);
    assert.equal((await state(page)).shotX, x);
    await redraws(page);
    await advance(page);
    assert.equal((await state(page)).shipExplosion, 1);
    assert.equal((await state(page)).shots, 0);
  }
  await button(page, 'Reused shot');
  await advance(page);
  assert.equal((await state(page)).shipExplosion, 1);
  assert.equal((await state(page)).shots, 2);
  assert.equal((await state(page)).shotX, 78);
  await redraws(page);
  await button(page, 'Special boundary');
  assert.equal((await state(page)).specialFrame, 5);
  await advance(page);
  assert.equal((await state(page)).specialFrame, 6);
  assert.equal((await state(page)).shipExplosion, 0);
  await advance(page);
  assert.equal((await state(page)).shipExplosion, 1);
  assert.equal((await state(page)).special, 0);
  await button(page, 'Absorbed meteors');
  await advance(page);
  assert.equal((await state(page)).meteorHit, 1);
  assert.equal((await state(page)).meteorX, 120);
  assert.equal((await state(page)).score, 0);
  assert.equal((await state(page)).hp, 100);
  await canvasShot(page, `absorbed-${width}.png`);
  await button(page, 'Player special');
  await page.locator('#game-keyboard').click();
  await page.keyboard.down('1');
  await page.keyboard.down('1');
  await advance(page, 40);
  await page.keyboard.up('1');
  assert.equal((await state(page)).charges, 1);
  assert.ok((await state(page)).hp! < 100);

  await button(page, 'Fatal laser');
  await advance(page);
  s = await state(page);
  assert.ok(s.score === 1650 && s.lifetime === 30 && s.normalSteps === 35);
  assert.ok(s.clock === 12 && s.shots === 0 && s.explosionSteps === 0);
  await sprite(page, '0.png', 4, 17);
  await redraws(page);
  await canvasShot(page, `explosion0-${width}.png`);
  for (let step = 1; step < 28; step++) {
    await advance(page);
    s = await state(page);
    assert.ok(s.explosionSteps === step && s.position === 147 && s.score === 1650);
    if ([1, 25, 27].includes(step)) {
      await canvasShot(page, `explosion-step${step}-${width}.png`);
      await freeze(page);
      await redraws(page);
    }
  }
  await advance(page);
  assert.equal((await state(page)).phase, 0);
  assert.equal((await state(page)).shots, 0);
  assert.equal((await state(page)).special, 0);
  await advance(page, 289);
  assert.equal((await state(page)).position, 175);
  assert.equal((await state(page)).result, 0);
  for (const [digit, x] of [['1', 4], ['6', 13], ['5', 22], ['0', 31]] as const) {
    await sprite(page, `${digit}.png`, x, 17, { occluded: [[x + 9, 17, x + 20, 30]] });
  }
  await advance(page);
  assert.equal((await state(page)).position, 176);
  assert.equal((await state(page)).result, 1);
  assert.equal((await state(page)).lives, 3);
  await advance(page, 13);
  assert.ok((await state(page)).playerShots! > 0);
  await button(page, 'Concluir contagem');
  await advance(page);
  assert.equal((await state(page)).displayed, 1650);
  await button(page, 'Voltar ao menu');
  await startMatch(page);
  await advance(page);
  assert.equal((await state(page)).phase, 0);
  assert.equal((await state(page)).hp, 100);
  assert.equal((await state(page)).level, 0);

  await button(page, 'Defeat');
  await advance(page);
  assert.equal((await state(page)).result, 1);
  assert.equal((await state(page)).score, 17);
  assert.equal((await state(page)).lives, 0);
  const x = (await state(page)).x;
  await advance(page, 80);
  assert.equal((await state(page)).hp, 1);
  assert.equal((await state(page)).score, 17);
  assert.equal((await state(page)).lives, 0);
  assert.equal((await state(page)).playerShots, 0);
  assert.notEqual((await state(page)).x, x);
  await redraws(page);
  await canvasShot(page, `defeat-${width}.png`);

  await button(page, 'Complete journey');
  s = await state(page);
  assert.ok(s.result === 1 && s.position === 176 && s.phase === 0);
  await button(page, 'Complete journey');
  assert.deepEqual(await state(page), s);
  await canvasShot(page, `result-${width}.png`);
  console.log(`PASS boss entry, phases, shots, special, damage, 28-step explosion, pause, result and seeded replay at ${width}px; ${s.steps} steps, score ${s.score}`);
}

async function main(): Promise<void> {
  journeyArguments(import.meta.filename, {});
  mkdirSync(EVIDENCE, { recursive: true });
  await servedBuild({ fixture: path.join(ROOT, 'tests/boss.kf') }, async (url) => {
    const browser = await launch();
    try {
      console.log('Chrome', browser.version());
      for (const width of [360, 1200]) {
        const page = await browser.newPage({ viewport: { width, height: 1100 }, hasTouch: true });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await pausedClock(page);
        await openLoaded(page, url);
        await journey(page, width);
        assert.deepEqual(errors, []);
        await page.close();
      }
    } finally {
      await browser.close();
    }
  });
}

if (import.meta.main) {
  enterOwnCpuGroup();
  await main();
}
