import assert from 'node:assert/strict';

import type { Page } from 'playwright';

import { advance, exactButton, pausedClock } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

async function openedGame(browser: JourneyBrowser, url: string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 393, height: 740 }, hasTouch: true });
  await pausedClock(page);
  await page.goto(url);
  return page;
}

async function startMatch(page: Page): Promise<void> {
  await exactButton(page, 'Pular créditos').click();
  await exactButton(page, 'Novo Jogo').click();
  await exactButton(page, 'Pausar').waitFor();
}

async function gameOnItsOwnPage(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);

  assert.equal(await page.getByText('terminated').count(), 0);
  assert.equal(await page.getByText('Kof output').count(), 0);
  assert.equal(await page.title(), 'SiFuture em Kof');
  await page.close();
  console.log('PASS the game opens on its own page, without the Kof frame');
}

async function matchWithoutSerialization(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);
  await startMatch(page);
  await page.evaluate("globalThis.kof__uiRootHtml = 'marker'");

  await advance(page);

  assert.equal(await page.evaluate('globalThis.kof__uiRootHtml'), 'marker');
  await page.close();
  console.log('PASS a match step does not turn the page into text');
}

async function twoPicturesPerStep(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);
  await startMatch(page);
  await page.clock.runFor(30);
  await page.evaluate(`window.pictures = 0; window.tiles = [];
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.clearRect = function(...area) {
      if (area[3] === this.canvas.height) { window.pictures++; window.tiles.push(null); }
      return clear.apply(this, area);
    };
    CanvasRenderingContext2D.prototype.drawImage = function(image, x, y) {
      if (window.tiles.at(-1) === null && image.src.endsWith('/background.png')) window.tiles[window.tiles.length - 1] = x / 4 + 4;
      return draw.call(this, image, x, y);
    };`);

  await page.clock.runFor(3000);

  const positions = await page.evaluate<number[]>('window.tiles');
  assert.equal(await page.evaluate('window.pictures'), 200);
  const moves = positions.slice(1).map((position, index) => (positions[index]! - position + 60) % 60);
  assert.deepEqual([...new Set(moves)], [2.5]);
  await page.close();
  console.log('PASS three seconds are 100 steps and 200 pictures, one halfway and one on each step');
}

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { url: true, kof: true });
  const journeys = async (url: string) => {
    const browser = await launch();
    try {
      await gameOnItsOwnPage(browser, url);
      await matchWithoutSerialization(browser, url);
      await twoPicturesPerStep(browser, url);
    } finally {
      await browser.close();
    }
  };
  if (args.url) await journeys(args.url);
  else await servedBuild({ kof: args.kof }, journeys);
}

if (import.meta.main) await main();
