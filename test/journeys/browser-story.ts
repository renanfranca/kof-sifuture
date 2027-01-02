import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import type { Page } from 'playwright';

import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { advance, button, exactButton, openLoaded, pausedClock, skipToMenu } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';
import { sceneIs, STORY, typedSentence } from './story-page.ts';

const EVIDENCE = path.join(import.meta.dirname, '../../.agent/tmp/story-browser');
const PHONE = { width: 360, height: 640 };

async function storyOpened(browser: JourneyBrowser, url: string, viewport = PHONE): Promise<Page> {
  const page = await browser.newPage({ viewport, hasTouch: true });
  await pausedClock(page);
  await openLoaded(page, url);
  await button(page, 'Pular abertura');
  return page;
}

async function sentencesAreTyped(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await storyOpened(browser, url);
  for (const [index, { steps, sentence }] of STORY.entries()) {
    assert.equal(await typedSentence(page), '');
    await sceneIs(page, index + 1);
    await advance(page, steps - 50);
    assert.equal(await typedSentence(page), sentence);
    await advance(page, 49);
    await sceneIs(page, index + 1);
    await advance(page);
  }
  await exactButton(page, 'Pular créditos').waitFor();
  assert.ok(!(await exactButton(page, 'Próxima cena').isVisible()));
  await page.close();
  console.log('PASS each scene lasts its steps, and its sentence is typed from nothing and whole 1.5 s before the next one');
}

const overlap = (a: DOMRectLike, b: DOMRectLike): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
type DOMRectLike = { x: number; y: number; width: number; height: number };

async function everythingFits(browser: JourneyBrowser, url: string): Promise<void> {
  mkdirSync(EVIDENCE, { recursive: true });
  for (const viewport of [{ width: 352, height: 440 }, PHONE, { width: 1200, height: 1000 }]) {
    const page = await storyOpened(browser, url, viewport);
    for (const [index, { steps }] of STORY.entries()) {
      await advance(page, steps - 50);
      const caption = (await page.locator('[id^="story-caption-"]').boundingBox())!;
      const buttons = await Promise.all(['Próxima cena', 'Pular história'].map(async (name) => (await exactButton(page, name).boundingBox())!));
      const seen = JSON.stringify([viewport, index + 1, caption, buttons]);
      for (const box of [caption, ...buttons]) assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, seen);
      assert.ok(buttons.every((box) => box.height >= 44 && !overlap(box, caption)) && !overlap(buttons[0]!, buttons[1]!), seen);
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'));
      await page.screenshot({ path: path.join(EVIDENCE, `scene-${index + 1}-${viewport.width}.png`) });
      await button(page, 'Próxima cena');
    }
    await page.close();
  }
  console.log('PASS the sentence and both buttons fit, apart from each other, in the six scenes at 352x440, 360x640 and 1200x1000');
}

async function eachTouchPassesOneScene(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await storyOpened(browser, url);
  await advance(page, 40);
  await exactButton(page, 'Próxima cena').tap();
  await sceneIs(page, 2);
  assert.equal(await typedSentence(page), '');
  await advance(page, 40);
  await page.touchscreen.tap(180, 200);
  await sceneIs(page, 3);
  await exactButton(page, 'Pular história').tap();
  await exactButton(page, 'Novo Jogo').waitFor();
  await page.close();
  console.log('PASS a touch on the button and a touch on the picture pass one scene each, and the other button opens the menu');
}

async function heldKeysPassOneScene(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await browser.newPage({ viewport: PHONE });
  await pausedClock(page);
  await openLoaded(page, url);
  const hold = async (key: string) => {
    for (let repeat = 0; repeat < 20; repeat++) await page.keyboard.down(key);
    await page.keyboard.up(key);
  };
  for (const [index, key] of ['Enter', 'Enter', 'Space', 'ArrowRight'].entries()) {
    await hold(key);
    await sceneIs(page, index + 1);
  }
  for (const key of ['Enter', 'Space']) {
    await exactButton(page, 'Próxima cena').focus();
    await hold(key);
    await sceneIs(page, key === 'Enter' ? 5 : 6);
  }
  await page.close();
  console.log('PASS twenty repeats of Enter, Space or the right arrow pass one scene only, on the page and on the button');
}

async function everySceneCanBeSkipped(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await storyOpened(browser, url);
  for (let scene = 1; scene <= STORY.length; scene++) {
    for (let passed = 1; passed < scene; passed++) await page.keyboard.press('ArrowRight');
    await sceneIs(page, scene);
    await advance(page, 40);
    if (scene % 2 === 0) await page.keyboard.press('Escape');
    else await exactButton(page, 'Pular história').press('Enter');
    assert.ok(await exactButton(page, 'Novo Jogo').isVisible());
    assert.equal(await page.evaluate('document.activeElement.id'), 'game-keyboard');
    await page.keyboard.press('Enter');
    assert.ok(await exactButton(page, 'Pesado').isVisible());
    await page.reload({ waitUntil: 'networkidle' });
    await button(page, 'Pular abertura');
    await sceneIs(page, 1);
  }
  await page.close();
  console.log('PASS Escape and the button open the menu from every scene, the next Enter opens the hangar, and a reload plays the story again');
}

async function storyPlaysOnce(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await browser.newPage({ viewport: PHONE });
  await pausedClock(page);
  await openLoaded(page, url);
  await skipToMenu(page);
  await button(page, 'Controles');
  await button(page, 'Voltar');
  assert.ok(await exactButton(page, 'Novo Jogo').isVisible());
  assert.equal(await exactButton(page, 'Pular história').count(), 0);
  await page.close();
  console.log('PASS the story does not play again on the way back to the menu');
}

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { url: true, kof: true });
  const journeys = async (url: string) => {
    const browser = await launch();
    try {
      await sentencesAreTyped(browser, url);
      await everythingFits(browser, url);
      await eachTouchPassesOneScene(browser, url);
      await heldKeysPassOneScene(browser, url);
      await everySceneCanBeSkipped(browser, url);
      await storyPlaysOnce(browser, url);
    } finally {
      await browser.close();
    }
  };
  if (args.url) await journeys(args.url);
  else await servedBuild({ kof: args.kof }, journeys);
}

if (import.meta.main) {
  enterOwnCpuGroup();
  await main();
}
