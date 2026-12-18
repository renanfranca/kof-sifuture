import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Page } from 'playwright';

import { sprite } from './browser-stage.ts';
import { advance, button, freeze as frozenBy, pausedClock, redraws as redrawnBy, statusOf } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const EVIDENCE = path.join(ROOT, '.agent/tmp/boss-browser');

const state = (page: Page) => statusOf(page, '#boss-status', /(\w+):(-?\d+)/g);
const redraws = (page: Page) => redrawnBy(page, state);
const freeze = (page: Page) => frozenBy(page, state);
const canvasShot = (page: Page, name: string) => page.locator('canvas:visible').screenshot({ path: path.join(EVIDENCE, name) });

async function bossSprite(page: Page): Promise<void> {
  const s = await state(page);
  const name = ['bos.png', 'bos1.png', 'bos2.png'][s.sprite!]!;
  await sprite(page, name, s.x!, s.y!);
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
  await sprite(page, 'shoot0.png', 151, 101, { occluded: [[165, 101, 205, 152]] });
  await advance(page, 2);
  s = await state(page);
  assert.equal(s.shotFrame, 1);
  await sprite(page, 'shoot1.png', s.shotX!, s.shotY!, { occluded: [[165, s.y!, 205, s.y! + 51]] });
  await advance(page, 2);
  s = await state(page);
  assert.equal(s.shotFrame, 2);
  await sprite(page, 'shoot2.png', s.shotX!, s.shotY!, { occluded: [[165, s.y!, 205, s.y! + 51]] });
  await canvasShot(page, `shots-${width}.png`);
  await advance(page, 27);
  assert.equal((await state(page)).shots, 2);

  await button(page, 'Boss special');
  await advance(page);
  const startX = (await state(page)).specialX;
  for (let step = 0; step < 18; step++) {
    const frame = Math.floor(step / 3);
    s = await state(page);
    assert.ok(s.special === 1 && s.specialFrame === frame && s.specialX === startX);
    await sprite(page, `esp${frame}.png`, s.specialX!, s.specialY!, { occluded: [[s.x!, s.y!, s.x! + 40, s.y! + 51]] });
    await redraws(page);
    await advance(page);
  }
  s = await state(page);
  assert.ok(s.specialFrame === 6 && s.specialX === startX);
  await sprite(page, 'esp6.png', s.specialX!, s.specialY!, { occluded: [[s.x!, s.y!, s.x! + 40, s.y! + 51]] });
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
    await sprite(page, 'explosion0.png', label === 'New shot' ? 40 : 0, 100);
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
  await sprite(page, 'explosion0.png', 0, 100);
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
  assert.ok(s.explosionX === 121 && s.explosionY === 101);
  await sprite(page, 'explosion0.png', 121, 101, { occluded: [[125, 100, 130, 125]] });
  for (const [digit, x] of [['1', 112], ['6', 128], ['5', 144], ['0', 160]] as const) {
    await sprite(page, `${digit}.png`, x, 0);
  }
  await redraws(page);
  await canvasShot(page, `explosion0-${width}.png`);
  const offsets = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 25, 28, 31, 34, 37, 40, 45, 50, 55, 60, 65];
  for (const [index, offset] of offsets.entries()) {
    const step = index + 1;
    await advance(page);
    s = await state(page);
    const frame = 1 + Math.floor((step - 1) / 3);
    assert.ok(s.explosionSteps === step && s.explosionFrame === frame);
    assert.ok(s.explosionX === 121 - offset && s.position === 147 && s.score === 1650);
    await sprite(page, `explosion${frame}.png`, 121 - offset, 101);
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
  await button(page, 'Novo Jogo');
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
  const names = ['bos', 'bos1', 'bos2', ...[0, 1, 2, 3].map((index) => `shoot${index}`), ...[0, 1, 2, 3, 4, 5, 6].map((index) => `esp${index}`)];
  for (const name of names) {
    const actual = readFileSync(path.join(ROOT, 'assets', `${name}.png`));
    const historical = readFileSync(path.join('/home/renanfranca/projects/sifuture/res', `${name}.png`));
    assert.ok(actual.equals(historical), name);
  }
  writeFileSync(path.join(EVIDENCE, 'asset-sha256.txt'), `${names.map((name) =>
    `${createHash('sha256').update(readFileSync(path.join(ROOT, 'assets', `${name}.png`))).digest('hex')}  ${name}.png`).join('\n')}\n`);
  await servedBuild({ fixture: path.join(ROOT, 'tests/boss.kf') }, async (url) => {
    const browser = await launch();
    try {
      console.log('Chrome', browser.version());
      for (const width of [320, 1200]) {
        const page = await browser.newPage({ viewport: { width, height: 1100 }, hasTouch: true });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await pausedClock(page);
        await page.goto(url);
        await journey(page, width);
        assert.deepEqual(errors, []);
        await page.close();
      }
    } finally {
      await browser.close();
    }
  });
}

if (import.meta.main) await main();
