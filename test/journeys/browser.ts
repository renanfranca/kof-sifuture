import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { Page } from 'playwright';

import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { sprite } from './browser-stage.ts';
import { advance, button, exactButton, gamePicture, noMatchButtons, openLoaded, pausedClock, passStory, skipToMenu, startMatch, startMatchByTouch, TAKE_OFF_STEPS } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, pageFunction, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';
import { sceneIs } from './story-page.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CREDITS_EVIDENCE = path.join(ROOT, '.agent/tmp/credits-text-browser');

const anyButton = (page: Page, name: string) => page.getByRole('button', { name });

async function waitFor<T>(predicate: () => Promise<T>, page: Page, timeout = 5): Promise<T> {
  const deadline = performance.now() + timeout * 1000;
  while (performance.now() < deadline) {
    const value = await predicate();
    if (value) return value;
    await page.waitForTimeout(40);
  }
  throw new assert.AssertionError({ message: 'observable condition did not appear' });
}

const CREDIT_LABELS = ['Copyright (c) 2006-2007', 'Renan Franca', 'Contato:', 'renan.andradefranca@gmail.com', 'github.com/renanfranca',
  'Todos os direitos reservados.'];

export async function recordMenu(page: Page): Promise<void> {
  await page.addInitScript(String.raw`
        window.menuShips = [];
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function(image, x, y, ...rest) {
            const asset = image.src && image.src.split('/').pop();
            if (asset && /[23]lives\.png$/.test(asset)) window.menuShips.push([asset, x / 4 + 4, y / 4 + 4]);
            return draw.call(this, image, x, y, ...rest);
        };
    `);
}

export async function recordKeyboard(page: Page): Promise<void> {
  await page.addInitScript(String.raw`
        window.keyboardEvents = [];
        window.pointerdowns = 0;
        window.shipDraw = null;
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        const clear = CanvasRenderingContext2D.prototype.clearRect;
        CanvasRenderingContext2D.prototype.clearRect = function(...args) {
            if (args[3] === 1600) window.shipDraw = null;
            return clear.apply(this, args);
        };
        CanvasRenderingContext2D.prototype.drawImage = function(image, x, y, ...args) {
            const name = image.src && image.src.split('/').pop();
            if (name === 'Middle.png') { window.shipDraw = {name, x: x / 4 + 4, y: y / 4 + 4}; }
            return draw.call(this, image, x, y, ...args);
        };
        document.addEventListener('pointerdown', () => window.pointerdowns++);
        for (const type of ['keydown', 'keyup']) {
            document.addEventListener(type, e => window.keyboardEvents.push([type, e.key, e.target.id]));
        }
    `);
}

async function shipAt(page: Page, x: number, y = 100): Promise<void> {
  const observed: { name: string; x: number; y: number } | null = await page.evaluate('shipDraw');
  assert.ok(observed !== null && isDeepStrictEqual([observed.x, observed.y], [x, y]), JSON.stringify(observed));
  await sprite(page, observed.name, x, y);
}

export async function tabTo(page: Page, identity: string, { reverse = false } = {}): Promise<void> {
  for (let attempt = 0; attempt < 24; attempt++) {
    if (await page.evaluate('document.activeElement.id') === identity) return;
    await page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab');
  }
  throw new assert.AssertionError({ message: JSON.stringify([identity, await page.evaluate('document.activeElement.outerHTML')]) });
}

async function creditsShown(page: Page): Promise<void> {
  assert.deepEqual((await page.locator('#credits').innerText()).split('\n').filter(Boolean), CREDIT_LABELS);
  const picture = (await gamePicture(page).boundingBox())!;
  for (const label of CREDIT_LABELS) {
    const text = (await page.getByText(label, { exact: true }).boundingBox())!;
    assert.ok(text.x >= picture.x + 12 && text.x + text.width <= picture.x + picture.width - 12, JSON.stringify([label, text, picture]));
  }
}

const creditsAt = (page: Page, milliseconds: number): Promise<number[]> => page.evaluate((time) => ['credits-author', 'credits-contact'].map((id) => {
  const block = document.getElementById(id)!;
  for (const animation of block.getAnimations()) {
    animation.pause();
    animation.currentTime = time;
  }
  return Math.round(block.getBoundingClientRect().left - document.getElementById('credits')!.getBoundingClientRect().left);
}), milliseconds);

async function menuLines(page: Page, labels: string[], positions: number[]): Promise<void> {
  assert.deepEqual(await page.locator('#game-keyboard').locator('..').getByRole('button').allInnerTexts(), ['', ...labels]);
  const canvas = (await gamePicture(page).boundingBox())!;
  assert.deepEqual([canvas.width, canvas.height], [352, 440]);
  for (const [index, label] of labels.entries()) {
    const box = (await exactButton(page, label).boundingBox())!;
    assert.deepEqual([box.x - canvas.x, box.y - canvas.y, box.width, box.height], [48, positions[index]! * 2, 256, 44], label);
    const text = await textEdges(page, label);
    assert.ok(Math.abs((text.left + text.right) / 2 - (canvas.x + canvas.width / 2)) < 1, JSON.stringify([label, text, canvas]));
  }
}

const textEdges = (page: Page, name: string): Promise<{ left: number; right: number }> => exactButton(page, name).evaluate((option) => {
  const range = document.createRange();
  range.selectNodeContents(option);
  const { left, right } = range.getBoundingClientRect();
  return { left, right };
});

const SHIP_NOSE_TO_TEXT = 60;

export async function shipTouches(page: Page, name: string): Promise<void> {
  const canvas = (await gamePicture(page).boundingBox())!;
  const ship = canvas.x + await page.evaluate<number>('menuShips.slice(-1)[0][1]') * 2;
  const { left } = await textEdges(page, name);
  assert.ok(Math.abs(left - ship - SHIP_NOSE_TO_TEXT) <= 2, JSON.stringify([name, left, ship]));
}

async function selectedLine(page: Page, name: string, y: number): Promise<void> {
  assert.equal(await page.evaluate('menuShips.slice(-1)[0][2]'), y);
  assert.equal(await exactButton(page, name).evaluate(pageFunction('n => getComputedStyle(n).outlineStyle')), 'none');
}

async function menuPresentation(browser: JourneyBrowser, url: string): Promise<void> {
  for (const width of [360, 1200]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    await recordMenu(page);
    await pausedClock(page);
    await openLoaded(page, url);
    await skipToMenu(page);
    await menuLines(page, ['Novo Jogo', 'Controles'], [120, 142]);
    await page.clock.runFor(36 * 30);
    await tabTo(page, 'game-controls');
    await selectedLine(page, 'Controles', 142);
    await exactButton(page, 'Controles').hover();
    await sprite(page, '2lives.png', 33, 142);
    await shipTouches(page, 'Controles');
    const surface = page.locator('#game-keyboard').locator('..');
    assert.deepEqual(await surface.evaluate(pageFunction('n => [getComputedStyle(n).outlineWidth, getComputedStyle(n).outlineColor]')), ['2px', 'rgb(143, 143, 224)']);
    await noMatchButtons(page);
    await startMatch(page);
    await exactButton(page, 'Pausar').click();
    await noMatchButtons(page);
    await menuLines(page, ['Continuar', 'Reiniciar', 'Menu principal'], [90, 112, 134]);
    for (const option of ['Continuar', 'Reiniciar']) {
      await exactButton(page, option).focus();
      await shipTouches(page, option);
    }
    await exactButton(page, 'Menu principal').focus();
    await shipTouches(page, 'Menu principal');
    await selectedLine(page, 'Menu principal', 134);
    await exactButton(page, 'Menu principal').hover();
    await page.clock.runFor(30);
    await sprite(page, '2lives.png', 20, 134);
    assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
    await page.close();
    console.log(`PASS Portuguese sans-serif menus centered on the picture, the ship beside each option and independent neutral focus at ${width}px`);
  }
}

async function creditsAnimation(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = CREDITS_EVIDENCE;
  mkdirSync(evidence, { recursive: true });
  for (const width of [360, 1200]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    await pausedClock(page);
    await recordMenu(page);
    await openLoaded(page, url);
    const overlay = page.locator('#game-keyboard');
    assert.deepEqual((await page.locator('#kof-opening').innerText()).split('\n').filter(Boolean), ['Feito em Kof', 'linguagem de programação']);
    await page.clock.runFor(79 * 30);
    assert.ok(await exactButton(page, 'Pular abertura').isVisible());
    await page.clock.runFor(30);
    assert.ok(await exactButton(page, 'Passar cena').isVisible());
    await passStory(page);
    assert.ok(await exactButton(page, 'Pular créditos').isVisible());
    assert.ok(!(await page.locator('#kof-opening').isVisible()));
    await noMatchButtons(page);
    const [authorEnters, contactEnters] = await creditsAt(page, 0);
    assert.ok(authorEnters! < -240 && contactEnters! < -240);
    assert.deepEqual(await creditsAt(page, 1650), [28, 28]);
    assert.deepEqual(await creditsAt(page, 7650), [28, 28]);
    await creditsShown(page);
    await page.screenshot({ path: path.join(evidence, `credits-arrived-${width}.png`), fullPage: true });
    const [authorLeaves, contactLeaves] = await creditsAt(page, 13920);
    assert.ok(authorLeaves! < -240 && contactLeaves! > 352);
    await page.clock.runFor(476 * 30);
    assert.ok(await exactButton(page, 'Pular créditos').isVisible());
    await overlay.focus();
    await page.clock.runFor(30);
    assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
    assert.deepEqual(await page.evaluate('menuShips.slice(-1)'), [['3lives.png', -30, 120]]);
    await page.clock.runFor(30);
    await sprite(page, '3lives.png', -20, 120);
    await page.clock.runFor(10 * 30);
    await sprite(page, '3lives.png', 80, 120);
    await overlay.focus();
    await page.keyboard.press('ArrowDown');
    await sprite(page, '3lives.png', 80, 142);
    await page.keyboard.press('ArrowUp');
    await sprite(page, '3lives.png', 80, 120);
    await page.screenshot({ path: path.join(evidence, `menu-jets-${width}.png`), fullPage: true });
    await page.clock.runFor(30);
    await sprite(page, '2lives.png', 87, 120);
    await page.clock.runFor(30);
    await sprite(page, '2lives.png', 84, 120);
    await page.clock.runFor(22 * 30);
    await sprite(page, '2lives.png', 31, 120, { occluded: [[59, 118, 63, 141]] });
    await page.clock.runFor(30);
    await sprite(page, '2lives.png', 31, 120, { occluded: [[59, 118, 63, 141]] });
    await page.screenshot({ path: path.join(evidence, `menu-${width}.png`), fullPage: true });
    await page.close();
    console.log(`PASS opening 80 steps, credits 477 steps with their texts inside the picture and entrance0/1/11/12/13/35/36 at ${width}px`);
  }
}

async function lessonsMove(page: Page): Promise<void> {
  const pictures = () => page.locator('#game-help canvas').evaluateAll(pageFunction<string[]>('all => all.map(n => n.toDataURL())'));
  const before = await pictures();
  await advance(page, 5);
  const after = await pictures();
  assert.deepEqual(before.map((picture, index) => picture !== after[index]), [true, true, true]);
}

async function menuNavigation(browser: JourneyBrowser, url: string): Promise<void> {
  for (const width of [360, 1200]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: true });
    const page = await context.newPage();
    await recordMenu(page);
    await pausedClock(page);
    await openLoaded(page, url);
    const overlay = page.locator('#game-keyboard');
    await overlay.tap();
    await button(page, 'Pular história');
    assert.equal(await exactButton(page, 'Controles').count(), 1);
    assert.equal(await exactButton(page, 'Carregar').count(), 0);
    assert.equal(await exactButton(page, 'Opções').count(), 0);
    await overlay.focus();
    await page.keyboard.down('ArrowDown');
    await page.keyboard.down('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await exactButton(page, 'Voltar').count(), 1);
    const explanation = page.locator('#game-help');
    assert.ok(await explanation.isVisible());
    for (const term of ['Enter', '1', 'Arraste', 'Tire o dedo', 'Especial']) {
      assert.ok((await explanation.innerText()).includes(term));
    }
    await page.screenshot({ path: path.join(CREDITS_EVIDENCE, `controls-${width}.png`), fullPage: true });
    assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
    await page.keyboard.press('Enter');
    assert.equal(await exactButton(page, 'Controles').count(), 1);
    await page.keyboard.press('Enter');
    assert.equal(await exactButton(page, 'Voltar').count(), 1);
    await page.keyboard.press('Enter');
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await advance(page, TAKE_OFF_STEPS);
    assert.equal(await exactButton(page, 'Pausar').count(), 1);
    await page.keyboard.press('Enter');
    assert.equal(await exactButton(page, 'Reiniciar').count(), 1);
    assert.equal(await exactButton(page, 'Menu principal').count(), 1);
    await page.screenshot({ path: path.join(CREDITS_EVIDENCE, `pause-${width}.png`), fullPage: true });
    await page.keyboard.down('ArrowDown');
    await page.keyboard.down('ArrowDown');
    await selectedLine(page, 'Reiniciar', 112);
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await selectedLine(page, 'Menu principal', 134);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await selectedLine(page, 'Continuar', 90);
    await exactButton(page, 'Menu principal').tap();
    await page.clock.runFor(60);
    assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
    assert.equal(await exactButton(page, 'Passar cena').count(), 0);
    await exactButton(page, 'Controles').tap();
    await exactButton(page, 'Voltar').tap();
    await startMatchByTouch(page);
    assert.equal(await exactButton(page, 'Pausar').count(), 1);
    await context.close();
    console.log(`PASS credits skip, bounded menu, Controls and pause navigation at ${width}px`);
  }
}

const KEYBOARD_MODES = ['Enter', 'Space'];

async function confirmationJourneys(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = CREDITS_EVIDENCE;
  for (const width of [360, 1200]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: true });
    let page = await context.newPage();
    await recordMenu(page);
    await recordKeyboard(page);
    await pausedClock(page);
    await openLoaded(page, url);
    await skipToMenu(page);
    for (const mode of ['Enter', 'Space', 'click', 'touch']) {
      const controls = exactButton(page, 'Controles');
      await controls.focus();
      if (mode === 'Enter') await page.locator('#game-keyboard').focus();
      await selectedLine(page, 'Controles', 142);
      if (mode === 'touch') await controls.tap();
      else if (mode === 'click') await controls.click();
      else await page.keyboard.press(mode);
      assert.ok(await exactButton(page, 'Voltar').isVisible());
      await exactButton(page, 'Voltar').click();
      assert.deepEqual(await page.evaluate('menuShips.slice(-1)[0]'), ['3lives.png', -30, 142]);
      await page.clock.runFor(35 * 30);
      await sprite(page, '2lives.png', 33, 142, { occluded: [[61, 137, 65, 160]] });
    }

    for (const mode of ['Enter', 'Space', 'click', 'touch']) {
      for (const choice of ['Novo Jogo', 'Pesado']) {
        await exactButton(page, choice).focus();
        if (mode === 'Enter') await page.locator('#game-keyboard').focus();
        if (mode === 'touch') await exactButton(page, choice).tap();
        else if (mode === 'click') await exactButton(page, choice).click();
        else await page.keyboard.press(mode);
      }
      await advance(page, TAKE_OFF_STEPS);
      assert.ok(await exactButton(page, 'Pausar').isVisible());
      for (const option of ['Continuar', 'Reiniciar', 'Menu principal']) {
        await exactButton(page, 'Pausar').click();
        const target = exactButton(page, option);
        const oldBox = (await target.boundingBox())!;
        const canvas = (await gamePicture(page).boundingBox())!;
        assert.ok(oldBox.y - canvas.y === ({ Continuar: 180, Reiniciar: 224, 'Menu principal': 268 } as Record<string, number>)[option], JSON.stringify([option, oldBox, canvas]));
        await target.focus();
        if (mode === 'Enter') await page.locator('#game-keyboard').focus();
        if (mode === 'touch') await target.tap();
        else if (mode === 'click') await target.click();
        else await page.keyboard.press(mode);
        assert.ok(await exactButton(page, option !== 'Menu principal' ? 'Pausar' : 'Novo Jogo').isVisible());
      }
      await startMatch(page);
      await exactButton(page, 'Pausar').click();
      await exactButton(page, 'Menu principal').click();
    }

    await page.screenshot({ path: path.join(evidence, `confirmation-menu-${width}.png`), fullPage: true });
    await startMatch(page);
    await exactButton(page, 'Pausar').click();
    await page.screenshot({ path: path.join(evidence, `confirmation-pause-${width}.png`), fullPage: true });
    for (const mode of ['Enter', 'Space', 'click', 'touch']) {
      const entryContext = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true });
      page = await entryContext.newPage();
      await recordKeyboard(page);
      await pausedClock(page);
      await openLoaded(page, url);
      await tabTo(page, 'game-keyboard');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Escape');
      await tabTo(page, 'game-new');
      await page.keyboard.down('ArrowRight');
      const target = page.locator('#game-new');
      if (KEYBOARD_MODES.includes(mode)) {
        await page.keyboard.down(mode);
        await page.keyboard.down(mode);
      } else if (mode === 'click') {
        await target.click();
      } else {
        await target.tap();
      }
      await exactButton(page, 'Pesado').waitFor();
      if (KEYBOARD_MODES.includes(mode)) await page.keyboard.up(mode);
      await page.keyboard.press('Enter');
      await advance(page, TAKE_OFF_STEPS);
      assert.ok(await exactButton(page, 'Pausar').isVisible());
      assert.equal(await page.evaluate('document.activeElement.id'), 'game-new', mode);
      assert.equal(await target.innerText(), 'Teclado do jogo');
      assert.ok(await exactButton(page, 'Teclado do jogo').evaluate(pageFunction('n => n === document.activeElement')));
      assert.equal(await target.evaluate(pageFunction('n => getComputedStyle(n).pointerEvents')), 'none');
      assert.equal(await page.locator('#game-keyboard').locator('..').evaluate(pageFunction('n => getComputedStyle(n).outlineStyle')), 'solid');
      assert.equal(await page.evaluate('document.activeElement.id'), 'game-new');
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 0);
      await page.keyboard.up('ArrowRight');
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 30);
      await page.keyboard.up('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 30);
      await page.keyboard.press('Space');
      assert.ok(await exactButton(page, 'Pausar').isVisible());
      await page.keyboard.press('Enter');
      assert.ok(await exactButton(page, 'Continuar').isVisible());
      await tabTo(page, 'game-continue');
      assert.equal(await target.evaluate(pageFunction('n => getComputedStyle(n).display')), 'none');
      await page.keyboard.down('ArrowRight');
      if (KEYBOARD_MODES.includes(mode)) await page.keyboard.press(mode);
      else if (mode === 'click') await page.locator('#game-continue').click();
      else await page.locator('#game-continue').tap();
      assert.equal(await page.evaluate('document.activeElement.id'), 'game-continue');
      assert.equal(await page.locator('#game-continue').innerText(), 'Teclado do jogo');
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 30);
      await page.keyboard.up('ArrowRight');
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 60);
      await page.keyboard.up('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 60);
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#game-continue').innerText(), 'Continuar');
      await tabTo(page, 'game-restart');
      await page.keyboard.down('ArrowRight');
      if (KEYBOARD_MODES.includes(mode)) await page.keyboard.press(mode);
      else if (mode === 'click') await page.locator('#game-restart').click();
      else await page.locator('#game-restart').tap();
      assert.equal(await page.evaluate('document.activeElement.id'), 'game-restart');
      assert.equal(await page.locator('#game-restart').innerText(), 'Teclado do jogo');
      await shipAt(page, 0);
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 0);
      await page.keyboard.up('ArrowRight');
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 30);
      await page.keyboard.up('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 30);
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 60);
      await page.keyboard.press(mode === 'Space' || mode === 'touch' ? 'Shift+Tab' : 'Tab');
      await page.clock.runFor(180);
      await shipAt(page, 60);
      assert.equal(await page.locator('#game-restart').evaluate(pageFunction('n => getComputedStyle(n).display')), 'none');
      if (mode === 'Space' || mode === 'touch') {
        assert.equal(await page.evaluate('document.activeElement.id'), 'game-keyboard');
        assert.equal(await page.locator('#game-keyboard').locator('..').evaluate(pageFunction('n => getComputedStyle(n).outlineStyle')), 'solid');
      } else {
        assert.ok(await page.locator('#game-action').evaluate(pageFunction('n => document.activeElement === n')));
        assert.equal(await page.locator('#game-keyboard').locator('..').evaluate(pageFunction('n => getComputedStyle(n).outlineStyle')), 'none');
      }
      await tabTo(page, 'game-action');
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 60);
      await page.keyboard.up('ArrowRight');
      await page.keyboard.down('ArrowRight');
      await page.clock.runFor(180);
      await shipAt(page, 90);
      await page.keyboard.up('ArrowRight');
      await shipAt(page, 90);
      const events: unknown[] = await page.evaluate('keyboardEvents');
      assert.ok(events.some((event) => isDeepStrictEqual(event, ['keydown', 'ArrowRight', 'game-new'])));
      assert.ok(events.some((event) => isDeepStrictEqual(event, ['keydown', 'ArrowRight', 'game-continue'])));
      assert.ok(events.some((event) => isDeepStrictEqual(event, ['keydown', 'ArrowRight', 'game-restart'])));
      if (KEYBOARD_MODES.includes(mode)) assert.equal(await page.evaluate('pointerdowns'), 0);
      else assert.equal(await page.evaluate('pointerdowns'), 3);
      assert.ok(await page.evaluate("keyboardEvents.filter(e => e[1] === 'ArrowRight').every(e => e[2] !== 'game-keyboard')"));
      await page.screenshot({ path: path.join(evidence, `keyboard-retained-${mode}-${width}.png`), fullPage: true });
      console.log(`PASS retained ${mode} option start x0→30, Continue x30→60, Restart x60→0→30, blur/held lock x60, fresh x90; pointerdowns=${await page.evaluate('pointerdowns')} at ${width}px`);
      await entryContext.close();
    }
    await context.close();
    console.log(`PASS every menu/pause option via Enter, Space/click and direct touch; retained controls isolated after three held-Enter transitions at ${width}px`);
  }
}

async function controlsGuide(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = CREDITS_EVIDENCE;
  for (const width of [360, 1200]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: true });
    const page = await context.newPage();
    await pausedClock(page);
    await openLoaded(page, url);
    await skipToMenu(page);
    for (const mode of ['Enter', 'Space', 'click', 'touch']) {
      const controls = exactButton(page, 'Controles');
      if (KEYBOARD_MODES.includes(mode)) {
        await controls.focus();
        await page.keyboard.press(mode);
      } else if (mode === 'click') {
        await controls.click();
      } else {
        await controls.tap();
      }
      const back = exactButton(page, 'Voltar');
      assert.ok(await back.isVisible());
      const guide = page.locator('#game-help');
      assert.ok(await guide.isVisible());
      assert.deepEqual(await guide.evaluate(pageFunction('n => [getComputedStyle(n).fontSize, getComputedStyle(n).lineHeight, getComputedStyle(n).fontFamily, getComputedStyle(n).gap]')), ['14px', '20px', 'sans-serif', '20px']);
      assert.equal((await guide.boundingBox())!.width, 336);
      assert.deepEqual(await guide.evaluate(pageFunction("n => ['paddingTop','paddingRight','paddingBottom','paddingLeft'].map(k => getComputedStyle(n)[k])")), new Array(4).fill('16px'));
      const keyboard = guide.locator('#controls-keyboard');
      assert.equal((await keyboard.boundingBox())!.width, 304);
      const special = guide.locator('#controls-special');
      assert.ok(await special.isVisible());
      assert.equal((await special.boundingBox())!.width, 304);
      assert.ok(await special.getByText('Especial', { exact: true }).isVisible());
      assert.equal(await special.innerText(), 'Especial\nQuando o botão estiver aceso, toque nele para lançar três feixes e gastar uma carga. Segurar não repete o disparo.\nDepois de atingir a potência máxima da arma, pegar outro item de evolução concede uma carga.');
      assert.ok((await special.boundingBox())!.y < (await page.locator('#game-details').boundingBox())!.y);
      const windowBox = (await page.locator('.kof-window').boundingBox())!;
      const backBox = (await back.boundingBox())!;
      assert.ok(backBox.y + backBox.height <= windowBox.y + windowBox.height);
      assert.equal((await page.locator('#controls-heading').boundingBox())!.height, 44);
      assert.equal((await page.locator('#game-keyboard').boundingBox())!.height, 44);
      assert.ok(!(await page.locator('#game-field').isVisible()));
      assert.ok(!(await exactButton(page, 'Especial').isVisible()));
      await lessonsMove(page);
      assert.deepEqual(await keyboard.locator('.kof-label').allTextContents(), ['Teclado', '←', '↑', '↓', '→', 'Mover a nave na partida', '↑', '↓', 'Escolher uma opção nos menus', 'Enter', 'Confirmar nos menus; pausar na partida', '1', 'Usar o especial quando disponível']);
      assert.deepEqual(await guide.locator('#controls-touch li').allTextContents(), ['Toque em uma opção do menu para abri-la.', 'Arraste o dedo em qualquer lugar para mover a nave.', 'Tire o dedo para parar.']);
      for (const title of ['Teclado', 'Toque']) {
        assert.equal(await guide.getByText(title, { exact: true }).evaluate(pageFunction('n => getComputedStyle(n).fontSize')), '28px');
      }
      const details = page.locator('#controls-details');
      assert.ok(!(await details.isVisible()));
      assert.equal(await page.getByText('Clique no jogo ou use Tab para ativar teclado. Setas movem; Enter age; 1 dispara especial.', { exact: true }).count(), 0);
      if (mode === 'Enter') await page.screenshot({ path: path.join(evidence, `controls-closed-${width}.png`), fullPage: true });
      const toggle = exactButton(page, 'Mais detalhes');
      if (KEYBOARD_MODES.includes(mode)) {
        await toggle.focus();
        await page.keyboard.down(mode);
        await page.keyboard.down(mode);
        if (mode === 'Space') await page.keyboard.up(mode);
      } else if (mode === 'click') {
        await toggle.click();
      } else {
        await toggle.tap();
      }
      assert.ok(await details.isVisible());
      assert.ok(await back.isVisible());
      const text = await details.innerText();
      for (const term of ['Tab', 'opostas', 'última', 'Arrasto', 'mesma distância', 'Soltar uma', 'prioridade', 'disponível', 'foco', 'Espaço', 'Enter/Espaço']) {
        assert.ok(text.includes(term), JSON.stringify([term, text]));
      }
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
      assert.ok(await page.evaluate("Array.from(document.querySelectorAll('*')).filter(n => ['auto','scroll'].includes(getComputedStyle(n).overflowX)).every(n => n.scrollWidth <= n.clientWidth)"));
      if (mode === 'Enter') {
        await page.clock.runFor(90);
        assert.ok(await details.isVisible());
        await page.screenshot({ path: path.join(evidence, `controls-open-${width}.png`), fullPage: true });
        await back.scrollIntoViewIfNeeded();
        assert.ok(await back.isVisible());
        await page.screenshot({ path: path.join(evidence, `controls-open-bottom-${width}.png`), fullPage: true });
        await back.focus();
        await page.keyboard.down('Enter');
        assert.ok(await back.isVisible());
        await page.keyboard.up('Enter');
      }
      await exactButton(page, 'Menos detalhes').click();
      assert.ok(!(await details.isVisible()));
      await exactButton(page, 'Mais detalhes').click();
      if (KEYBOARD_MODES.includes(mode)) {
        await back.focus();
        await page.keyboard.press(mode);
      } else if (mode === 'click') {
        await back.click();
      } else {
        await back.tap();
      }
      assert.ok(await exactButton(page, 'Controles').isVisible());
      assert.ok(await gamePicture(page).isVisible());
      assert.equal((await page.locator('#game-keyboard').boundingBox())!.height, 440);
      assert.ok(!(await guide.isVisible()));
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
    }
    await context.close();
    console.log(`PASS compact Controls, 14/16px guide, closed/open/reset details and Enter/Space/click/touch without duplicate transitions at ${width}px`);
  }
}

const RETAINED_TARGETS: Record<string, string> = { Controles: '#game-controls', Reiniciar: '#game-restart', 'Menu principal': '#game-menu' };

async function retainedOptions(browser: JourneyBrowser, url: string): Promise<void> {
  for (const width of [360, 1200]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: true });
    const page = await context.newPage();
    await recordMenu(page);
    await pausedClock(page);
    await openLoaded(page, url);
    await skipToMenu(page);
    for (const [option, heldKey] of [['Controles', 'Enter'], ['Reiniciar', 'Enter'], ['Menu principal', 'Enter'],
      ['Controles', 'Space'], ['Reiniciar', 'Space'], ['Menu principal', 'Space']] as const) {
      if (option !== 'Controles') {
        await startMatch(page);
        await exactButton(page, 'Pausar').click();
      }
      const target = page.locator(RETAINED_TARGETS[option]!);
      await target.focus();
      const oldBox = (await target.boundingBox())!;
      await page.keyboard.down(heldKey);
      const expected = option === 'Controles' ? 'Voltar' : option === 'Reiniciar' ? 'Pausar' : 'Novo Jogo';
      assert.ok(await exactButton(page, expected).isVisible());
      assert.ok(await target.evaluate(pageFunction('n => document.activeElement === n')));
      assert.equal(await target.evaluate(pageFunction('n => getComputedStyle(n).pointerEvents')), 'none');
      assert.ok((await target.boundingBox())!.x < -1000);
      if (option === 'Menu principal') {
        await page.keyboard.press('ArrowDown');
        await selectedLine(page, 'Controles', 142);
      }
      if (heldKey === 'Enter') await page.keyboard.press('Space');
      else await page.keyboard.down('Space');
      const besideTheMenu = option === 'Menu principal' ? oldBox.x - 8 : oldBox.x + oldBox.width / 2;
      await page.touchscreen.tap(besideTheMenu, oldBox.y + 1);
      await page.keyboard.down(heldKey);
      assert.ok(await exactButton(page, expected).isVisible());
      if (option === 'Controles') await page.locator('#game-keyboard').focus();
      await page.keyboard.up(heldKey);
      if (await target.isVisible()) {
        assert.fail(JSON.stringify([option, heldKey, await target.boundingBox(), await page.locator('#game-action').innerText()]));
      }
      if (option === 'Controles') {
        await exactButton(page, 'Voltar').focus();
        await page.keyboard.press('Space');
        assert.ok(await exactButton(page, 'Controles').isVisible());
        await startMatch(page);
        await exactButton(page, 'Pausar').click();
        await exactButton(page, 'Menu principal').click();
      } else if (option === 'Reiniciar') {
        await exactButton(page, 'Pausar').focus();
        await page.keyboard.press('Enter');
        assert.ok(await exactButton(page, 'Continuar').isVisible());
        await exactButton(page, 'Menu principal').click();
      } else {
        await page.locator('#game-keyboard').focus();
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');
        await advance(page, TAKE_OFF_STEPS);
        assert.ok(await exactButton(page, 'Pausar').isVisible());
        await exactButton(page, 'Pausar').click();
        await exactButton(page, 'Menu principal').click();
      }
    }
    await context.close();
    console.log(`PASS retained options reject Space/Enter/touch after Controls/Restart/Main Menu; releases rearm at ${width}px`);
  }
}

async function repeatedEntrances(browser: JourneyBrowser, url: string, resultUrl: string): Promise<void> {
  for (const width of [360, 1200]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    await recordMenu(page);
    await pausedClock(page);
    await openLoaded(page, url);

    const arrival = async (selection: number) => {
      const y = 120 + selection * 22;
      assert.deepEqual(await page.evaluate('menuShips.slice(-1)[0]'), ['3lives.png', -30, y]);
      await page.locator('#game-keyboard').focus();
      await page.keyboard.press('ArrowLeft');
      assert.deepEqual(await page.evaluate('menuShips.slice(-1)[0]'), ['3lives.png', -30, y]);
      await page.clock.runFor(30);
      await sprite(page, '3lives.png', -20, y);
      await page.clock.runFor(10 * 30);
      await sprite(page, '3lives.png', 80, y);
      await page.clock.runFor(30);
      await sprite(page, '2lives.png', 87, y);
      await page.clock.runFor(23 * 30);
      const column = [31, 33][selection]!;
      await sprite(page, '2lives.png', column, y);
      await page.clock.runFor(90);
      assert.deepEqual(await page.evaluate('menuShips.slice(-1)[0]'), ['2lives.png', column, y]);
      assert.equal(await exactButton(page, 'Passar cena').count(), 0);
    };

    await skipToMenu(page);
    await arrival(0);
    for (let round = 0; round < 2; round++) {
      await exactButton(page, 'Controles').click();
      await exactButton(page, 'Voltar').click();
      await arrival(1);
      await startMatch(page);
      await exactButton(page, 'Pausar').click();
      await exactButton(page, 'Menu principal').click();
      await arrival(0);
    }
    await exactButton(page, 'Controles').click();
    await exactButton(page, 'Voltar').click();
    assert.deepEqual(await page.evaluate('menuShips.slice(-1)[0]'), ['3lives.png', -30, 142]);
    await startMatch(page);
    assert.ok(await exactButton(page, 'Pausar').isVisible());
    await openLoaded(page, resultUrl);
    for (let round = 0; round < 2; round++) {
      for (let hit = 0; hit < 3; hit++) await exactButton(page, 'Hit ship').click();
      const conclude = exactButton(page, 'Concluir contagem');
      if (await conclude.isVisible()) await conclude.click();
      await exactButton(page, 'Voltar ao menu').click();
      await arrival(0);
      await startMatch(page);
    }
    await page.close();
    console.log(`PASS repeated real skip/Controls/pause/result arrivals at -30/-20/80/87/18, repaint and early confirmation at ${width}px`);
  }
}

async function densityPresentation(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = CREDITS_EVIDENCE;
  mkdirSync(evidence, { recursive: true });
  for (const width of [360, 1200]) {
    for (const density of [1, 2]) {
      const context = await browser.newContext({ viewport: { width, height: 1100 }, deviceScaleFactor: density });
      const page = await context.newPage();
      await recordMenu(page);
      await pausedClock(page);
      await openLoaded(page, url);
      await page.waitForFunction("Object.values(window.__kofNodes).filter(n => n.tagName === 'IMG').every(n => n.complete && n.naturalWidth > 0)");
      await button(page, 'Pular abertura');
      await passStory(page);
      await creditsAt(page, 1650);
      await creditsShown(page);
      assert.equal(await page.evaluate('devicePixelRatio'), density);
      assert.equal(await page.evaluate('visualViewport.scale'), 1);
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
      await page.screenshot({ path: path.join(evidence, `credits-${width}-d${density}.png`), fullPage: true });
      await gamePicture(page).screenshot({ path: path.join(evidence, `credits-canvas-${width}-d${density}.png`) });
      await button(page, 'Pular créditos');
      await page.clock.runFor(35 * 30);
      await menuLines(page, ['Novo Jogo', 'Controles'], [120, 142]);
      await page.screenshot({ path: path.join(evidence, `menu-${width}-d${density}.png`), fullPage: true });
      await gamePicture(page).screenshot({ path: path.join(evidence, `menu-canvas-${width}-d${density}.png`) });
      await startMatch(page);
      await exactButton(page, 'Pausar').click();
      await menuLines(page, ['Continuar', 'Reiniciar', 'Menu principal'], [90, 112, 134]);
      await page.screenshot({ path: path.join(evidence, `pause-${width}-d${density}.png`), fullPage: true });
      await gamePicture(page).screenshot({ path: path.join(evidence, `pause-canvas-${width}-d${density}.png`) });
      await exactButton(page, 'Menu principal').click();
      await exactButton(page, 'Controles').click();
      const guide = page.locator('#game-help');
      const bounds = (await guide.boundingBox())!;
      const child = (await guide.locator(':scope > :first-child').boundingBox())!;
      assert.ok(child.x - bounds.x === 16 && child.y - bounds.y === 16);
      assert.equal(bounds.width - child.width, 32);
      assert.equal((await page.locator('#controls-keyboard').boundingBox())!.width, 304);
      assert.ok(await page.locator('#controls-special').isVisible());
      assert.ok(!(await page.locator('#controls-details').isVisible()));
      const last = (await guide.locator(':scope > :nth-child(4)').boundingBox())!;
      assert.ok(Math.abs(bounds.y + bounds.height - last.y - last.height - 16) < 0.01);
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
      await page.screenshot({ path: path.join(evidence, `guide-${width}-d${density}.png`), fullPage: true });
      await exactButton(page, 'Mais detalhes').click();
      assert.ok(await page.evaluate("Array.from(document.querySelectorAll('*')).filter(n => ['auto','scroll'].includes(getComputedStyle(n).overflowX)).every(n => n.scrollWidth <= n.clientWidth)"));
      await page.screenshot({ path: path.join(evidence, `guide-open-${width}-d${density}.png`), fullPage: true });
      await exactButton(page, 'Voltar').click();
      assert.equal(await page.evaluate("Object.values(window.__kofNodes).filter(n => n.tagName === 'IMG' && n.src.includes('/font-')).length"), 0);
      await context.close();
      console.log(`PASS complete credits/email at zoom100%, no bitmap fonts, guide padding/304px and closed Special at ${width}px density${density}`);
    }
  }
}

async function startupJourney(browser: JourneyBrowser, url: string, width: number): Promise<void> {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const startupPage = await context.newPage();
  await recordKeyboard(startupPage);
  await pausedClock(startupPage);
  await startupPage.goto(url);
  await startupPage.locator('#game-keyboard').waitFor({ state: 'attached' });
  assert.equal(await startupPage.evaluate('document.activeElement.tagName'), 'BODY');
  await tabTo(startupPage, 'game-keyboard');
  await startupPage.keyboard.down('Enter');
  await startupPage.keyboard.down('Enter');
  await startupPage.clock.runFor(30);
  await sceneIs(startupPage, 1);
  assert.equal(await anyButton(startupPage, 'Novo Jogo').count(), 0);
  await startupPage.keyboard.up('Enter');
  await startupPage.keyboard.press('Enter');
  await sceneIs(startupPage, 2);
  await startupPage.keyboard.press('Escape');
  assert.equal(await anyButton(startupPage, 'Novo Jogo').count(), 1);
  await startupPage.keyboard.press('Enter');
  assert.equal(await anyButton(startupPage, 'Pesado').count(), 1);
  await startupPage.keyboard.press('Enter');
  await advance(startupPage, TAKE_OFF_STEPS);
  assert.ok(await anyButton(startupPage, 'Pausar').isVisible());
  assert.equal(await startupPage.evaluate('document.activeElement.id'), 'game-keyboard');
  await sprite(startupPage, 'Middle.png', 0, 100);
  await startupPage.keyboard.down('ArrowRight');
  await startupPage.clock.runFor(180);
  await sprite(startupPage, 'Middle.png', 30, 100);
  await startupPage.keyboard.up('ArrowRight');
  await startupPage.clock.runFor(180);
  await sprite(startupPage, 'Middle.png', 30, 100);
  assert.equal(await startupPage.evaluate('pointerdowns'), 0);
  assert.deepEqual(await startupPage.evaluate("keyboardEvents.filter(e => e[1] === 'ArrowRight')"), [
    ['keydown', 'ArrowRight', 'game-keyboard'], ['keyup', 'ArrowRight', 'game-keyboard']]);
  await context.close();
  console.log(`PASS Tab/held Enter skips only the opening; new presses reach the match and arrows move 0→30, release stops, zero pointerdowns at ${width}px`);
}

async function keyboardJourney(browser: JourneyBrowser, url: string, resultUrl: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const count = (name: string) => anyButton(page, name).count();
  const waitForButton = (name: string) => waitFor(async () => (await count(name)) === 1, page);
  await openLoaded(page, url);
  await skipToMenu(page);
  await anyButton(page, 'Novo Jogo').focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await waitForButton('Pesado');
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  await waitForButton('Pausar');
  await openLoaded(page, url);
  const overlay = page.locator('#game-keyboard');
  assert.equal(await page.locator('input').count(), 0);
  assert.equal(await gamePicture(page).count(), 1);
  assert.deepEqual(await overlay.boundingBox(), { x: 0, y: 0, ...page.viewportSize()! });
  const field = (await overlay.locator('..').boundingBox())!;
  assert.deepEqual([field.width, field.height], [352, 440]);
  await page.keyboard.press('Tab');
  assert.ok(await overlay.evaluate(pageFunction('node => document.activeElement === node')));
  assert.equal(await overlay.locator('..').evaluate(pageFunction('node => getComputedStyle(node).outlineStyle')), 'solid');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await waitForButton('Passar cena');
  await page.keyboard.up('Enter');
  await page.keyboard.press('Escape');
  for (const next of ['Pesado', 'Pausar']) {
    await page.keyboard.press('Enter');
    await waitForButton(next);
  }
  let action = page.locator('#game-action');
  await overlay.focus();
  await page.keyboard.down('Space');
  await action.focus();
  await page.keyboard.up('Space');
  await page.waitForTimeout(90);
  assert.equal(await count('Pausar'), 1);
  await action.focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await waitForButton('Continuar');
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  await waitForButton('Pausar');
  await page.keyboard.press('Space');
  await waitForButton('Continuar');
  await page.keyboard.press('Space');
  await waitForButton('Pausar');
  await page.keyboard.down('Enter');
  await waitForButton('Continuar');
  await page.keyboard.press('Space');
  await waitForButton('Pausar');
  await page.keyboard.down('Enter');
  await page.waitForTimeout(90);
  assert.equal(await count('Pausar'), 1);
  await page.keyboard.up('Enter');
  await anyButton(page, 'Pausar').dispatchEvent('pointerdown');
  await anyButton(page, 'Pausar').dispatchEvent('pointercancel');
  await page.keyboard.down('Enter');
  await waitForButton('Continuar');
  await anyButton(page, 'Continuar').click();
  await waitForButton('Pausar');
  await page.keyboard.up('Enter');
  await overlay.focus();
  await page.keyboard.press('Enter');
  await waitForButton('Continuar');
  await page.keyboard.press('Enter');
  await waitForButton('Pausar');
  await anyButton(page, 'Pausar').click();
  await waitForButton('Continuar');
  await anyButton(page, 'Continuar').click();
  await waitForButton('Pausar');
  await overlay.focus();
  await page.keyboard.down('Enter');
  await waitForButton('Continuar');
  await page.mouse.click(20, 60);
  await page.keyboard.up('Enter');
  await overlay.click({ position: { x: 10, y: 10 } });
  await page.keyboard.down('Enter');
  await page.waitForTimeout(90);
  assert.equal(await count('Continuar'), 1);
  await page.keyboard.up('Enter');
  await page.keyboard.down('Enter');
  await waitForButton('Pausar');
  await page.keyboard.up('Enter');
  action = page.locator('#game-action');
  await action.focus();
  await page.keyboard.down('Enter');
  await waitForButton('Continuar');
  assert.equal(await page.locator('#game-action').evaluate(pageFunction('n => getComputedStyle(n).pointerEvents')), 'none');
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  await waitForButton('Pausar');
  await anyButton(page, 'Pausar').click();
  await waitForButton('Continuar');
  const paused = await gamePicture(page).screenshot();
  await page.waitForTimeout(160);
  assert.ok((await gamePicture(page).screenshot()).equals(paused));
  await anyButton(page, 'Continuar').click();
  await waitForButton('Pausar');
  await openLoaded(page, resultUrl);
  for (let life = 0; life < 3; life++) await exactButton(page, 'Hit ship').click();
  await waitForButton('Voltar ao menu');
  const result = await gamePicture(page).screenshot();
  await page.waitForTimeout(100);
  assert.ok(!(await gamePicture(page).screenshot()).equals(result));
  await anyButton(page, 'Voltar ao menu').focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await waitForButton('Novo Jogo');
  await anyButton(page, 'Novo Jogo').click();
  await anyButton(page, 'Pesado').click();
  await waitForButton('Pausar');
  for (let life = 0; life < 3; life++) await exactButton(page, 'Hit ship').click();
  await waitForButton('Voltar ao menu');
  await overlay.click({ position: { x: 10, y: 10 } });
  await page.keyboard.press('Enter');
  await waitForButton('Novo Jogo');
  assert.deepEqual(errors, []);
}

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { url: true, kof: true });
  const served = (use: (url: string) => Promise<void>) => (args.url ? use(args.url) : servedBuild({ kof: args.kof }, use));
  await served((url) => servedBuild({ kof: args.kof, fixture: path.join(ROOT, 'tests/weapons.kf') }, async (resultUrl) => {
    const browser = await launch();
    try {
      const startupContext = await browser.newContext({ viewport: { width: 800, height: 600 } });
      await creditsAnimation(browser, url);
      await menuPresentation(browser, url);
      await controlsGuide(browser, url);
      await retainedOptions(browser, url);
      await confirmationJourneys(browser, url);
      await repeatedEntrances(browser, url, resultUrl);
      await densityPresentation(browser, url);
      await startupContext.close();
      for (const width of [360, 1200]) await startupJourney(browser, url, width);
      await keyboardJourney(browser, url, resultUrl);
      await menuNavigation(browser, url);
      console.log('PASS menu, Enter and Space, conservative confirmation, pause, result and menu in Chrome');
    } finally {
      await browser.close();
    }
  }));
}

if (import.meta.main) {
  enterOwnCpuGroup();
  await main();
}
