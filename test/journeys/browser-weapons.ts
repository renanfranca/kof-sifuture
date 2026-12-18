import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { Locator, Page } from 'playwright';

import { recordKeyboard, tabTo } from './browser.ts';
import { TouchContacts } from './browser-controls.ts';
import { advance, bitmap, exactButton, pausedClock, statusOf } from './fixture-page.ts';
import { fromFile, roundHalfEven, sameRgb, type Picture, type Rgb } from './image.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, pageFunction, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const EVIDENCE = path.join(ROOT, '.agent/tmp/background-items-weapons');

function spriteMatches(actual: Picture, name: string, x: number, y: number): void {
  const sprite = fromFile(path.join(ROOT, 'assets', name));
  const included: Array<[number, number, Rgb]> = [];
  for (let py = 0; py < sprite.height; py++) {
    for (let px = 0; px < sprite.width; px++) {
      if (sprite.rgba(px, py)[3] === 255 && 0 <= x + px && x + px < 176 && 0 <= y + py && y + py < 220) included.push([px, py, sprite.rgb(px, py)]);
    }
  }
  const samples = included.filter((_sample, index) => index % 3 === 0);
  assert.ok(samples.length > 0, name);
  const matches = samples.filter(([px, py, rgb]) => sameRgb(actual.rgb(x + px, y + py), rgb)).length;
  assert.ok(matches >= samples.length * 0.9, JSON.stringify([name, x, y, matches, samples.length]));
}

function translucentBlasterMatches(actual: Picture, x: number, y: number, offset: number): void {
  const sprite = fromFile(path.join(ROOT, 'assets/ylwBlaster07.png'));
  const background = fromFile(path.join(ROOT, 'assets/background.png'));
  let samples = 0;
  for (let py = 0; py < 15; py++) {
    for (let px = 0; px < sprite.width; px++) {
      const rgba = sprite.rgba(px, py);
      if (rgba[3] === 0) continue;
      const under = background.rgb((x + px + offset) % 60, (((y + py - 30) % 60) + 60) % 60);
      const expected = [0, 1, 2].map((c) => roundHalfEven(rgba[c]! * rgba[3] / 255 + under[c]! * (1 - rgba[3] / 255)));
      const observed = actual.rgb(x + px, y + py);
      assert.ok(observed.every((value, channel) => Math.abs(value - expected[channel]!) <= 1), JSON.stringify([observed, expected]));
      samples += 1;
    }
  }
  assert.ok(samples > 50);
}

function backgroundMatches(actual: Picture, offset: number): void {
  const sprite = fromFile(path.join(ROOT, 'assets/background.png'));
  for (let y = 42; y < 50; y++) {
    for (let x = 0; x < 176; x++) {
      assert.deepEqual(actual.rgb(x, y), sprite.rgb((x + offset) % 60, y - 30));
    }
  }
}

const status = (page: Page) => statusOf(page, '#test-status', /(lives|level|charges|x|y|steps):(\d+)/g);

async function collect(page: Page, count = 5): Promise<void> {
  for (let item = 0; item < count; item++) await exactButton(page, 'Collect evolution').click();
  await advance(page);
}

async function withScene(browser: JourneyBrowser, url: string, use: (page: Page) => Promise<void>, width = 800): Promise<void> {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: true });
  try {
    const page = await context.newPage();
    await recordKeyboard(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await pausedClock(page);
    await page.goto(url);
    await advance(page);
    await use(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function itemsBackgroundAndLife(browser: JourneyBrowser, url: string): Promise<void> {
  await withScene(browser, url, async (page) => {
    let actual = await bitmap(page);
    backgroundMatches(actual, 5);
    spriteMatches(actual, 'iten0.png', 99, 50);
    spriteMatches(actual, 'life0.png', 129, 150);
    await advance(page);
    actual = await bitmap(page);
    spriteMatches(actual, 'iten1.png', 98, 50);
    spriteMatches(actual, 'life1.png', 128, 150);
    await advance(page, 18);
    spriteMatches(await bitmap(page), 'life10.png', 110, 150);
    await advance(page, 2);
    spriteMatches(await bitmap(page), 'life9.png', 108, 150);
    await advance(page, 18);
    spriteMatches(await bitmap(page), 'life0.png', 90, 150);
    const before = (await bitmap(page)).crop(0, 0, 176, 30).rgbBytes();
    await exactButton(page, 'Collect life').click();
    spriteMatches(await bitmap(page), 'effect0.png', 49, 84);
    await advance(page, 2);
    spriteMatches(await bitmap(page), 'effect1.png', 47, 84);
    await advance(page, 2);
    spriteMatches(await bitmap(page), 'effect2.png', 45, 84);
    assert.equal((await status(page)).lives, 4);
    assert.ok(!(await bitmap(page)).crop(0, 0, 176, 30).rgbBytes().equals(before));
    await advance(page, 2);
    assert.equal((await status(page)).lives, 4);
    await exactButton(page, 'Pausar').click();
    const frozen = (await bitmap(page)).rgbBytes();
    const steps = (await status(page)).steps;
    await advance(page, 20);
    assert.ok((await bitmap(page)).rgbBytes().equals(frozen));
    assert.equal((await status(page)).steps, steps);
    for (let repaint = 0; repaint < 3; repaint++) await exactButton(page, 'Repaint').click();
    assert.ok((await bitmap(page)).rgbBytes().equals(frozen));
  });
  console.log('PASS background tiling, item animation, three collection frames, lives 3 to 4 and paused redraw');
}

async function weaponFrames(browser: JourneyBrowser, url: string): Promise<void> {
  await withScene(browser, url, async (page) => {
    await collect(page, 1);
    const remaining = 13 - (await status(page)).steps!;
    await advance(page, remaining);
    await exactButton(page, 'Move ship down').click();
    spriteMatches(await bitmap(page), 'laser00.png', 60, 108);
    await advance(page);
    spriteMatches(await bitmap(page), 'laser00.png', 65, 108);
    await advance(page);
    spriteMatches(await bitmap(page), 'laser01.png', 70, 108);
    await advance(page, 2);
    spriteMatches(await bitmap(page), 'laser02.png', 80, 108);
  });
  await withScene(browser, url, async (page) => {
    await exactButton(page, 'Blaster scene').click();
    spriteMatches(await bitmap(page), 'ylwBlaster00.png', 40, 100);
    for (const [name, x] of [['ylwBlaster00.png', 45], ['ylwBlaster01.png', 50],
      ['ylwBlaster02.png', 55], ['ylwBlaster03.png', 58], ['ylwBlaster08.png', 63]] as const) {
      await advance(page);
      spriteMatches(await bitmap(page), name, x, 100);
    }
    await exactButton(page, 'Blaster impact').click();
    await exactButton(page, 'Blaster impact').click();
    spriteMatches(await bitmap(page), 'ylwBlaster04.png', 73, 100);
    for (const [name, x, y] of [['ylwBlaster05.png', 75, 86], ['ylwBlaster06.png', 77, 85]] as const) {
      await advance(page);
      spriteMatches(await bitmap(page), name, x, y);
    }
    await advance(page);
    translucentBlasterMatches(await bitmap(page), 80, 85, ((await status(page)).steps! * 5) % 60);
  });
  await withScene(browser, url, async (page) => {
    await collect(page, 5);
    spriteMatches(await bitmap(page), 'especialActivated1.png', 50, 21);
    await exactButton(page, 'Especial').click();
    await exactButton(page, 'Blaster scene').click();
    await advance(page, 54);
    spriteMatches(await bitmap(page), 'e3.png', 5, 94);
    await advance(page, 16);
    spriteMatches(await bitmap(page), 'e0.png', -288, 40);
    spriteMatches(await bitmap(page), 'e6.png', -288, 160);
  });
  await withScene(browser, url, async (page) => {
    await collect(page, 5);
    await exactButton(page, 'Especial').click();
    await exactButton(page, 'Special impact').click();
    spriteMatches(await bitmap(page), 'e4.png', 6, 94);
    for (let hit = 0; hit < 9; hit++) await exactButton(page, 'Special impact').click();
    await advance(page, 3);
    spriteMatches(await bitmap(page), 'e5.png', 6, 94);
  });
  for (const [button, hitFrame, deathFrame, y] of [['Orange impact', 'e1.png', 'e2.png', 40], ['Dark impact', 'e7.png', 'e8.png', 160]] as const) {
    await withScene(browser, url, async (page) => {
      await collect(page, 5);
      await exactButton(page, 'Especial').click();
      await exactButton(page, button).click();
      spriteMatches(await bitmap(page), hitFrame, 5, y);
      for (let hit = 0; hit < 9; hit++) await exactButton(page, button).click();
      await advance(page, 3);
      spriteMatches(await bitmap(page), deathFrame, 5, y);
    });
  }
  console.log('PASS animated laser, blaster launch/impact and all special colors with hit/death frames');
}

const isFocused = (locator: Locator) => locator.evaluate(pageFunction('button => button === document.activeElement'));
const opacityOf = (locator: Locator) => locator.evaluate(pageFunction('button => getComputedStyle(button).opacity'));

async function keyboardEdges(browser: JourneyBrowser, url: string): Promise<void> {
  for (const width of [320, 1200]) {
    for (const receiver of ['game-action', 'game-continue']) {
      await withScene(browser, url, async (page) => {
        const evolution = exactButton(page, 'Collect evolution');
        for (let press = 0; press < 24; press++) {
          await page.keyboard.press('Tab');
          if (await evolution.evaluate(pageFunction('n => n === document.activeElement'))) break;
        }
        assert.ok(await evolution.evaluate(pageFunction('n => n === document.activeElement')));
        for (let press = 0; press < 5; press++) await page.keyboard.press('Space');
        await advance(page);
        assert.equal((await status(page)).charges, 2);
        await tabTo(page, 'game-action');
        if (receiver === 'game-continue') {
          await page.keyboard.press('Enter');
          await tabTo(page, receiver);
          await page.keyboard.down('1');
          await page.keyboard.press('Enter');
          assert.equal(await page.locator('#game-continue').innerText(), 'Teclado do jogo');
          await page.keyboard.down('1');
          await advance(page);
          assert.equal((await status(page)).charges, 2);
          await page.keyboard.up('1');
        }
        assert.equal(await page.evaluate('document.activeElement.id'), receiver);
        await page.keyboard.down('1');
        await advance(page);
        assert.equal((await status(page)).charges, 1, receiver);
        await page.keyboard.down('1');
        await advance(page, 69);
        const actual = await bitmap(page);
        spriteMatches(actual, 'e0.png', -288, 40);
        spriteMatches(actual, 'e3.png', 101, 94);
        spriteMatches(actual, 'e6.png', -288, 160);
        await page.screenshot({ path: path.join(EVIDENCE, `keyboard-${receiver}-${width}.png`), fullPage: true });
        await page.keyboard.down('1');
        await advance(page, 100);
        assert.equal((await status(page)).charges, 1);
        assert.ok(await exactButton(page, 'Especial').isEnabled());
        await page.keyboard.down('1');
        await advance(page);
        assert.equal((await status(page)).charges, 1);
        await page.keyboard.up('1');
        await page.keyboard.down('1');
        await advance(page);
        assert.equal((await status(page)).charges, 0);
        await page.keyboard.up('1');
        assert.equal(await page.evaluate('pointerdowns'), 0);
        assert.ok(await page.evaluate("keyboardEvents.filter(e => e[1] === '1').every(e => e[2] === '" + receiver + "')"));
      }, width);
      console.log(`PASS 1 on ${receiver}: two charges→one, three beam sprites, held/repeat through availability stays one, fresh press→zero; zero pointerdowns at ${width}px`);
    }
  }
  await withScene(browser, url, async (page) => {
    await collect(page, 5);
    const overlay = page.locator('#game-keyboard');
    await overlay.focus();
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('1');
    await advance(page, 2);
    assert.equal((await status(page)).x, 50);
    assert.equal((await status(page)).charges, 1);
    assert.ok(await isFocused(overlay));
    await page.keyboard.up('1');
    await page.keyboard.up('ArrowRight');
  });
  for (const key of ['1', 'Enter', 'Space']) {
    await withScene(browser, url, async (page) => {
      await collect(page, 5);
      const special = exactButton(page, 'Especial');
      await exactButton(page, '→').focus();
      await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 2, key);
      await special.focus();
      await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 2, key);
      await page.keyboard.up(key);
      await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 1, key);
      await page.keyboard.up(key);
    });
  }
  for (const key of ['1', 'Enter', 'Space']) {
    await withScene(browser, url, async (page) => {
      await collect(page, 5);
      const special = exactButton(page, 'Especial');
      await special.focus();
      await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 1);
      assert.ok(await isFocused(special), key);
      assert.ok(await special.isEnabled(), key);
      assert.equal(await opacityOf(special), '0.5', key);

      await page.keyboard.up(key);
      assert.ok(await special.isDisabled(), key);
      await advance(page, 170);
      assert.ok(await special.isEnabled(), key);
      assert.equal(await opacityOf(special), '1', key);
      await special.focus();
      await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 0, key);
      await page.keyboard.up(key);
    });
  }
  for (const destination of ['#game-keyboard', 'button:has-text("→")']) {
    await withScene(browser, url, async (page) => {
      await collect(page, 5);
      const special = exactButton(page, 'Especial');
      await special.focus();
      await page.keyboard.down('Space');
      await advance(page);
      assert.equal((await status(page)).charges, 1);

      await page.locator(destination).focus();
      assert.ok(await special.isDisabled());
      await page.keyboard.up('Space');
      await advance(page, 170);
      await special.focus();
      await page.keyboard.down('Space');
      await advance(page);
      assert.equal((await status(page)).charges, 0, destination);
      await page.keyboard.up('Space');
    });
  }
  await withScene(browser, url, async (page) => {
    await collect(page, 6);
    const overlay = page.locator('#game-keyboard');
    await overlay.focus();
    await page.keyboard.down('1');
    await advance(page);
    assert.equal((await status(page)).charges, 2);
    await page.keyboard.down('1');
    await advance(page, 170);
    assert.equal((await status(page)).charges, 2);
    await page.keyboard.down('1');
    await advance(page);
    assert.equal((await status(page)).charges, 2);
    await page.keyboard.up('1');
    await page.keyboard.down('1');
    await advance(page);
    assert.equal((await status(page)).charges, 1);
    await page.keyboard.up('1');
  });
  await withScene(browser, url, async (page) => {
    const overlay = page.locator('#game-keyboard');
    await overlay.focus();
    await page.keyboard.down('1');
    await collect(page, 4);
    await overlay.focus();
    await page.keyboard.down('1');
    await advance(page);
    assert.equal((await status(page)).charges, 1);
    await page.keyboard.up('1');
    await page.keyboard.down('1');
    await advance(page);
    assert.equal((await status(page)).charges, 0);
    await page.keyboard.up('1');
  });
  await withScene(browser, url, async (page) => {
    await collect(page, 4);
    await exactButton(page, 'Make restarting').click();
    const overlay = page.locator('#game-keyboard');
    await overlay.focus();
    await page.keyboard.down('1');
    await advance(page, 45);
    await page.keyboard.down('1');
    await advance(page);
    assert.equal((await status(page)).charges, 1);
    await page.keyboard.up('1');
    await page.keyboard.down('1');
    await advance(page);
    assert.equal((await status(page)).charges, 0);
    await page.keyboard.up('1');
  });
  for (const key of ['1', 'Enter', 'Space']) {
    await withScene(browser, url, async (page) => {
      await collect(page, 5);
      const special = exactButton(page, 'Especial');
      await special.focus();
      await page.keyboard.down(key);
      await advance(page, 170);
      assert.ok(await isFocused(special), key);
      assert.ok(await special.isEnabled(), key);
      assert.equal(await opacityOf(special), '1', key);
      await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 1);
      await page.keyboard.up(key);
      await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 0);
      await page.keyboard.up(key);
    });
  }
  for (const releaseOrder of [['1', 'Enter', 'Space'], ['Space', '1', 'Enter'], ['Enter', 'Space', '1']]) {
    await withScene(browser, url, async (page) => {
      await collect(page, 5);
      const special = exactButton(page, 'Especial');
      await special.focus();
      for (const key of ['1', 'Enter', 'Space']) await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 1);
      for (const key of releaseOrder.slice(0, -1)) {
        await page.keyboard.up(key);
        assert.ok(await special.isEnabled(), JSON.stringify(releaseOrder));
        assert.ok(await isFocused(special), JSON.stringify(releaseOrder));
      }
      const last = releaseOrder.at(-1)!;
      await page.keyboard.up(last);
      assert.ok(await special.isDisabled(), JSON.stringify(releaseOrder));
      await advance(page, 170);
      assert.equal((await status(page)).charges, 1, JSON.stringify(releaseOrder));
      await special.focus();
      await page.keyboard.down(last);
      await advance(page);
      assert.equal((await status(page)).charges, 0, JSON.stringify(releaseOrder));
      await page.keyboard.up(last);
    });
  }
  await withScene(browser, url, async (page) => {
    await collect(page, 5);
    const special = exactButton(page, 'Especial');
    await special.focus();
    await page.keyboard.down('1');
    await page.keyboard.down('Enter');
    await page.keyboard.up('1');
    await advance(page, 170);
    assert.equal((await status(page)).charges, 1);
    assert.ok(await isFocused(special));
    await page.keyboard.down('Enter');
    await advance(page);
    assert.equal((await status(page)).charges, 1);
    await page.keyboard.up('Enter');
    await page.keyboard.down('Enter');
    await advance(page);
    assert.equal((await status(page)).charges, 0);
    await page.keyboard.up('Enter');
  });
  for (const key of ['1', 'Enter', 'Space']) {
    await withScene(browser, url, async (page) => {
      await collect(page, 5);
      const special = exactButton(page, 'Especial');
      await special.focus();
      await page.keyboard.down(key);
      await advance(page);
      await exactButton(page, 'Repaint').focus();
      assert.ok(await special.isDisabled(), key);
      await page.keyboard.up(key);
      await advance(page, 170);
      await special.focus();
      await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 1, key);
      await page.keyboard.up(key);
      await page.keyboard.down(key);
      await advance(page);
      assert.equal((await status(page)).charges, 0, key);
      await page.keyboard.up(key);
    });
  }
  console.log('PASS special focus retained until last release, cross-control keyup, simultaneous keys and outside-release lock');
  console.log('PASS key 1 and button keyboard repeat suppression, no queued attempts and native click deduplication');
}

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, index) => permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]));
}

const position = async (page: Page) => {
  const current = await status(page);
  return [current.x, current.y, current.charges];
};

async function simultaneousTouch(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence: unknown[] = [];
  for (const releaseOrder of permutations(['→', '↑', 'Especial'])) {
    await withScene(browser, url, async (page) => {
      await collect(page, 5);
      await exactButton(page, 'Center ship').click();
      await page.locator('canvas:visible').scrollIntoViewIfNeeded();
      await advance(page);
      assert.deepEqual(await position(page), [60, 100, 2]);
      const touch = await TouchContacts.open(page);
      await touch.press('→');
      await advance(page);
      assert.deepEqual((await position(page)).slice(0, 2), [65, 100]);
      await touch.press('↑');
      await advance(page);
      assert.deepEqual((await position(page)).slice(0, 2), [70, 95]);
      await touch.press('Especial');
      await advance(page);
      assert.deepEqual(await position(page), [75, 90, 1]);
      let x = 75;
      let y = 90;
      const snapshots: unknown[] = [];
      for (const label of releaseOrder) {
        await touch.release(label);
        await advance(page);
        x += touch.contacts.has('→') ? 5 : 0;
        y -= touch.contacts.has('↑') ? 5 : 0;
        const observed = await status(page);
        assert.ok(isDeepStrictEqual([observed.x, observed.y, observed.charges], [x, y, 1]), JSON.stringify([releaseOrder, label, observed]));
        snapshots.push({ released: label, x, y, charges: observed.charges });
      }
      await advance(page, 2);
      assert.deepEqual(await position(page), [x, y, 1]);
      evidence.push({ release_order: releaseOrder, snapshots, events: await touch.events() });
    });
  }
  await withScene(browser, url, async (page) => {
    await collect(page, 5);
    await exactButton(page, 'Center ship').click();
    await page.locator('canvas:visible').scrollIntoViewIfNeeded();
    const touch = await TouchContacts.open(page);
    await touch.press('→', '↑');
    await touch.press('Especial');
    await advance(page, 2);
    assert.deepEqual(await position(page), [70, 90, 1]);
    await touch.cancel();
    await advance(page, 170);
    assert.deepEqual(await position(page), [70, 90, 1]);
    await touch.press('Especial');
    await advance(page);
    assert.equal((await status(page)).charges, 0);
    await touch.release('Especial');
    evidence.push({ case: 'total-cancel-and-new-special', events: await touch.events() });
  });
  const destination = path.join(ROOT, '.agent/tmp/sifuture-controls');
  mkdirSync(destination, { recursive: true });
  writeFileSync(path.join(destination, 'special-touch-events.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log('PASS diagonal + third-finger special: six release orders, exact pointerup targets/ids, one charge, total cancel and new press');
}

type Box = { x: number; y: number; width: number; height: number };
type Presentation = { box: Box; writing_mode: string; text: string; id: string; text_box: Box };

function specialPresentation(special: Locator): Promise<Presentation> {
  return special.evaluate(pageFunction(`button => {
        const range = document.createRange();
        range.selectNodeContents(button);
        const text = range.getBoundingClientRect();
        const box = button.getBoundingClientRect();
        return {box: {x: box.x, y: box.y, width: box.width, height: box.height},
                writing_mode: getComputedStyle(button).writingMode,
                text: button.textContent, id: button.id,
                text_box: {x: text.x, y: text.y, width: text.width, height: text.height}};
    }`));
}

async function specialTouchExtent(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence: unknown[] = [];
  for (const width of [320, 1200]) {
    for (const [region, offset] of [['top', 8], ['middle', 110], ['bottom', 212]] as const) {
      await withScene(browser, url, async (page) => {
        await collect(page, 5);
        await page.locator('canvas:visible').scrollIntoViewIfNeeded();
        const special = exactButton(page, 'Especial');
        const presentation = await specialPresentation(special);
        const canvas = (await page.locator('canvas:visible').boundingBox())!;
        const point = { x: canvas.x + 176 + 16 + 28, y: canvas.y + offset };
        assert.equal((await status(page)).charges, 2);
        assert.ok(await special.isEnabled());
        assert.equal(await page.evaluate(pageFunction('p => document.elementFromPoint(p.x, p.y).id'), point), 'game-special');

        const touch = await TouchContacts.open(page);
        await touch.pressAt(new Map([['Especial', [point.x, point.y] as const]]));
        await advance(page);
        assert.equal((await status(page)).charges, 1);
        assert.ok(await special.isDisabled());
        assert.deepEqual(await specialPresentation(special), presentation);
        await advance(page, 3);
        assert.equal((await status(page)).charges, 1);
        await touch.release('Especial');
        await advance(page);
        assert.equal((await status(page)).charges, 1);
        await exactButton(page, 'Move ship down').click();
        await advance(page, 49);
        spriteMatches(await bitmap(page), 'e3.png', 5, 94);
        assert.equal((await status(page)).charges, 1);
        evidence.push({ viewport: width, region, point, charges_before: 2, charges_after: (await status(page)).charges,
          presentation, events: await touch.events() });
      }, width);
    }
  }
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(path.join(EVIDENCE, 'vertical-touch-extent.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log('PASS special touch at top/middle/bottom in 320/1200: actual game-special target, active beams, charges 2 -> 1, held/released without repeat');
}

async function layoutAndIndicator(browser: JourneyBrowser, url: string): Promise<void> {
  mkdirSync(EVIDENCE, { recursive: true });
  const releaseEvidence = path.join(ROOT, '.agent/tmp/special-key-release');
  mkdirSync(releaseEvidence, { recursive: true });
  for (const width of [320, 1200]) {
    await withScene(browser, url, async (page) => {
      const special = exactButton(page, 'Especial');
      assert.ok(await special.isDisabled());
      const presentation = await specialPresentation(special);
      const box = presentation.box;
      await collect(page, 5);
      assert.ok(await special.isEnabled());
      assert.deepEqual(await specialPresentation(special), presentation);
      await page.locator('#game-keyboard').focus();
      for (const label of ['↑', '←', '→', '↓', 'Especial', 'Pausar']) {
        await page.keyboard.press('Tab');
        assert.ok(await exactButton(page, label).evaluate(pageFunction('node => node === document.activeElement')), label);
      }
      const canvas = (await page.locator('canvas:visible').boundingBox())!;
      assert.deepEqual([box.width, box.height], [56, 220]);
      assert.equal(presentation.writing_mode, 'vertical-rl');
      assert.ok(presentation.text === 'Especial' && presentation.id === 'game-special');
      const text = presentation.text_box;
      assert.ok(text.height > text.width && text.width > 0);
      for (const [axis, size] of [['x', 'width'], ['y', 'height']] as const) {
        assert.ok(box[axis] <= text[axis] && text[axis] + text[size] <= box[axis] + box[size]);
        assert.ok(Math.abs(text[axis] + text[size] / 2 - box[axis] - box[size] / 2) <= 1);
      }
      writeFileSync(path.join(EVIDENCE, `vertical-presentation-${width}.json`), `${JSON.stringify(presentation, null, 2)}\n`);
      assert.ok(Math.abs(box.x - canvas.x - canvas.width - 16) <= 1);
      assert.ok(Math.abs(box.y - canvas.y) <= 1);
      assert.ok(Math.abs(box.y + box.height - canvas.y - canvas.height) <= 1);
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
      spriteMatches(await bitmap(page), 'especialActivated1.png', 50, 21);
      await page.screenshot({ path: path.join(EVIDENCE, `layout-${width}.png`), fullPage: true });
      await special.click();
      await advance(page);
      assert.equal((await status(page)).charges, 1);
      assert.ok(await special.isDisabled());
      assert.deepEqual(await specialPresentation(special), presentation);
      spriteMatches(await bitmap(page), 'especialActivated1.png', 50, 21);
      await exactButton(page, 'Pausar').click();
      assert.deepEqual(await specialPresentation(special), presentation);
      const frozen = (await bitmap(page)).rgbBytes();
      await advance(page, 20);
      assert.ok((await bitmap(page)).rgbBytes().equals(frozen));
      spriteMatches(await bitmap(page), 'especialActivated1.png', 50, 21);
    }, width);
    await withScene(browser, url, async (page) => {
      await collect(page, 5);
      const special = exactButton(page, 'Especial');
      await special.focus();
      const presentation = await specialPresentation(special);
      await page.keyboard.down('1');
      await advance(page);
      assert.ok(await special.isEnabled());
      assert.deepEqual(await specialPresentation(special), presentation);
      assert.equal(await opacityOf(special), '0.5');
      await page.screenshot({ path: path.join(releaseEvidence, `held-${width}.png`), fullPage: true });
      await page.keyboard.up('1');
      assert.ok(await special.isDisabled());
      assert.deepEqual(await specialPresentation(special), presentation);
      await page.screenshot({ path: path.join(releaseEvidence, `released-${width}.png`), fullPage: true });
      await advance(page, 170);
      assert.ok(await special.isEnabled());
      assert.deepEqual(await specialPresentation(special), presentation);
      assert.equal(await opacityOf(special), '1');
      await page.screenshot({ path: path.join(releaseEvidence, `available-${width}.png`), fullPage: true });
    }, width);
  }
  await withScene(browser, url, async (page) => {
    await collect(page, 5);
    await exactButton(page, 'Move ship up').click();
    const before = (await bitmap(page)).crop(80, 0, 176, 30).rgbBytes();
    await exactButton(page, 'Especial').click();
    await advance(page, 100);
    assert.ok((await bitmap(page)).crop(80, 0, 176, 30).rgbBytes().equals(before));
    spriteMatches(await bitmap(page), 'StageMiddle.png', 80, 0);
    spriteMatches(await bitmap(page), 'especialActivated1.png', 50, 21);
  });
  console.log('PASS 320/1200: special centered beside canvas, 56x220 vertical text, 16px gap; position retained through availability, firing, held key, release and pause');
}

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { kof: true });
  await servedBuild({ kof: args.kof, fixture: path.join(ROOT, 'tests/weapons.kf') }, async (url) => {
    const browser = await launch();
    try {
      await itemsBackgroundAndLife(browser, url);
      await weaponFrames(browser, url);
      await keyboardEdges(browser, url);
      await simultaneousTouch(browser, url);
      await layoutAndIndicator(browser, url);
      await specialTouchExtent(browser, url);
    } finally {
      await browser.close();
    }
  });
  await servedBuild({ kof: args.kof }, async (url) => {
    const browser = await launch();
    try {
      for (const width of [320, 1200]) {
        const page = await browser.newPage({ viewport: { width, height: 800 } });
        await pausedClock(page);
        await page.goto(url);
        await exactButton(page, 'Pular créditos').click();
        await advance(page);
        await exactButton(page, 'Novo Jogo').click();
        await advance(page, 45);
        assert.ok(await exactButton(page, 'Especial').isDisabled());
        await page.screenshot({ path: path.join(EVIDENCE, `application-${width}.png`), fullPage: true });
        await page.close();
      }
    } finally {
      await browser.close();
    }
  });
  console.log('PASS deterministic background, collection, weapon evolution and special journey in Chrome');
}

if (import.meta.main) await main();
