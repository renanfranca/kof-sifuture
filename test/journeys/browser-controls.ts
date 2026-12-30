import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { CDPSession, Page } from 'playwright';

import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { recordKeyboard, tabTo } from './browser.ts';
import { bitmap, exactButton, gamePicture, openLoaded, pausedClock, thrusts } from './fixture-page.ts';
import { asset, sameRgb, type Rgb } from './image.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, pageFunction, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

const TOUCH_EVIDENCE: unknown[] = [];

const SHIP = asset('Middle.png');

type Sample = readonly [number, number, Rgb];

function shipSamples(include: (x: number, y: number) => boolean, rgbAt: (x: number, y: number) => Rgb, every: number): Sample[] {
  const samples: Sample[] = [];
  for (let y = 0; y < SHIP.height; y++) {
    for (let x = 0; x < SHIP.width; x++) {
      if (include(x, y)) samples.push([x, y, rgbAt(x, y)]);
    }
  }
  return samples.filter((_sample, index) => index % every === 0);
}

const SAMPLES = shipSamples((x, y) => SHIP.rgba(x, y)[3] === 255, (x, y) => SHIP.rgb(x, y), 7);

type Observation = [number | null, number | null, boolean | null];

async function shipObservation(page: Page): Promise<Observation> {
  const canvas = await bitmap(page);
  const [anchorX, anchorY, anchorRgb] = SAMPLES[0]!;
  const candidates: Array<[number, number, number]> = [];
  for (let top = 30; top < 205; top++) {
    for (let left = 0; left < 139; left++) {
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
  return [x, y, thrusts(canvas, x, y)];
}

type Run = (steps: number) => Promise<void>;

async function withControlPage(browser: JourneyBrowser, url: string, { touch = false, width = 800, height = 700 }, use: (page: Page, run: Run) => Promise<void>): Promise<void> {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  try {
    const page = await context.newPage();
    await recordKeyboard(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await pausedClock(page);
    await openLoaded(page, url);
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
    await exactButton(page, 'Especial').focus();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [60, 100, false]);

    await overlay.focus();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [60, 100, false]);

    await exactButton(page, 'Especial').focus();
    await page.keyboard.up('ArrowRight');
    await overlay.focus();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [80, 100, true]);

    await page.keyboard.up('ArrowRight');
    await run(3);
    await observed(page, [80, 100, false]);
  });

  for (const width of [360, 1200]) {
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

    await page.mouse.click(20, 60);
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

    await page.mouse.click(20, 60);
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

    await page.mouse.click(20, 60);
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

async function touchClickRearmsArrow(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true }, async (page, run) => {
    const overlay = page.locator('#game-keyboard');
    await overlay.focus();
    await page.keyboard.down('ArrowRight');
    await run(4);
    await observed(page, [80, 100, true]);

    await page.touchscreen.tap(20, 60);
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
            window.lastMove = null;
            for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
                document.addEventListener(type, e => {
                    window.controlEvents.push({type, label: e.target.textContent || e.target.id, id: e.pointerId});
                }, true);
            }
            document.addEventListener('pointermove', e => { window.lastMove = [e.clientX, e.clientY]; }, true);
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

  async moveBy(label: string, dx: number, dy: number): Promise<void> {
    const contact = this.contacts.get(label)!;
    contact.x += dx;
    contact.y += dy;
    await this.session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [...this.contacts.values()] });
    await this.page.waitForFunction(pageFunction('([x, y]) => window.lastMove && Math.abs(window.lastMove[0] - x) < 1 && Math.abs(window.lastMove[1] - y) < 1'), [contact.x, contact.y], { polling: 20 });
  }
}

export const GAME_AREA = 'game-keyboard';
const BELOW_THE_GAME = '';

export async function gamePoint(page: Page): Promise<Point> {
  const canvas = (await gamePicture(page).boundingBox())!;
  return [Math.round(canvas.x + canvas.width / 2), Math.round(canvas.y + canvas.height / 2)];
}

async function touchDragMovesShip(browser: JourneyBrowser, url: string): Promise<void> {
  for (const width of [352, 1200]) {
    await withControlPage(browser, url, { touch: true, width }, async (page, run) => {
      const touch = await TouchContacts.open(page);
      await touch.pressAt(new Map([[GAME_AREA, await gamePoint(page)]]));
      await run(2);
      await observed(page, [60, 100, false]);
      await touch.moveBy(GAME_AREA, 6, -4);
      await run(1);
      await observed(page, [63, 98, true]);
      await touch.moveBy(GAME_AREA, 40, -40);
      await run(1);
      await observed(page, [68, 93, true]);
      await run(3);
      await observed(page, [83, 78, true]);
      await run(1);
      await observed(page, [83, 78, false]);
      await touch.moveBy(GAME_AREA, -40, 0);
      await run(1);
      await observed(page, [78, 78, false]);
      await touch.release(GAME_AREA);
      await run(3);
      await observed(page, [78, 78, false]);
      await touch.pressAt(new Map([[GAME_AREA, await gamePoint(page)]]));
      await touch.moveBy(GAME_AREA, 20, 0);
      await touch.cancel();
      await run(3);
      await observed(page, [78, 78, false]);
      TOUCH_EVIDENCE.push({ case: 'drag', viewport: width, events: await touch.events() });
    });
  }
  console.log('PASS touch drag at 352/1200: ship covers the finger distance at five units a step, release and cancel stop it');
}

async function fractionalTouchesDoNotPullTheShip(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 412, height: 760 }, async (page, run) => {
    const touch = await TouchContacts.open(page);
    const [x, y] = await gamePoint(page);
    await touch.pressAt(new Map([[GAME_AREA, [x + 0.25, y + 0.25]]]));
    for (let swing = 0; swing < 10; swing++) {
      await touch.moveBy(GAME_AREA, 20.5, 20.5);
      assert.ok(await page.evaluate('window.lastMove.every(position => !Number.isInteger(position))'));
      await touch.moveBy(GAME_AREA, -20.5, -20.5);
    }
    await run(5);
    await observed(page, [60, 100, false]);
  });
  console.log('PASS a finger that swings through fractional positions and comes back leaves the ship where it was');
}

async function slowDragDrawsBetweenGameUnits(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 412, height: 760 }, async (page, run) => {
    const touch = await TouchContacts.open(page);
    await touch.pressAt(new Map([[GAME_AREA, await gamePoint(page)]]));
    await touch.moveBy(GAME_AREA, 20.5, -20.5);
    await run(3);
    assert.deepEqual(await page.evaluate('[window.shipDraw.x, window.shipDraw.y]'), [70.25, 89.75]);
    await touch.release(GAME_AREA);
    await run(2);
    assert.deepEqual(await page.evaluate('[window.shipDraw.x, window.shipDraw.y]'), [70.25, 89.75]);
  });
  console.log('PASS a fractional drag draws the ship between game units and lifting the finger does not shift it');
}

async function hintLeavesWithTheFirstMove(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 412, height: 760 }, async (page, run) => {
    const hint = page.locator('#drag-hint');
    const box = (await hint.boundingBox())!;
    const touch = await TouchContacts.open(page);
    await touch.pressAt(new Map([[BELOW_THE_GAME, [box.x + box.width / 2, box.y + box.height / 2]]]));
    await run(1);
    assert.equal(await hint.isVisible(), true);
    await touch.moveBy(BELOW_THE_GAME, 20, 0);
    await run(2);
    await observed(page, [70, 100, true]);
    assert.equal(await hint.isVisible(), false);
    await touch.release(BELOW_THE_GAME);
    await run(2);
    assert.equal(await hint.isVisible(), false);
  });
  console.log('PASS a drag may start on the hint and the hint leaves with the first move');
}

async function touchDragStartsNearTheFooter(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 412, height: 760 }, async (page, run) => {
    const special = (await exactButton(page, 'Especial').boundingBox())!;
    const touch = await TouchContacts.open(page);
    const pageBottom = await page.evaluate<number>('innerHeight');
    const point: Point = [206, (special.y + special.height + pageBottom) / 2];
    await touch.pressAt(new Map([[await page.evaluate(pageFunction('p => { const n = document.elementFromPoint(p[0], p[1]); return n.textContent || n.id; }'), point), point]]));
    const [label] = [...touch.contacts.keys()];
    await touch.moveBy(label!, 20, 0);
    await run(2);
    await observed(page, [70, 100, true]);
  });
  console.log('PASS touch drag that starts between the buttons and the footer moves the ship');
}

async function mouseDragStopsOutsideTheArea(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { width: 1200 }, async (page, run) => {
    const [x, y] = await gamePoint(page);
    await page.mouse.move(x, y);
    await page.mouse.move(x + 40, y);
    await run(2);
    await observed(page, [60, 100, false]);
    await page.mouse.down();
    await page.mouse.move(x + 80, y);
    await run(1);
    await observed(page, [65, 100, true]);
    await page.mouse.move(x + 500, y);
    await run(2);
    await observed(page, [65, 100, false]);
    await page.mouse.move(x, y);
    await run(2);
    await observed(page, [65, 100, false]);
    await page.mouse.up();
  });
  console.log('PASS mouse drag moves the ship only while pressed and stops when it leaves the area');
}

async function fingerOwnsMovement(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true }, async (page, run) => {
    await page.locator('#game-keyboard').focus();
    await page.keyboard.down('ArrowLeft');
    await run(3);
    await observed(page, [45, 100, false]);
    const touch = await TouchContacts.open(page);
    await touch.pressAt(new Map([[GAME_AREA, await gamePoint(page)]]));
    await touch.moveBy(GAME_AREA, 20, 0);
    await run(3);
    await observed(page, [55, 100, false]);
    await touch.release(GAME_AREA);
    await run(3);
    await observed(page, [55, 100, false]);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.down('ArrowLeft');
    await run(2);
    await observed(page, [45, 100, false]);
    await page.keyboard.up('ArrowLeft');
  });
  console.log('PASS the finger owns the ship and a held key waits for a new press after release');
}

async function pauseDropsTheFinger(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true }, async (page, run) => {
    const touch = await TouchContacts.open(page);
    await touch.pressAt(new Map([[GAME_AREA, await gamePoint(page)]]));
    await touch.moveBy(GAME_AREA, 60, 0);
    await run(1);
    await observed(page, [65, 100, true]);
    await exactButton(page, 'Pausar').click();
    await exactButton(page, 'Continuar').click();
    await touch.moveBy(GAME_AREA, 20, 0);
    await run(2);
    await observed(page, [65, 100, false]);
    await touch.release(GAME_AREA);
    await touch.pressAt(new Map([[GAME_AREA, await gamePoint(page)]]));
    await touch.moveBy(GAME_AREA, 10, 0);
    await run(1);
    await observed(page, [70, 100, true]);
    await touch.release(GAME_AREA);

    await exactButton(page, 'Pausar').click();
    const label = 'Reiniciar';
    await touch.press(label);
    await touch.moveBy(label, 0, -60);
    await run(2);
    await touch.session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.equal(await exactButton(page, 'Continuar').count(), 1);
    await exactButton(page, 'Continuar').click();
    await run(2);
    await observed(page, [70, 100, false]);
  });
  console.log('PASS pause drops the held finger until a new touch and a drag over the pause options does nothing');
}

const SHAKE_STEPS = 14;

async function specialFiresDuringDrag(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 360, height: 640 }, async (page, run) => {
    await page.evaluate(`window.beams = 0;
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function(image, ...rest) {
        if (/\\/e\\d\\.png$/.test(image.src)) window.beams++;
        if (/\\/reactor-\\d\\.png$/.test(image.src)) window.reactor = image.src.split('/').pop();
        return draw.call(this, image, ...rest);
      };`);
    const special = exactButton(page, 'Especial');
    const reactor = () => page.evaluate('window.reactor');
    await run(1);
    assert.deepEqual([await special.isDisabled(), await reactor()], [false, 'reactor-3.png']);
    const touch = await TouchContacts.open(page);
    await touch.pressAt(new Map([[GAME_AREA, await gamePoint(page)]]));
    await touch.press('Especial');
    await touch.moveBy(GAME_AREA, 20, 0);
    await run(2);
    assert.ok(await page.evaluate('window.beams') as number > 0);
    assert.deepEqual([await special.isDisabled(), await reactor()], [false, 'reactor-2.png']);
    await run(SHAKE_STEPS);
    assert.deepEqual(await page.evaluate('[window.shipDraw.x, window.shipDraw.y]'), [70, 100]);
    await touch.release('Especial');
    await touch.moveBy(GAME_AREA, 20, 0);
    await run(2);
    assert.deepEqual(await page.evaluate('[window.shipDraw.x, window.shipDraw.y]'), [80, 100]);
  });
  console.log('PASS the special fires with a second finger, empties the reactor and the ship keeps following the first finger');
}

async function longPressSelectsNothing(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 412, height: 760 }, async (page) => {
    await page.evaluate("window.selections = 0; document.addEventListener('selectstart', () => window.selections++, true)");
    const pause = (await exactButton(page, 'Pausar').boundingBox())!;
    const special = (await exactButton(page, 'Especial').boundingBox())!;
    const session = await page.context().newCDPSession(page);
    const middle = (pause.x + pause.width + special.x) / 2;
    const belowTheButtons = (special.y + special.height + await page.evaluate<number>('innerHeight')) / 2;
    const points: Point[] = [await gamePoint(page), [middle, special.y + special.height / 2], [middle, special.y + 4], [special.x - 6, belowTheButtons], [206, belowTheButtons]];
    for (const [x, y] of points) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(1100);
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert.equal(await page.evaluate('window.selections'), 0, JSON.stringify([x, y]));
    }
  });
  console.log('PASS holding a finger on the game, between the buttons and below them starts no text selection');
}

async function phoneFillsItsWidth(browser: JourneyBrowser, url: string): Promise<void> {
  for (const [width, height, layoutWidth] of [[360, 640, 352], [412, 760, 352], [800, 1100, 800]] as const) {
    await withControlPage(browser, url, { touch: true, width, height }, async (page) => {
      const canvas = (await gamePicture(page).boundingBox())!;
      const special = (await exactButton(page, 'Especial').boundingBox())!;
      const [innerWidth, innerHeight, hidden] = await page.evaluate<number[]>("[innerWidth, innerHeight, document.querySelector('#game-page').scrollHeight - document.querySelector('#game-page').clientHeight]");
      assert.ok(Math.abs(innerWidth! - layoutWidth) <= 1, JSON.stringify([width, innerWidth]));
      assert.equal(Math.round(canvas.width), 352);
      assert.ok(special.y + special.height <= innerHeight! && hidden === 0, JSON.stringify([width, height, special, innerHeight, hidden]));
    });
  }
  console.log('PASS the game fills the width of a phone at 360x640 and 412x760, a tablet keeps its own width, and nothing scrolls');
}

async function doubledLayout(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = path.join(ROOT, '.agent/tmp/sifuture-controls');
  mkdirSync(evidence, { recursive: true });
  for (const [width, height] of [[360, 640], [412, 760], [1200, 700]] as const) {
    await withControlPage(browser, url, { width, height }, async (page) => {
      const canvas = (await gamePicture(page).boundingBox())!;
      const pause = (await exactButton(page, 'Pausar').boundingBox())!;
      const special = (await exactButton(page, 'Especial').boundingBox())!;
      const hint = page.getByText('Arraste em qualquer lugar', { exact: true });
      const hintBox = (await hint.boundingBox())!;
      const gamePage = (await page.locator('#game-page').boundingBox())!;
      assert.deepEqual([canvas.width, canvas.height], [352, 440]);
      assert.deepEqual([special.width, special.height], [132, 100]);
      assert.ok(Math.abs(pause.x - canvas.x - 14) <= 1 && Math.abs(canvas.x + canvas.width - special.x - special.width - 30) <= 1, JSON.stringify([canvas, pause, special]));
      assert.ok(canvas.y + canvas.height <= hintBox.y && hintBox.y + hintBox.height <= Math.min(pause.y, special.y), JSON.stringify([canvas, hintBox, pause, special]));
      for (const box of [pause, special]) assert.ok(canvas.y + canvas.height <= box.y && box.y + box.height <= gamePage.y + gamePage.height, JSON.stringify([height, box, gamePage]));
      assert.ok(0 <= canvas.x && canvas.x + canvas.width <= width);
      for (const label of ['↑', '↓', '←', '→']) assert.equal(await exactButton(page, label).count(), 0);
      assert.deepEqual(await page.locator('#game-page').evaluate(pageFunction('n => [n.scrollWidth <= n.clientWidth, n.scrollHeight <= n.clientHeight]')), [true, true]);
      writeFileSync(path.join(evidence, `geometry-${width}.json`), `${JSON.stringify({ width, height, canvas, pause, hint: hintBox, special }, null, 2)}\n`);
      await page.screenshot({ path: path.join(evidence, `drag-${width}.png`) });
    });
  }
  console.log('PASS 360x640, 412x760 and 1200x700: 352x440 game, hint between the game and the buttons, pause on the left, special on the right, no arrows and no scroll');
}

async function browserBarCausesNoScroll(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 360, height: 723 }, async (page) => {
    await page.addStyleTag({ content: 'body { height: calc(100% - 56px); }' });
    const special = (await exactButton(page, 'Especial').boundingBox())!;
    const gamePage = (await page.locator('#game-page').boundingBox())!;
    const touchedArea = await page.evaluate(pageFunction('y => getComputedStyle(document.elementFromPoint(180, y)).touchAction'), gamePage.y + gamePage.height - 4);
    const visibleBottom = await page.evaluate<number>('innerHeight') - 56;
    assert.ok(Math.abs(gamePage.y + gamePage.height - visibleBottom) <= 1 && special.y + special.height <= visibleBottom, JSON.stringify([special, gamePage]));
    assert.deepEqual(await page.locator('#game-page').evaluate(pageFunction('n => [n.scrollHeight - n.clientHeight, n.scrollWidth - n.clientWidth]')), [0, 0]);
    assert.equal(touchedArea, 'none');
  });
  console.log('PASS a visible browser bar that takes 56px of the page causes no scroll and the drag area still reaches the bottom of the page');
}

async function resized(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.waitForTimeout(200);
}

const uprightNotice = (page: Page) => page.getByText('Vire o celular para jogar', { exact: true });

async function coveredByNotice(page: Page): Promise<boolean[]> {
  return page.evaluate(pageFunction(`() => [[2, 2], [innerWidth / 2, innerHeight / 2], [innerWidth - 2, innerHeight - 2]]
    .map(([x, y]) => document.elementFromPoint(x, y).textContent === 'Vire o celular para jogar')`));
}

async function sidewaysPhoneShowsTheNotice(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 360, height: 723 }, async (page) => {
    assert.deepEqual(await coveredByNotice(page), [false, false, false]);
    for (const [width, height] of [[723, 360], [640, 360], [915, 412]] as const) {
      await resized(page, { width, height });
      assert.deepEqual(await coveredByNotice(page), [true, true, true], JSON.stringify([width, height]));
    }
    await page.screenshot({ path: path.join(ROOT, '.agent/tmp/sifuture-controls/sideways.png') });
    await resized(page, { width: 360, height: 723 });
    assert.deepEqual(await coveredByNotice(page), [false, false, false]);
  });
  console.log('PASS a phone held sideways shows only the notice to turn it and upright shows the game again');
}

async function turningThePhonePausesTheMatch(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 360, height: 723 }, async (page, run) => {
    const touch = await TouchContacts.open(page);
    await touch.pressAt(new Map([[GAME_AREA, await gamePoint(page)]]));
    await touch.moveBy(GAME_AREA, 60, 0);
    await run(1);
    await observed(page, [65, 100, true]);
    await resized(page, { width: 723, height: 360 });
    assert.equal(await uprightNotice(page).isVisible(), true);
    await run(3);
    await resized(page, { width: 360, height: 723 });
    assert.equal(await uprightNotice(page).isVisible(), false);
    await run(3);
    await exactButton(page, 'Continuar').click({ timeout: 2000 });
    await run(2);
    await observed(page, [65, 100, false]);
    assert.equal(await exactButton(page, 'Pausar').isVisible(), true);
  });
  console.log('PASS turning the phone pauses the match, which stays paused upright until Continuar and drops the held finger');
}

async function openKeyboardKeepsTheScreen(browser: JourneyBrowser, url: string): Promise<void> {
  await withControlPage(browser, url, { touch: true, width: 412, height: 760 }, async (page, run) => {
    await resized(page, { width: 412, height: 300 });
    await run(2);
    assert.equal(await uprightNotice(page).isVisible(), false);
    assert.equal(await exactButton(page, 'Pausar').count(), 1);
  });
  console.log('PASS an upright page shortened to 412x300 by the phone keyboard shows no notice');
}

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { kof: true });
  await servedBuild({ kof: args.kof, fixture: path.join(ROOT, 'tests/controls.kf') }, async (url) => {
    const browser = await launch();
    try {
      await doubledLayout(browser, url);
      await phoneFillsItsWidth(browser, url);
      await browserBarCausesNoScroll(browser, url);
      await sidewaysPhoneShowsTheNotice(browser, url);
      await turningThePhonePausesTheMatch(browser, url);
      await openKeyboardKeepsTheScreen(browser, url);
      await touchDragMovesShip(browser, url);
      await fractionalTouchesDoNotPullTheShip(browser, url);
      await slowDragDrawsBetweenGameUnits(browser, url);
      await hintLeavesWithTheFirstMove(browser, url);
      await touchDragStartsNearTheFooter(browser, url);
      await mouseDragStopsOutsideTheArea(browser, url);
      await fingerOwnsMovement(browser, url);
      await pauseDropsTheFinger(browser, url);
      await specialFiresDuringDrag(browser, url);
      await longPressSelectsNothing(browser, url);
      await keyboardOriginAndRelease(browser, url);
      await opposingArrows(browser, url);
      await tabKeepsLostReleaseBlocked(browser, url);
      await clickRearmsHeldArrow(browser, url);
      await clickRearmsAfterExternalRelease(browser, url);
      await touchClickRearmsArrow(browser, url);
    } finally {
      await browser.close();
    }
  });
  writeFileSync(path.join(ROOT, '.agent/tmp/sifuture-controls/touch-events.json'), `${JSON.stringify(TOUCH_EVIDENCE, null, 2)}\n`);
  console.log('PASS isolated keyboard, focus, pointer and touch controls in Chrome');
}

if (import.meta.main) {
  enterOwnCpuGroup();
  await main();
}
