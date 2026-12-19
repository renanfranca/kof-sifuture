import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { Page } from 'playwright';

import { sprite } from './browser-stage.ts';
import { bitmap, exactButton, pausedClock } from './fixture-page.ts';
import { alphaComposite, colorOf, decoded, filled, largestDifference } from './image.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, pageFunction, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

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

const CREDIT_LABELS = ['Copyright (c) 2006-2007', 'Renan Meneses', 'de Andrade Franca', 'contact:',
  'renan.andradefranca@gmail.com', 'Inc. All rights reserved.'];

async function recordMenu(page: Page): Promise<void> {
  await page.addInitScript(String.raw`
        window.menuShips = [];
        window.canvasTexts = [];
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        const clear = CanvasRenderingContext2D.prototype.clearRect;
        const text = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.clearRect = function(x, y, w, h) {
            if (w === this.canvas.width && h === this.canvas.height) window.canvasTexts = [];
            return clear.call(this, x, y, w, h);
        };
        CanvasRenderingContext2D.prototype.drawImage = function(image, x, y, ...rest) {
            const asset = image.src && image.src.split('/').pop();
            if (asset && /[23]lives\.png$/.test(asset)) window.menuShips.push([asset, x, y]);
            return draw.call(this, image, x, y, ...rest);
        };
        CanvasRenderingContext2D.prototype.fillText = function(label, x, y, ...rest) {
            const m = this.getTransform();
            const metrics = this.measureText(label);
            window.canvasTexts.push({label, x: m.a*x+m.c*y+m.e, y: m.b*x+m.d*y+m.f,
                size: parseFloat(this.font)*m.a, font: this.font, color: this.fillStyle,
                width: metrics.width*m.a, ascent: metrics.actualBoundingBoxAscent*m.d,
                descent: metrics.actualBoundingBoxDescent*m.d,
                matrix: [m.a,m.b,m.c,m.d,m.e,m.f]});
            return text.call(this, label, x, y, ...rest);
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
            if (args[2] === this.canvas.width && args[3] === this.canvas.height) window.shipDraw = null;
            return clear.apply(this, args);
        };
        CanvasRenderingContext2D.prototype.drawImage = function(image, x, y, ...args) {
            const name = image.src && image.src.split('/').pop();
            if (/^Middle2?\.png$/.test(name)) window.shipDraw = {name, x, y};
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

type CanvasText = { label: string; x: number; y: number; size: number; font: string; color: string; width: number; ascent: number; descent: number; matrix: number[] };

async function textLines(page: Page, labels: string[], x: number, baselines: number[], color: string, { settled = false } = {}): Promise<void> {
  const texts: CanvasText[] = await page.evaluate('canvasTexts');
  assert.deepEqual(texts.map((text) => text.label), labels, JSON.stringify(texts));
  const canvas = page.locator('canvas:visible');
  const bounds = (await canvas.boundingBox())!;
  for (let index = 0; index < Math.min(texts.length, baselines.length); index++) {
    const text = texts[index]!;
    const baseline = baselines[index]!;
    const context = JSON.stringify(text);
    assert.ok(Math.abs(text.x - x) < 0.001 && Math.abs(text.y - baseline) < 0.001, context);
    assert.ok(Math.abs(text.size - 16) < 0.001 && text.font === '10px sans-serif', context);
    assert.ok(text.color === color, context);
    assert.ok(Math.abs(text.matrix[0]! - 1.6) < 0.001 && Math.abs(text.matrix[3]! - 1.6) < 0.001, context);
    if (settled) {
      assert.ok(text.x >= 12 && text.x + text.width <= bounds.width - 12, context);
      assert.ok(baseline - text.ascent >= 12 && baseline + text.descent <= bounds.height - 12, context);
    }
  }
  assert.deepEqual(await canvas.evaluate(pageFunction("n => {const c=n.getContext('2d'),m=c.getTransform();return [m.a,m.b,m.c,m.d,m.e,m.f,c.fillStyle]}")), [1, 0, 0, 1, 0, 0, '#ffffff']);
}

async function menuLines(page: Page, labels: string[], positions: number[]): Promise<void> {
  await textLines(page, labels, 48, positions.map((y) => y + 14), '#ffffff');
  const texts: CanvasText[] = await page.evaluate('canvasTexts');
  const canvas = (await page.locator('canvas:visible').boundingBox())!;
  assert.ok(canvas.width === 176 && canvas.height === 220);
  for (let index = 0; index < Math.min(labels.length, positions.length, texts.length); index++) {
    const label = labels[index]!;
    const y = positions[index]!;
    const text = texts[index]!;
    const box = (await exactButton(page, label).boundingBox())!;
    assert.ok(box.width === 128 && box.height === 19);
    assert.ok(box.x - canvas.x === 48 && box.y - canvas.y === y);
    assert.ok(text.width <= 128);
    assert.ok(text.y - text.ascent >= y && text.y + text.descent <= y + 19);
  }
}

async function menuPixels(page: Page, positions: number[]): Promise<void> {
  const canvas = page.locator('canvas:visible');
  const rendered = decoded(await canvas.screenshot({ scale: 'css' }));
  const drawn = await bitmap(page);
  const background = await canvas.evaluate(pageFunction<string>("n => { for (let node = n; node; node = node.parentElement) { const color = getComputedStyle(node).backgroundColor; if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') return color; } return 'white'; }"));
  const drawing = alphaComposite(filled(drawn.width, drawn.height, colorOf(background)), drawn);
  for (const y of positions) {
    const largest = largestDifference(rendered.crop(48, y, 176, y + 19), drawing.crop(48, y, 176, y + 19));
    assert.ok(largest.every((maximum) => maximum <= 1), JSON.stringify([y, largest]));
  }
}

async function selectedLine(page: Page, name: string, y: number): Promise<void> {
  assert.equal(await page.evaluate('menuShips.slice(-1)[0][2]'), y);
  assert.equal(await exactButton(page, name).evaluate(pageFunction('n => getComputedStyle(n).outlineStyle')), 'none');
}

async function menuPresentation(browser: JourneyBrowser, url: string): Promise<void> {
  for (const width of [320, 1200]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    await recordMenu(page);
    await pausedClock(page);
    await page.goto(url);
    await exactButton(page, 'Pular créditos').click();
    await menuLines(page, ['Novo Jogo', 'Controles'], [120, 139]);
    await page.addStyleTag({ content: '#game-new, #game-controls, #game-continue, #game-restart, #game-menu { -webkit-text-fill-color: #eeeeee; }' });
    await menuPixels(page, [120, 139]);
    await page.clock.runFor(36 * 30);
    await exactButton(page, 'Controles').focus();
    await selectedLine(page, 'Controles', 139);
    await exactButton(page, 'Controles').hover();
    await menuPixels(page, [120, 139]);
    await sprite(page, '2lives.png', 18, 139);
    const surface = page.locator('#game-keyboard').locator('..');
    assert.deepEqual(await surface.evaluate(pageFunction('n => [getComputedStyle(n).outlineWidth, getComputedStyle(n).outlineColor]')), ['1px', 'rgb(128, 128, 128)']);
    await exactButton(page, 'Confirmar (Enter)').focus();
    await selectedLine(page, 'Controles', 139);
    assert.equal(await surface.evaluate(pageFunction('n => getComputedStyle(n).outlineStyle')), 'none');
    assert.equal(await page.locator('#game-action').evaluate(pageFunction('n => getComputedStyle(n).outlineWidth')), '1px');
    await exactButton(page, 'Novo Jogo').click();
    await exactButton(page, 'Pausar').click();
    await menuLines(page, ['Continuar', 'Reiniciar', 'Menu principal'], [80, 99, 118]);
    await menuPixels(page, [80, 99, 118]);
    await exactButton(page, 'Menu principal').focus();
    await selectedLine(page, 'Menu principal', 118);
    await exactButton(page, 'Menu principal').hover();
    await page.clock.runFor(30);
    await menuPixels(page, [80, 99, 118]);
    await sprite(page, '2lives.png', 18, 118);
    assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
    await page.close();
    console.log(`PASS Portuguese sans-serif menus at x48/16px, ship selection and independent neutral focus at ${width}px`);
  }
}

async function creditsAnimation(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = CREDITS_EVIDENCE;
  mkdirSync(evidence, { recursive: true });
  for (const width of [320, 1200]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    await pausedClock(page);
    await recordMenu(page);
    await page.goto(url);
    const overlay = page.locator('#game-keyboard');
    await overlay.focus();
    await page.keyboard.press('ArrowLeft');

    const credits = (x: number, y0: number, y1: number) =>
      textLines(page, CREDIT_LABELS, x, [y0 + 16, y0 + 40, y0 + 64, y1 + 16, y1 + 40, y1 + 64], '#0080ff', { settled: x === 12 && y0 === 40 });

    const canvas = page.locator('canvas:visible');
    assert.ok((await canvas.boundingBox())!.width === 262 && (await canvas.boundingBox())!.height === 260);
    assert.ok((await overlay.boundingBox())!.width === 262 && (await overlay.boundingBox())!.height === 260);
    assert.equal(await overlay.locator('..').evaluate(pageFunction('n => getComputedStyle(n).backgroundColor')), 'rgb(18, 18, 18)');
    for (const name of ['↑', '↓', '←', '→', 'Especial']) {
      assert.ok(!(await exactButton(page, name).isVisible()));
    }
    await credits(-262, 40, 136);
    await page.clock.runFor(30);
    await credits(-257, 40, 136);
    for (let press = 0; press < 5; press++) await page.keyboard.press('ArrowLeft');
    await credits(-257, 40, 136);
    await page.clock.runFor(53 * 30);
    await credits(8, 40, 136);
    await page.clock.runFor(30);
    await credits(12, 40, 136);
    await page.screenshot({ path: path.join(evidence, `credits-arrived-${width}.png`), fullPage: true });
    await page.clock.runFor(199 * 30);
    await credits(12, 40, 136);
    await page.keyboard.press('ArrowLeft');
    await credits(12, 40, 136);
    await page.clock.runFor(30);
    await credits(12, 40, 136);
    await page.clock.runFor(30);
    await credits(12, 41, 135);
    await page.clock.runFor(206 * 30);
    await credits(12, 247, -71);
    await page.clock.runFor(30);
    await credits(12, 248, -72);
    await page.clock.runFor(11 * 30);
    await credits(12, 259, -83);
    await page.clock.runFor(30);
    await credits(12, 260, -84);
    await page.clock.runFor(30);
    assert.ok(await exactButton(page, 'Pular créditos').isVisible());
    assert.deepEqual(await page.evaluate('canvasTexts'), []);
    assert.ok(await canvas.evaluate(pageFunction("n => Array.from(n.getContext('2d').getImageData(0,0,n.width,n.height).data).every(v=>v===0)")));
    await page.screenshot({ path: path.join(evidence, `credits-terminal-${width}.png`), fullPage: true });
    await page.clock.runFor(30);
    assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
    assert.deepEqual(await page.evaluate('menuShips.slice(-1)'), [['3lives.png', -30, 120]]);
    await page.clock.runFor(30);
    await sprite(page, '3lives.png', -20, 120);
    await page.clock.runFor(10 * 30);
    await sprite(page, '3lives.png', 80, 120);
    await overlay.focus();
    await page.keyboard.press('ArrowDown');
    await sprite(page, '3lives.png', 80, 139);
    await page.keyboard.press('ArrowUp');
    await sprite(page, '3lives.png', 80, 120);
    await page.screenshot({ path: path.join(evidence, `menu-jets-${width}.png`), fullPage: true });
    await page.clock.runFor(30);
    await sprite(page, '2lives.png', 87, 120);
    await page.clock.runFor(30);
    await sprite(page, '2lives.png', 84, 120);
    await page.clock.runFor(22 * 30);
    await sprite(page, '2lives.png', 18, 120, { occluded: [[46, 118, 50, 141]] });
    await page.clock.runFor(30);
    await sprite(page, '2lives.png', 18, 120, { occluded: [[46, 118, 50, 141]] });
    await page.screenshot({ path: path.join(evidence, `menu-${width}.png`), fullPage: true });
    await page.close();
    console.log(`PASS credits frames0/1/54/55/254/255/256/462/463/474/475/476/477, six-second hold, text geometry/color/transform isolation and entrance0/1/11/12/13/35/36 at ${width}px`);
  }
}

async function menuNavigation(browser: JourneyBrowser, url: string): Promise<void> {
  for (const width of [320, 1200]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: true });
    const page = await context.newPage();
    await recordMenu(page);
    await pausedClock(page);
    await page.goto(url);
    const overlay = page.locator('#game-keyboard');
    await overlay.tap();
    assert.equal(await exactButton(page, 'Controles').count(), 1);
    assert.equal(await exactButton(page, 'Carregar').count(), 0);
    assert.equal(await exactButton(page, 'Opções').count(), 0);
    await exactButton(page, '↓').tap();
    await exactButton(page, '↓').tap();
    await selectedLine(page, 'Controles', 139);
    await exactButton(page, '↑').tap();
    await selectedLine(page, 'Novo Jogo', 120);
    await overlay.focus();
    await page.keyboard.down('ArrowDown');
    await page.keyboard.down('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await exactButton(page, 'Voltar').count(), 1);
    const explanation = page.locator('#game-help');
    assert.ok(await explanation.isVisible());
    for (const term of ['Tab', 'Enter', '1', 'diagonal', 'Solte', 'Especial']) {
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
    assert.equal(await exactButton(page, 'Pausar').count(), 1);
    await page.keyboard.press('Enter');
    assert.equal(await exactButton(page, 'Reiniciar').count(), 1);
    assert.equal(await exactButton(page, 'Menu principal').count(), 1);
    await page.screenshot({ path: path.join(CREDITS_EVIDENCE, `pause-${width}.png`), fullPage: true });
    await page.keyboard.down('ArrowDown');
    await page.keyboard.down('ArrowDown');
    await selectedLine(page, 'Reiniciar', 99);
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await selectedLine(page, 'Menu principal', 118);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await selectedLine(page, 'Continuar', 80);
    await exactButton(page, 'Menu principal').tap();
    await page.clock.runFor(60);
    assert.equal(await exactButton(page, 'Novo Jogo').count(), 1);
    assert.equal(await exactButton(page, 'Pular créditos').count(), 0);
    await exactButton(page, 'Controles').tap();
    await exactButton(page, 'Voltar').tap();
    await exactButton(page, 'Novo Jogo').tap();
    assert.equal(await exactButton(page, 'Pausar').count(), 1);
    await context.close();
    console.log(`PASS credits skip, bounded menu, Controls and pause navigation at ${width}px`);
  }
}

const KEYBOARD_MODES = ['Enter', 'Space'];

async function confirmationJourneys(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = CREDITS_EVIDENCE;
  for (const width of [320, 1200]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: true });
    let page = await context.newPage();
    await recordMenu(page);
    await recordKeyboard(page);
    await pausedClock(page);
    await page.goto(url);
    await exactButton(page, 'Pular créditos').click();
    for (const mode of ['Enter', 'Space', 'click', 'touch']) {
      const controls = exactButton(page, 'Controles');
      await controls.focus();
      const confirm = exactButton(page, 'Confirmar (Enter)');
      await confirm.focus();
      await selectedLine(page, 'Controles', 139);
      if (mode === 'touch') await controls.tap();
      else if (mode === 'click') await confirm.click();
      else await page.keyboard.press(mode);
      assert.ok(await exactButton(page, 'Voltar').isVisible());
      await exactButton(page, 'Voltar').click();
      assert.deepEqual(await page.evaluate('menuShips.slice(-1)[0]'), ['3lives.png', -30, 139]);
      await page.clock.runFor(35 * 30);
      await sprite(page, '2lives.png', 18, 139, { occluded: [[46, 137, 50, 160]] });
    }

    for (const mode of ['Enter', 'Space', 'click', 'touch']) {
      await exactButton(page, 'Novo Jogo').focus();
      const confirm = exactButton(page, 'Confirmar (Enter)');
      await confirm.focus();
      if (mode === 'touch') await exactButton(page, 'Novo Jogo').tap();
      else if (mode === 'click') await confirm.click();
      else await page.keyboard.press(mode);
      assert.ok(await exactButton(page, 'Pausar').isVisible());
      for (const option of ['Continuar', 'Reiniciar', 'Menu principal']) {
        await exactButton(page, 'Pausar').click();
        const target = exactButton(page, option);
        const oldBox = (await target.boundingBox())!;
        const canvas = (await page.locator('canvas:visible').boundingBox())!;
        assert.ok(oldBox.y - canvas.y === ({ Continuar: 80, Reiniciar: 99, 'Menu principal': 118 } as Record<string, number>)[option], JSON.stringify([option, oldBox, canvas]));
        await target.focus();
        await exactButton(page, 'Confirmar (Enter)').focus();
        if (mode === 'touch') await target.tap();
        else if (mode === 'click') await exactButton(page, 'Confirmar (Enter)').click();
        else await page.keyboard.press(mode);
        assert.ok(await exactButton(page, option !== 'Menu principal' ? 'Pausar' : 'Novo Jogo').isVisible());
      }
      await exactButton(page, 'Novo Jogo').click();
      await exactButton(page, 'Pausar').click();
      await exactButton(page, 'Menu principal').click();
    }

    await page.screenshot({ path: path.join(evidence, `confirmation-menu-${width}.png`), fullPage: true });
    await exactButton(page, 'Novo Jogo').click();
    await exactButton(page, 'Pausar').click();
    await page.screenshot({ path: path.join(evidence, `confirmation-pause-${width}.png`), fullPage: true });
    for (const mode of ['Enter', 'Space', 'click', 'touch']) {
      const entryContext = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true });
      page = await entryContext.newPage();
      await recordKeyboard(page);
      await pausedClock(page);
      await page.goto(url);
      await tabTo(page, 'game-action');
      await page.keyboard.press('Enter');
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
      assert.ok(await exactButton(page, 'Pausar').isVisible());
      assert.equal(await page.evaluate('document.activeElement.id'), 'game-new', mode);
      assert.equal(await target.innerText(), 'Teclado do jogo');
      assert.ok(await exactButton(page, 'Teclado do jogo').evaluate(pageFunction('n => n === document.activeElement')));
      assert.equal(await target.evaluate(pageFunction('n => getComputedStyle(n).pointerEvents')), 'none');
      assert.equal(await page.locator('#game-keyboard').locator('..').evaluate(pageFunction('n => getComputedStyle(n).outlineStyle')), 'solid');
      if (KEYBOARD_MODES.includes(mode)) await page.keyboard.up(mode);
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
        assert.ok(await exactButton(page, '↑').evaluate(pageFunction('n => document.activeElement === n')));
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
    console.log(`PASS every menu/pause option via Enter, Confirmar/Space/click and direct touch; retained controls isolated after three held-Enter transitions at ${width}px`);
  }
}

async function controlsGuide(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = CREDITS_EVIDENCE;
  for (const width of [320, 1200]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: true });
    const page = await context.newPage();
    await pausedClock(page);
    await page.goto(url);
    await exactButton(page, 'Pular créditos').click();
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
      assert.deepEqual(await guide.evaluate(pageFunction('n => [getComputedStyle(n).fontSize, getComputedStyle(n).lineHeight, getComputedStyle(n).fontFamily, getComputedStyle(n).gap]')), ['14px', '20px', 'sans-serif', '12px']);
      assert.equal((await guide.boundingBox())!.width, 248);
      assert.deepEqual(await guide.evaluate(pageFunction("n => ['paddingTop','paddingRight','paddingBottom','paddingLeft'].map(k => getComputedStyle(n)[k])")), new Array(4).fill('16px'));
      assert.equal((await guide.locator('table').boundingBox())!.width, 216);
      const special = guide.locator('#controls-special');
      assert.ok(await special.isVisible());
      assert.equal((await special.boundingBox())!.width, 216);
      assert.ok(await special.getByText('Especial', { exact: true }).isVisible());
      assert.equal(await special.innerText(), 'Especial\nO botão Especial fica à direita da área de jogo. Quando estiver habilitado, toque nele para lançar três feixes e gastar uma carga. No teclado, use 1 com foco no jogo. Segurar não repete o disparo.\nDepois de atingir a potência máxima da arma, pegar outro item de evolução concede uma carga.');
      assert.ok((await special.boundingBox())!.y < (await page.locator('#game-details').boundingBox())!.y);
      const windowBox = (await page.locator('.kof-window').boundingBox())!;
      const backBox = (await back.boundingBox())!;
      assert.ok(backBox.y + backBox.height <= windowBox.y + windowBox.height);
      assert.equal((await page.locator('#controls-heading').boundingBox())!.height, 44);
      assert.equal((await page.locator('#game-keyboard').boundingBox())!.height, 44);
      assert.ok(!(await page.locator('canvas:visible').isVisible()));
      for (const name of ['↑', '↓', '←', '→', 'Especial']) {
        assert.ok(!(await exactButton(page, name).isVisible()));
      }
      assert.ok(await page.getByText('Na abertura, use Tab ou clique em um controle. O foco do menu permite jogar sem clicar na área; ela continua disponível por clique ou Tab.', { exact: true }).isVisible());
      assert.deepEqual(await guide.locator('th').allTextContents(), ['Tecla', 'Ação']);
      assert.deepEqual(await guide.locator('td').allTextContents(), ['Setas', 'Mover a nave na partida', '↑ / ↓', 'Escolher uma opção nos menus', 'Enter', 'Confirmar nos menus; pausar na partida', '1', 'Usar o especial quando disponível']);
      assert.deepEqual(await guide.locator('#controls-touch li').allTextContents(), ['Toque em uma opção do menu para abri-la.', 'Segure as setas para mover. Combine duas para fazer diagonal.', 'Solte todas as setas para parar.', 'Especial: uma tentativa por pressão, quando disponível.', 'Pausar: abrir o menu da pausa.']);
      for (const title of ['Teclado', 'Toque']) {
        assert.equal(await guide.getByText(title, { exact: true }).evaluate(pageFunction('n => getComputedStyle(n).fontSize')), '16px');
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
      for (const term of ['opostas', 'última', 'Arrasto', 'cancelamento', 'Soltar uma', 'prioridade', 'disponível', 'foco', 'Espaço', 'Enter/Espaço']) {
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
      assert.ok(await page.locator('canvas:visible').isVisible());
      assert.equal((await page.locator('#game-keyboard').boundingBox())!.height, 220);
      assert.ok(!(await guide.isVisible()));
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
    }
    await context.close();
    console.log(`PASS compact Controls, 14/16px guide, closed/open/reset details and Enter/Space/click/touch without duplicate transitions at ${width}px`);
  }
}

const RETAINED_TARGETS: Record<string, string> = { Controles: '#game-controls', Reiniciar: '#game-restart', 'Menu principal': '#game-menu' };

async function retainedOptions(browser: JourneyBrowser, url: string): Promise<void> {
  for (const width of [320, 1200]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: true });
    const page = await context.newPage();
    await recordMenu(page);
    await pausedClock(page);
    await page.goto(url);
    await exactButton(page, 'Pular créditos').click();
    for (const [option, heldKey] of [['Controles', 'Enter'], ['Reiniciar', 'Enter'], ['Menu principal', 'Enter'],
      ['Controles', 'Space'], ['Reiniciar', 'Space'], ['Menu principal', 'Space']] as const) {
      if (option !== 'Controles') {
        await exactButton(page, 'Novo Jogo').click();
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
        await selectedLine(page, 'Controles', 139);
      }
      if (heldKey === 'Enter') await page.keyboard.press('Space');
      else await page.keyboard.down('Space');
      await page.touchscreen.tap(oldBox.x + oldBox.width / 2, oldBox.y + 1);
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
        await exactButton(page, 'Novo Jogo').click();
        await exactButton(page, 'Pausar').click();
        await exactButton(page, 'Menu principal').click();
      } else if (option === 'Reiniciar') {
        await exactButton(page, 'Pausar').focus();
        await page.keyboard.press('Enter');
        assert.ok(await exactButton(page, 'Continuar').isVisible());
        await exactButton(page, 'Menu principal').click();
      } else {
        await exactButton(page, 'Confirmar (Enter)').focus();
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('Enter');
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
  for (const width of [320, 1200]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    await recordMenu(page);
    await pausedClock(page);
    await page.goto(url);

    const arrival = async (selection: number) => {
      const y = 120 + selection * 19;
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
      await sprite(page, '2lives.png', 18, y);
      await page.clock.runFor(90);
      assert.deepEqual(await page.evaluate('menuShips.slice(-1)[0]'), ['2lives.png', 18, y]);
      assert.equal(await exactButton(page, 'Pular créditos').count(), 0);
    };

    await exactButton(page, 'Pular créditos').click();
    await arrival(0);
    for (let round = 0; round < 2; round++) {
      await exactButton(page, 'Controles').click();
      await exactButton(page, 'Voltar').click();
      await arrival(1);
      await exactButton(page, 'Novo Jogo').click();
      await exactButton(page, 'Pausar').click();
      await exactButton(page, 'Menu principal').click();
      await arrival(0);
    }
    await exactButton(page, 'Controles').click();
    await exactButton(page, 'Voltar').click();
    assert.deepEqual(await page.evaluate('menuShips.slice(-1)[0]'), ['3lives.png', -30, 139]);
    await exactButton(page, 'Novo Jogo').click();
    assert.ok(await exactButton(page, 'Pausar').isVisible());
    await page.goto(resultUrl);
    for (let round = 0; round < 2; round++) {
      for (let hit = 0; hit < 3; hit++) await exactButton(page, 'Hit ship').click();
      const conclude = exactButton(page, 'Concluir contagem');
      if (await conclude.isVisible()) await conclude.click();
      await exactButton(page, 'Voltar ao menu').click();
      await arrival(0);
      await exactButton(page, 'Novo Jogo').click();
    }
    await page.close();
    console.log(`PASS repeated real skip/Controls/pause/result arrivals at -30/-20/80/87/18, repaint and early confirmation at ${width}px`);
  }
}

async function densityPresentation(browser: JourneyBrowser, url: string): Promise<void> {
  const evidence = CREDITS_EVIDENCE;
  mkdirSync(evidence, { recursive: true });
  for (const width of [320, 1200]) {
    for (const density of [1, 2]) {
      const context = await browser.newContext({ viewport: { width, height: 1100 }, deviceScaleFactor: density });
      const page = await context.newPage();
      await recordMenu(page);
      await pausedClock(page);
      await page.goto(url);
      await page.waitForFunction("Object.values(window.__kofNodes).filter(n => n.tagName === 'IMG').every(n => n.complete && n.naturalWidth > 0)");
      await page.clock.runFor(55 * 30);
      await textLines(page, CREDIT_LABELS, 12, [56, 80, 104, 152, 176, 200], '#0080ff', { settled: true });
      assert.ok(await page.locator('canvas:visible').evaluate(pageFunction("n => {const p=n.getContext('2d').getImageData(0,0,n.width,n.height).data;for(let i=3;i<p.length;i+=4){if(p[i]>0&&p[i]<255)return true;}return false;}")));
      assert.equal(await page.evaluate('devicePixelRatio'), density);
      assert.equal(await page.evaluate('visualViewport.scale'), 1);
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
      await page.screenshot({ path: path.join(evidence, `credits-${width}-d${density}.png`), fullPage: true });
      await page.locator('canvas:visible').screenshot({ path: path.join(evidence, `credits-canvas-${width}-d${density}.png`) });
      await exactButton(page, 'Pular créditos').click();
      await page.clock.runFor(35 * 30);
      await menuLines(page, ['Novo Jogo', 'Controles'], [120, 139]);
      await page.screenshot({ path: path.join(evidence, `menu-${width}-d${density}.png`), fullPage: true });
      await page.locator('canvas:visible').screenshot({ path: path.join(evidence, `menu-canvas-${width}-d${density}.png`) });
      await exactButton(page, 'Novo Jogo').click();
      await exactButton(page, 'Pausar').click();
      await menuLines(page, ['Continuar', 'Reiniciar', 'Menu principal'], [80, 99, 118]);
      await page.screenshot({ path: path.join(evidence, `pause-${width}-d${density}.png`), fullPage: true });
      await page.locator('canvas:visible').screenshot({ path: path.join(evidence, `pause-canvas-${width}-d${density}.png`) });
      await exactButton(page, 'Menu principal').click();
      await exactButton(page, 'Controles').click();
      const guide = page.locator('#game-help');
      const bounds = (await guide.boundingBox())!;
      const child = (await guide.locator(':scope > :first-child').boundingBox())!;
      assert.ok(child.x - bounds.x === 16 && child.y - bounds.y === 16);
      assert.equal(bounds.width - child.width, 32);
      assert.equal((await guide.locator('table').boundingBox())!.width, 216);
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
      console.log(`PASS 16px smooth text, complete credits/email at zoom100%, no bitmap fonts, guide padding/216px and closed Special at ${width}px density${density}`);
    }
  }
}

async function startupJourney(browser: JourneyBrowser, url: string, width: number): Promise<void> {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const startupPage = await context.newPage();
  await recordKeyboard(startupPage);
  await pausedClock(startupPage);
  await startupPage.goto(url);
  assert.equal(await startupPage.evaluate('document.activeElement.tagName'), 'BODY');
  await tabTo(startupPage, 'game-action');
  await startupPage.keyboard.down('Enter');
  await startupPage.keyboard.down('Enter');
  await startupPage.clock.runFor(30);
  assert.equal(await anyButton(startupPage, 'Novo Jogo').count(), 1);
  assert.equal(await anyButton(startupPage, 'Pausar').count(), 0);
  await startupPage.keyboard.up('Enter');
  for (const label of ['↑', '←', '→', '↓']) {
    assert.equal(await exactButton(startupPage, label).isDisabled(), label === '←' || label === '→');
  }
  await startupPage.keyboard.press('Enter');
  assert.ok(await anyButton(startupPage, 'Pausar').isVisible());
  assert.equal(await startupPage.evaluate('document.activeElement.id'), 'game-action');
  await sprite(startupPage, 'Middle.png', 0, 100);
  await startupPage.keyboard.down('ArrowRight');
  await startupPage.clock.runFor(180);
  await sprite(startupPage, 'Middle.png', 30, 100);
  await startupPage.keyboard.up('ArrowRight');
  await startupPage.clock.runFor(180);
  await sprite(startupPage, 'Middle.png', 30, 100);
  assert.equal(await startupPage.evaluate('pointerdowns'), 0);
  assert.deepEqual(await startupPage.evaluate("keyboardEvents.filter(e => e[1] === 'ArrowRight')"), [
    ['keydown', 'ArrowRight', 'game-action'], ['keyup', 'ArrowRight', 'game-action']]);
  await context.close();
  console.log(`PASS Tab/held Enter opens only menu; new Enter starts and action arrows move 0→30, release stops, zero pointerdowns at ${width}px`);
}

async function keyboardJourney(browser: JourneyBrowser, url: string, resultUrl: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const count = (name: string) => anyButton(page, name).count();
  const waitForButton = (name: string) => waitFor(async () => (await count(name)) === 1, page);
  await page.goto(url);
  await anyButton(page, 'Pular créditos').click();
  await anyButton(page, 'Novo Jogo').focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await waitForButton('Pausar');
  await page.keyboard.up('Enter');
  await page.goto(url);
  const overlay = page.locator('#game-keyboard');
  assert.equal(await page.locator('input').count(), 0);
  assert.equal(await page.locator('canvas:visible').count(), 1);
  assert.equal((await overlay.boundingBox())!.width, 262);
  assert.equal((await overlay.boundingBox())!.height, 260);
  for (const label of ['↑', '←', '→', '↓']) {
    const zone = exactButton(page, label);
    assert.ok(!(await zone.isVisible()));
  }
  await page.keyboard.press('Tab');
  assert.ok(await overlay.evaluate(pageFunction('node => document.activeElement === node')));
  assert.equal(await overlay.locator('..').evaluate(pageFunction('node => getComputedStyle(node).outlineStyle')), 'solid');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await waitForButton('Novo Jogo');
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  await waitForButton('Pausar');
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
  await page.mouse.click(500, 500);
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
  const actionBox = (await action.boundingBox())!;
  await page.mouse.move(actionBox.x + actionBox.width / 2, actionBox.y + actionBox.height / 2);
  await page.mouse.down();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(90);
  assert.equal(await count('Continuar'), 1);
  await page.mouse.up();
  await waitForButton('Pausar');
  await page.keyboard.up('Enter');
  await anyButton(page, 'Pausar').click();
  await waitForButton('Continuar');
  const paused = await page.locator('canvas:visible').screenshot();
  await page.waitForTimeout(160);
  assert.ok((await page.locator('canvas:visible').screenshot()).equals(paused));
  await anyButton(page, 'Continuar').click();
  await waitForButton('Pausar');
  await page.goto(resultUrl);
  for (let life = 0; life < 3; life++) await exactButton(page, 'Hit ship').click();
  await waitForButton('Voltar ao menu');
  const result = await page.locator('canvas:visible').screenshot();
  await page.waitForTimeout(100);
  assert.ok(!(await page.locator('canvas:visible').screenshot()).equals(result));
  await anyButton(page, 'Voltar ao menu').focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await waitForButton('Novo Jogo');
  await anyButton(page, 'Novo Jogo').click();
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
      for (const width of [320, 1200]) await startupJourney(browser, url, width);
      await keyboardJourney(browser, url, resultUrl);
      await menuNavigation(browser, url);
      console.log('PASS menu, Enter and Space, conservative confirmation, pause, result and menu in Chrome');
    } finally {
      await browser.close();
    }
  }));
}

if (import.meta.main) await main();
