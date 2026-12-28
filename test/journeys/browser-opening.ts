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

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { url: true, kof: true });
  const journeys = async (url: string) => {
    const browser = await launch();
    try {
      await gameOnItsOwnPage(browser, url);
      await matchWithoutSerialization(browser, url);
    } finally {
      await browser.close();
    }
  };
  if (args.url) await journeys(args.url);
  else await servedBuild({ kof: args.kof }, journeys);
}

if (import.meta.main) await main();
