import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { CDPSession, Page } from 'playwright';

import { recordKeyboard, tabTo } from './browser.ts';
import { bitmap, exactButton, pausedClock } from './fixture-page.ts';
import { fromFile, sameRgb, type Rgb } from './image.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, pageFunction, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

const TOUCH_EVIDENCE: unknown[] = [];

const SHIP = fromFile(path.join(ROOT, 'assets/Middle.png'));
const SHIP_RIGHT = fromFile(path.join(ROOT, 'assets/Middle2.png'));

type Sample = readonly [number, number, Rgb];

function shipSamples(include: (x: number, y: number) => boolean, rgbAt: (x: number, y: number) => Rgb, every: number): Sample[] {
  const samples: Sample[] = [];
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 50; x++) {
      if (include(x, y)) samples.push([x, y, rgbAt(x, y)]);
    }
  }
  return samples.filter((_sample, index) => index % every === 0);
}

const SAMPLES = shipSamples((x, y) => SHIP.rgba(x, y)[3] === 255, (x, y) => SHIP.rgb(x, y), 7);
const JET_SAMPLES = shipSamples((x, y) => SHIP.rgba(x, y)[3] === 0 && SHIP_RIGHT.rgba(x, y)[3] === 255, (x, y) => SHIP_RIGHT.rgb(x, y), 3);

type Observation = [number | null, number | null, boolean | null];

async function shipObservation(page: Page): Promise<Observation> {
  const canvas = await bitmap(page);
  const [anchorX, anchorY, anchorRgb] = SAMPLES[0]!;
  const candidates: Array<[number, number, number]> = [];
  for (let top = 30; top < 201; top++) {
    for (let left = 0; left < 127; left++) {
      if (!sameRgb(canvas.rgb(left + anchorX, top + anchorY), anchorRgb)) continue;
      const matches = SAMPLES.filter(([x, y, rgb]) => sameRgb(canvas.rgb(left + x, top + y), rgb)).length;
      if (matches >= SAMPLES.length * 0.9) candidates.push([matches, left, top]);
    }
  }
  if (candidates.length === 0) return [null, null, null];
  const [, x, y] = candidates.reduce((best, candidate) => {
    for (let index = 0; index < 3; index++) {
      if (candidate[index] !== best[index]) return candidate[index]! > best[index]! ? candidate : best;
    }
    return best;
  });
  const jets = JET_SAMPLES.filter(([px, py, rgb]) => sameRgb(canvas.rgb(x + px, y + py), rgb)).length;
  return [x, y, jets >= JET_SAMPLES.length * 0.9];
}

type Run = (steps: number) => Promise<void>;

async function withControlPage(browser: JourneyBrowser, url: string, { touch = false, width = 800 }, use: (page: Page, run: Run) => Promise<void>): Promise<void> {
  const context = await browser.newContext({ viewport: { width, height: 700 }, hasTouch: touch, isMobile: touch });
  try {
    const page = await context.newPage();
    await recordKeyboard(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await pausedClock(page);
    await page.goto(url);
    await page.clock.runFor(30);
    assert.deepEqual(await shipObservation(page), [60, 100, false]);
    let cycles = 1;

    const run = async (steps: number) => {
      cycles += steps;
      assert.ok(cycles <= 40);
      await page.clock.runFor(steps * 30);
    };

    await use(page, run);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const observed = async (page: Page, expected: Observation) => assert.deepEqual(await shipObservation(page), expected);

async function keyboardOriginAndRelease(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, {}, async (page, run) => {
    const overlay = page.locator('#game-keyboard');
    await exactButton(page, '↓').focus();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [60, 100, false]);

    await overlay.focus();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [60, 100, false]);

    await exactButton(page, '↓').focus();
    await page.keyboard.up('ArrowRight');
    await overlay.focus();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [80, 100, true]);

    await page.keyboard.up('ArrowRight');
    await run(3);
    await observed(page, [80, 100, false]);
  });

  for (const width of [320, 1200]) {
    for (const reverse of [false, true]) {
      await withControlPage(browser, url, { width }, async (page, run) => {
        await page.evaluate('window.pointerdowns = 0; window.keyboardEvents = []');
        await tabTo(page, 'game-action');
        await page.keyboard.down('ArrowRight');
        await run(6);
        await observed(page, [90, 100, true]);

        await page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab');
        assert.notEqual(await page.evaluate('document.activeElement.id'), 'game-action');
        await run(6);
        await observed(page, [90, 100, false]);
        await tabTo(page, 'game-action', { reverse: !reverse });
        await page.keyboard.down('ArrowRight');
        await run(6);
        await observed(page, [90, 100, false]);

        await page.keyboard.up('ArrowRight');
        await page.keyboard.down('ArrowRight');
        await run(6);
        await observed(page, [120, 100, true]);
        await page.keyboard.up('ArrowRight');
        await run(6);
        await observed(page, [120, 100, false]);
        assert.equal(await page.evaluate('pointerdowns'), 0);
        assert.ok(await page.evaluate("keyboardEvents.filter(e => e[1] === 'ArrowRight').every(e => e[2] === 'game-action')"));
      });
    }
    console.log(`PASS primary blur stops x90, Tab/Shift+Tab return/repeat stays x90, observed release/fresh press reaches x120, zero pointerdowns at ${width}px`);
  }
}

async function opposingArrows(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, {}, async (page, run) => {
    await page.locator('#game-keyboard').click();
    await page.keyboard.down('ArrowRight');
    await run(3);
    await observed(page, [75, 100, true]);

    await page.keyboard.down('ArrowLeft');
    await run(2);
    await observed(page, [65, 100, false]);

    await page.keyboard.up('ArrowLeft');
    await run(2);
    await observed(page, [75, 100, true]);

    await page.keyboard.up('ArrowRight');
    await run(2);
    await observed(page, [75, 100, false]);
  });
}

async function tabKeepsLostReleaseBlocked(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, {}, async (page, run) => {
    const overlay = page.locator('#game-keyboard');
    await overlay.click();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [80, 100, true]);

    await page.mouse.click(500, 500);
    await run(4);
    await observed(page, [80, 100, false]);

    await page.keyboard.up('ArrowRight');
    await page.keyboard.press('Tab');
    assert.ok(await overlay.evaluate(pageFunction('node => document.activeElement === node')));
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [80, 100, false]);

    await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [100, 100, true]);

    await page.keyboard.up('ArrowRight');
    await run(2);
    await observed(page, [100, 100, false]);
  });
}

async function clickRearmsHeldArrow(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, {}, async (page, run) => {
    const overlay = page.locator('#game-keyboard');
    await overlay.click();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [80, 100, true]);

    await page.mouse.click(500, 500);
    await run(4);
    await observed(page, [80, 100, false]);

    await overlay.click();
    await run(4);
    await observed(page, [80, 100, false]);

    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [100, 100, true]);

    await page.keyboard.up('ArrowRight');
    await run(2);
    await observed(page, [100, 100, false]);
  });
}

async function clickRearmsAfterExternalRelease(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, {}, async (page, run) => {
    const overlay = page.locator('#game-keyboard');
    await overlay.click();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [80, 100, true]);

    await page.mouse.click(500, 500);
    await page.keyboard.up('ArrowRight');
    await run(4);
    await observed(page, [80, 100, false]);

    await overlay.click();
    await run(4);
    await observed(page, [80, 100, false]);

    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [100, 100, true]);

    await page.keyboard.up('ArrowRight');
    await run(2);
    await observed(page, [100, 100, false]);
  });
}

async function mousePadExitAndCancel(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, {}, async (page, run) => {
    const east = exactButton(page, '→');
    const box = (await east.boundingBox())!;
    await page.mouse.move(box.x + 24, box.y + 24);
    await page.mouse.down();
    await run(3);
    await observed(page, [75, 100, true]);

    await page.mouse.move(box.x + 150, box.y + 24);
    await run(3);
    await observed(page, [75, 100, false]);

    await page.mouse.move(box.x + 24, box.y + 24);
    await run(3);
    await observed(page, [75, 100, false]);
    await page.mouse.up();

    await east.dispatchEvent('pointerdown');
    await run(3);
    await observed(page, [90, 100, true]);

    await east.dispatchEvent('pointercancel');
    await run(3);
    await observed(page, [90, 100, false]);
  });
}

async function padOwnsMovement(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, {}, async (page, run) => {
    const overlay = page.locator('#game-keyboard');
    const east = exactButton(page, '→');
    const box = (await east.boundingBox())!;
    await overlay.click();
    await page.keyboard.down('ArrowLeft');
    await run(3);
    await observed(page, [45, 100, false]);

    await page.mouse.move(box.x + 24, box.y + 24);
    await page.mouse.down();
    assert.ok(await east.evaluate(pageFunction('node => document.activeElement === node')));
    await run(3);
    await observed(page, [60, 100, true]);

    await page.keyboard.down('ArrowUp');
    await run(3);
    await observed(page, [75, 100, true]);

    await page.mouse.up();
    await run(3);
    await observed(page, [75, 100, false]);

    await page.keyboard.down('ArrowLeft');
    await page.keyboard.down('ArrowUp');
    await run(3);
    await observed(page, [75, 100, false]);

    await overlay.focus();
    await page.keyboard.down('ArrowLeft');
    await run(3);
    await observed(page, [75, 100, false]);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('ArrowUp');
  });
}

async function touchPadDragReleaseAndCancel(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true }, async (page, run) => {
    const touch = await TouchContacts.open(page);
    await touch.press('→');
    await run(1);
    await observed(page, [65, 100, true]);
    await touch.drag('→', '↑');
    await run(1);
    await observed(page, [70, 100, true]);
    await touch.press('↓');
    await run(1);
    await observed(page, [75, 105, true]);
    await touch.release('→');
    await run(1);
    await observed(page, [75, 110, false]);
    await touch.cancel();
    await run(1);
    await observed(page, [75, 110, false]);
    await touch.press('←', '↑');
    await run(1);
    await observed(page, [70, 105, false]);
    await touch.cancel();
    await run(1);
    await observed(page, [70, 105, false]);
    await touch.press('→');
    await run(1);
    await observed(page, [75, 105, true]);
    await touch.release('→');
    await run(1);
    await observed(page, [75, 105, false]);
    TOUCH_EVIDENCE.push({ case: 'drag-cancel', events: await touch.events() });
  });
  console.log('PASS captured drag retains its initial arrow, selective release preserves other axis, total cancel permits new press');
}

async function touchClickRearmsArrow(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true }, async (page, run) => {
    const overlay = page.locator('#game-keyboard');
    await overlay.focus();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [80, 100, true]);

    await page.touchscreen.tap(500, 500);
    await page.keyboard.up('ArrowRight');
    await run(3);
    await observed(page, [80, 100, false]);

    await overlay.tap();
    await run(3);
    await observed(page, [80, 100, false]);

    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [100, 100, true]);

    await page.keyboard.up('ArrowRight');
    await run(2);
    await observed(page, [100, 100, false]);
  });
}

type ControlEvent = { type: string; label: string; id: number };
type Contact = { x: number; y: number; id: number };
type Point = readonly [number, number];

export class TouchContacts {
  readonly page: Page;
  readonly session: CDPSession;
  readonly contacts = new Map<string, Contact>();
  nextId = 1;
  readonly pointerIds = new Map<string, number>();

  private constructor(page: Page, session: CDPSession) {
    this.page = page;
    this.session = session;
  }

  static async open(page: Page): Promise<TouchContacts> {
    const touch = new TouchContacts(page, await page.context().newCDPSession(page));
    await page.evaluate(pageFunction(`() => {
            window.controlEvents = [];
            for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
                document.addEventListener(type, e => {
                    if (e.target.tagName === 'BUTTON') {
                        window.controlEvents.push({type, label: e.target.textContent, id: e.pointerId});
                    }
                }, true);
            }
        }`));
    return touch;
  }

  async events(): Promise<ControlEvent[]> {
    return this.page.evaluate('window.controlEvents');
  }

  async press(...labels: string[]): Promise<ControlEvent[]> {
    const points = new Map<string, Point>();
    for (const label of labels) {
      const box = (await exactButton(this.page, label).boundingBox())!;
      points.set(label, [box.x + box.width / 2, box.y + box.height / 2]);
    }
    return this.pressAt(points);
  }

  async pressAt(points: Map<string, Point>): Promise<ControlEvent[]> {
    const before = (await this.events()).length;
    for (const [label, [x, y]] of points) {
      assert.ok(!this.contacts.has(label));
      this.contacts.set(label, { x, y, id: this.nextId });
      this.nextId += 1;
    }
    await this.session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [...this.contacts.values()] });
    const received = (await this.events()).slice(before);
    assert.deepEqual(received.filter((event) => event.type === 'pointerdown').map((event) => event.label).sort(), [...points.keys()].sort(), JSON.stringify(received));
    for (const event of received) {
      if (event.type === 'pointerdown') this.pointerIds.set(event.label, event.id);
    }
    return received;
  }

  async release(label: string): Promise<void> {
    const before = (await this.events()).length;
    const point = this.contacts.get(label)!;
    this.contacts.delete(label);
    await this.session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [point] });
    const received = (await this.events()).slice(before);
    const pointerId = this.pointerIds.get(label);
    this.pointerIds.delete(label);
    assert.deepEqual(received.map((event) => [event.type, event.label, event.id]), [['pointerup', label, pointerId]], JSON.stringify(received));
  }

  async cancel(): Promise<void> {
    const before = (await this.events()).length;
    const labels = [...this.contacts.keys()].sort();
    await this.session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    const received = (await this.events()).slice(before);
    assert.deepEqual(received.filter((event) => event.type === 'pointercancel').map((event) => event.label).sort(), labels, JSON.stringify(received));
    this.contacts.clear();
  }

  async drag(label: string, destination: string): Promise<void> {
    const box = (await exactButton(this.page, destination).boundingBox())!;
    const contact = this.contacts.get(label)!;
    contact.x = box.x + box.width / 2;
    contact.y = box.y + box.height / 2;
    await this.session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [...this.contacts.values()] });
  }
}

async function touchOnCanvasAxis(browser: JourneyBrowser, url: string): Promise<void> {
  for (const width of [320, 1200]) {
    await withControlPage(browser, url, { touch: true, width }, async (page, run) => {
      const canvas = (await page.locator('canvas:visible').boundingBox())!;
      const north = (await exactButton(page, '↑').boundingBox())!;
      const point: Point = [canvas.x + canvas.width / 2, north.y + north.height / 2];
      const target = await page.evaluate(pageFunction('p => document.elementFromPoint(p[0], p[1]).textContent'), point);
      assert.ok(target === '↑', JSON.stringify([width, point, target]));

      const touch = await TouchContacts.open(page);
      await touch.pressAt(new Map([['↑', point]]));
      await run(1);
      await observed(page, [60, 95, false]);
      await run(1);
      await observed(page, [60, 90, false]);
      await touch.release('↑');
      await run(2);
      await observed(page, [60, 90, false]);
      TOUCH_EVIDENCE.push({ case: 'canvas-axis', viewport: width, point, after_one_step: [60, 95], stopped: [60, 90], events: await touch.events() });
    });
  }
  console.log('PASS touch on canvas axis at 320/1200: (60,100) -> (60,95), held -> (60,90), release stops');
}

async function touchDiagonals(browser: JourneyBrowser, url: string): Promise<void> {
  const cases = [['→', '↑', 5, -5], ['→', '↓', 5, 5], ['←', '↑', -5, -5], ['←', '↓', -5, 5]] as const;
  for (const [horizontal, vertical, dx, dy] of cases) {
    for (const pressVerticalFirst of [false, true]) {
      for (const releaseVerticalFirst of [false, true]) {
        await withControlPage(browser, url, { touch: true }, async (page, run) => {
          const touch = await TouchContacts.open(page);
          const [first, second] = pressVerticalFirst ? [vertical, horizontal] : [horizontal, vertical];
          await touch.press(first);
          await run(1);
          await observed(page, [60 + (pressVerticalFirst ? 0 : dx), 100 + (pressVerticalFirst ? dy : 0), first === '→']);
          await touch.press(second);
          await run(1);
          let x = 60 + (pressVerticalFirst ? dx : 2 * dx);
          let y = 100 + (pressVerticalFirst ? 2 * dy : dy);
          await observed(page, [x, y, horizontal === '→']);
          const [released, held] = releaseVerticalFirst ? [vertical, horizontal] : [horizontal, vertical];
          await touch.release(released);
          await run(1);
          x += releaseVerticalFirst ? dx : 0;
          y += releaseVerticalFirst ? 0 : dy;
          await observed(page, [x, y, held === '→']);
          await touch.release(held);
          await run(1);
          await observed(page, [x, y, false]);
          TOUCH_EVIDENCE.push({ case: 'diagonal', press: [first, second], release: [released, held], stopped: [x, y], events: await touch.events() });
        });
      }
    }
  }
  console.log('PASS four touch diagonals in both press/release orders: 16 journeys with x/y, propulsion and exact pointerup target/id');
}

async function touchOpposites(browser: JourneyBrowser, url: string): Promise<void> {
  const cases = [['→', '←', 5, 0], ['←', '→', -5, 0], ['↑', '↓', 0, -5], ['↓', '↑', 0, 5]] as const;
  for (const [first, second, dx, dy] of cases) {
    for (const releaseWinner of [false, true]) {
      await withControlPage(browser, url, { touch: true }, async (page, run) => {
        const touch = await TouchContacts.open(page);
        await touch.press(first);
        await run(1);
        await observed(page, [60 + dx, 100 + dy, first === '→']);
        await touch.press(second);
        await run(1);
        await observed(page, [60, 100, second === '→']);
        const [released, held] = releaseWinner ? [second, first] : [first, second];
        await touch.release(released);
        await run(1);
        const [x, y] = releaseWinner ? [60 + dx, 100 + dy] : [60 - dx, 100 - dy];
        await observed(page, [x, y, held === '→']);
        await touch.release(held);
        await run(1);
        await observed(page, [x, y, false]);
        TOUCH_EVIDENCE.push({ case: 'opposites', press: [first, second], release: [released, held], stopped: [x, y], events: await touch.events() });
      });
    }
  }
  console.log('PASS last opposite touch wins in both axes and orders: 8 journeys with resumed/retained movement and propulsion');
}

const OFFSETS: Record<string, readonly [number, number]> = { '→': [5, 0], '←': [-5, 0], '↑': [0, -5], '↓': [0, 5] };

async function simultaneousDirectionEvents(browser: JourneyBrowser, url: string): Promise<void> {
  const cases = [['→', '↑'], ['←', '↓'], ['→', '←'], ['↑', '↓']];
  for (const labels of cases) {
    await withControlPage(browser, url, { touch: true }, async (page, run) => {
      const touch = await TouchContacts.open(page);
      const delivered = await touch.press(...labels);
      const order = delivered.filter((event) => event.type === 'pointerdown').map((event) => event.label);
      await run(1);
      const opposite = [['→', '←'], ['↑', '↓']].some((pair) => isDeepStrictEqual(new Set(labels), new Set(pair)));
      const [dx, dy] = opposite
        ? OFFSETS[order.at(-1)!]!
        : [labels.reduce((sum, label) => sum + OFFSETS[label]![0], 0), labels.reduce((sum, label) => sum + OFFSETS[label]![1], 0)];
      await observed(page, [60 + dx, 100 + dy, dx > 0]);
      await touch.release(order.at(-1)!);
      await run(1);
      const [hx, hy] = OFFSETS[order[0]!]!;
      await observed(page, [60 + dx + hx, 100 + dy + hy, hx > 0]);
      await touch.release(order[0]!);
      await run(1);
      await observed(page, [60 + dx + hx, 100 + dy + hy, false]);
      TOUCH_EVIDENCE.push({ case: 'simultaneous', delivered: order, events: await touch.events() });
    });
  }
  console.log('PASS simultaneous contacts combine axes or resolve opposites by the browser-delivered event order');
}

async function touchPauseClearsDiagonal(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true }, async (page, run) => {
    const touch = await TouchContacts.open(page);
    await touch.press('↓');
    await run(11);
    await touch.release('↓');
    await run(1);
    await observed(page, [60, 155, false]);
    await touch.press('→', '↑');
    await run(1);
    await observed(page, [65, 150, true]);
    await exactButton(page, 'Pausar').click();
    await run(3);
    await observed(page, [65, 150, false]);
    await exactButton(page, 'Continuar').click();
    await run(2);
    await observed(page, [65, 150, false]);
    await touch.release('↑');
    await touch.release('→');
    await run(1);
    await observed(page, [65, 150, false]);
    await touch.press('↓');
    await run(1);
    await observed(page, [65, 155, false]);
    await touch.release('↓');
    await touch.press('→', '↑');
    await run(1);
    await exactButton(page, 'Pausar').click();
    await exactButton(page, 'Menu principal').click();
    await run(2);
    assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
    assert.equal(await exactButton(page, 'Pular créditos').count(), 0);
    await exactButton(page, 'Novo Jogo').click();
    await run(1);
    await observed(page, [0, 100, false]);
    await touch.release('→');
    await touch.release('↑');
    await run(1);
    await observed(page, [0, 100, false]);
    TOUCH_EVIDENCE.push({ case: 'pause', events: await touch.events() });
  });
  console.log('PASS pause with two held fingers clears both axes; Continue and Main Menu keep held contacts from moving the resumed or new ship');
}

async function crossLayout(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = path.join(ROOT, '.agent/tmp/sifuture-controls');
  mkdirSync(evidence, { recursive: true });
  for (const width of [320, 1200]) {
    await withControlPage(browser, url, { width }, async (page) => {
      const buttons = new Map(['↑', '←', '→', '↓'].map((label) => [label, exactButton(page, label)]));
      for (const button of buttons.values()) {
        const box = (await button.boundingBox())!;
        assert.ok(isDeepStrictEqual([box.width, box.height], [56, 56]), JSON.stringify(box));
      }
      for (const label of ['↖', '↗', '↙', '↘']) {
        assert.equal(await exactButton(page, label).count(), 0);
      }
      const boxes: Record<string, { x: number; y: number; width: number; height: number }> = {};
      for (const [label, button] of buttons) boxes[label] = (await button.boundingBox())!;
      const [north, west, east, south] = ['↑', '←', '→', '↓'].map((label) => boxes[label]!) as [typeof boxes[string], typeof boxes[string], typeof boxes[string], typeof boxes[string]];
      assert.ok(north.x === south.x && south.x === west.x + 56 && west.x + 56 === east.x - 56);
      assert.ok(west.y === east.y && east.y === north.y + 56 && north.y + 56 === south.y - 56);
      assert.ok(south.y + 56 - north.y === east.x + 56 - west.x && east.x + 56 - west.x === 168);
      for (const [row, column] of [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]] as const) {
        const point = { x: west.x + column * 56 + 28, y: north.y + row * 56 + 28 };
        assert.notEqual(await page.evaluate(pageFunction('p => document.elementFromPoint(p.x, p.y).tagName'), point), 'BUTTON');
      }
      const special = (await exactButton(page, 'Especial').boundingBox())!;
      assert.deepEqual([special.width, special.height], [56, 220]);
      assert.equal(await exactButton(page, 'Especial').evaluate(pageFunction('button => getComputedStyle(button).writingMode')), 'vertical-rl');
      const canvas = (await page.locator('canvas:visible').boundingBox())!;
      assert.deepEqual([canvas.width, canvas.height], [176, 220]);
      const canvasCenter = canvas.x + canvas.width / 2;
      for (const label of ['↑', '↓']) {
        const arrow = boxes[label]!;
        assert.ok(Math.abs(arrow.x + arrow.width / 2 - canvasCenter) <= 1, JSON.stringify([width, canvas, arrow]));
      }
      assert.ok(Math.abs(special.x - canvas.x - canvas.width - 16) <= 1, JSON.stringify([canvas, special]));
      assert.ok(Math.abs(special.y - canvas.y) <= 1, JSON.stringify([canvas, special]));
      assert.ok(Math.abs(special.y + special.height - canvas.y - canvas.height) <= 1, JSON.stringify([canvas, special]));
      assert.ok(Math.abs(special.x + special.width - canvas.x - 248) <= 1);
      for (const box of [...Object.values(boxes), canvas, special]) {
        assert.ok(0 <= box.x && box.x + box.width <= width, JSON.stringify([width, box]));
      }
      assert.ok(canvas.y + canvas.height <= north.y);
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
      const geometry = { viewport: width, canvas, arrows: boxes, special };
      writeFileSync(path.join(evidence, `geometry-${width}.json`), `${JSON.stringify(geometry, null, 2)}\n`);
      await page.screenshot({ path: path.join(evidence, `cross-${width}.png`), fullPage: true });
    });
  }
  console.log('PASS 320/1200: up/down aligned with 176x220 canvas; empty 168x168 cross; 56x220 vertical special aligned with canvas, 16px gap, 248px total, no horizontal scroll');
}

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { kof: true });
  await servedBuild({ kof: args.kof, fixture: path.join(ROOT, 'tests/controls.kf') }, async (url) => {
    const browser = await launch();
    try {
      await touchOnCanvasAxis(browser, url);
      await crossLayout(browser, url);
      await touchDiagonals(browser, url);
      await touchOpposites(browser, url);
      await simultaneousDirectionEvents(browser, url);
      await touchPauseClearsDiagonal(browser, url);
      await keyboardOriginAndRelease(browser, url);
      await opposingArrows(browser, url);
      await tabKeepsLostReleaseBlocked(browser, url);
      await clickRearmsHeldArrow(browser, url);
      await clickRearmsAfterExternalRelease(browser, url);
      await mousePadExitAndCancel(browser, url);
      await padOwnsMovement(browser, url);
      await touchPadDragReleaseAndCancel(browser, url);
      await touchClickRearmsArrow(browser, url);
    } finally {
      await browser.close();
    }
  });
  writeFileSync(path.join(ROOT, '.agent/tmp/sifuture-controls/touch-events.json'), `${JSON.stringify(TOUCH_EVIDENCE, null, 2)}\n`);
  console.log('PASS isolated keyboard, focus, pointer and touch controls in Chrome');
}

if (import.meta.main) await main();
