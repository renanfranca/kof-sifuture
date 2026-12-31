import assert from 'node:assert/strict';
import path from 'node:path';

import type { Page } from 'playwright';

import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { advance, button, exactButton, openLoaded, pausedClock, recordPictures, skipToMenu, startMatch } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const FIXTURE = path.resolve(import.meta.dirname, '../../tests/rival.kf');
const LONG_NAME = '@' + 'maria.fernanda.souza'.repeat(3);
const RANKING = [{ name: 'Duda', score: 1650 }, { name: LONG_NAME, score: 700 }, { name: LONG_NAME, score: 600 }, { name: 'Ana', score: 400 }];
const NEWS_STEPS = 66;

type Answer = { status: number; body: string } | 'offline';
type Caption = { look: string; text: string; ship: string };

const SEEDS_RESPONSE = JSON.stringify([101, 102, 103, 104, 105].map((seed) => ({ seed, token: `s${seed}.${seed}.1000.v1.sig` })));

async function matchWith(browser: JourneyBrowser, url: string, answer: Answer): Promise<{ page: Page; pictures: string[]; requests: () => number }> {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const pictures: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/assets/rival-')) pictures.push(request.url()); });
  let requests = 0;
  await page.route('http://127.0.0.1:8787/ranking/seeds', async (route) => {
    await route.fulfill({ status: 200, body: SEEDS_RESPONSE, contentType: 'application/json' });
  });
  await page.route('http://127.0.0.1:8787/ranking', async (route) => {
    requests++;
    await (answer === 'offline' ? route.abort() : route.fulfill({ ...answer, contentType: 'application/json' }));
  });
  await pausedClock(page);
  await recordPictures(page);
  await openLoaded(page, url);
  await skipToMenu(page);
  await startMatch(page);
  return { page, pictures, requests: () => requests };
}

const captionOf = (page: Page): Promise<Caption> => page.locator('div:has(> #rival-name)').evaluate((row) => ({
  look: row.id,
  text: (row as HTMLElement).innerText.replace(/\s+/g, ' ').trim(),
  ship: row.querySelector('[id^="rival-ship-"]')!.id,
}));

async function shows(page: Page, look: string, text: string): Promise<void> {
  const { look: actualLook, text: actualText } = await captionOf(page);
  assert.deepEqual([actualLook, actualText], [look, text]);
}

const rivalPictures = async (page: Page): Promise<string[]> =>
  (await page.evaluate<Array<[string, number, number]>>('pictures.field')).map(([name]) => name).filter((name) => /^rival-\d|^small-digit/.test(name));

async function shipStandsBesideTheName(page: Page): Promise<void> {
  const shown = page.locator('[id^="rival-ship-"] img:visible');
  assert.equal(await shown.count(), 1);
  assert.ok(await shown.evaluate((ship) => (ship as HTMLImageElement).complete && (ship as HTMLImageElement).naturalWidth > 0 && (ship as HTMLImageElement).src.endsWith('rival-5.png')));
}

async function captionFitsBetweenScoreAndLives(page: Page): Promise<void> {
  const fit = await page.locator('div:has(> #rival-name)').evaluate((row) => {
    const box = row.getBoundingClientRect();
    const picture = document.querySelector('#game-field')!.parentElement!.getBoundingClientRect();
    const parts = [...row.children].map((part) => part.getBoundingClientRect()).filter((part) => part.width > 0);
    const name = row.querySelector('#rival-name')!;
    return {
      left: box.left - picture.left, right: box.right - picture.left, cut: name.scrollWidth > name.clientWidth,
      inside: parts.every((part) => part.left >= box.left - 1 && part.right <= box.right + 1),
    };
  });
  assert.ok(fit.inside && fit.cut && fit.left >= 84 && fit.right <= 252, JSON.stringify(fit));
}

async function climbsTheRanking(browser: JourneyBrowser, url: string): Promise<void> {
  const { page, pictures, requests } = await matchWith(browser, url, { status: 200, body: JSON.stringify(RANKING) });
  assert.equal(requests(), 1);
  await page.getByText('Alcance o 4°:', { exact: true }).waitFor();
  await advance(page, NEWS_STEPS);
  await shows(page, 'rival-quiet', '4° Ana');
  assert.ok((await rivalPictures(page)).includes('rival-5.png'));

  await button(page, 'Score 381');
  await advance(page);
  await shows(page, 'rival-near-4', '4° Ana');
  assert.deepEqual(await rivalPictures(page), ['rival-4.png', 'small-digit-2.png', 'small-digit-0.png']);

  await button(page, 'Score 401');
  await advance(page);
  await shows(page, 'rival-passed', 'Você é o 4°!');
  await advance(page, NEWS_STEPS + 20);
  await shows(page, 'rival-quiet', `2° ${LONG_NAME}`);
  await captionFitsBetweenScoreAndLives(page);

  await button(page, 'Score 381');
  await advance(page);
  await shows(page, 'rival-news-4', 'Ana passou você!');

  await button(page, 'Score 401');
  await button(page, 'Near the boss');
  await advance(page, NEWS_STEPS + 20);
  assert.deepEqual(await captionOf(page), { look: 'rival-quiet', text: `2° ${LONG_NAME} 300`, ship: 'rival-ship-5' });
  assert.deepEqual(await rivalPictures(page), []);
  await shipStandsBesideTheName(page);
  await captionFitsBetweenScoreAndLives(page);

  await button(page, 'Score 1655');
  await advance(page);
  await shows(page, 'rival-first', 'Você é o 1°!');
  await advance(page, NEWS_STEPS);
  assert.equal((await captionOf(page)).look, 'rival-none');
  assert.equal(await page.locator('#rival-none').isVisible(), false);
  assert.deepEqual(pictures, []);
  await page.close();
}

async function staysAloneWithout(browser: JourneyBrowser, url: string, answer: Answer): Promise<void> {
  const { page } = await matchWith(browser, url, answer);
  await advance(page, 5);
  assert.equal((await captionOf(page)).look, 'rival-none');
  assert.deepEqual(await rivalPictures(page), []);
  assert.ok(await exactButton(page, 'Pausar').isVisible());
  await page.close();
}

async function main(): Promise<void> {
  const { kof } = journeyArguments(import.meta.filename, { kof: true });
  await servedBuild({ kof, fixture: FIXTURE, ranking: true }, async (url) => {
    const browser = await launch();
    try {
      await climbsTheRanking(browser, url);
      await staysAloneWithout(browser, url, { status: 200, body: '[]' });
      await staysAloneWithout(browser, url, { status: 503, body: 'unavailable' });
      await staysAloneWithout(browser, url, 'offline');
    } finally {
      await browser.close();
    }
  });
  await servedBuild({ kof, fixture: FIXTURE }, async (url) => {
    const browser = await launch();
    try {
      const { page, requests } = await matchWith(browser, url, { status: 200, body: JSON.stringify(RANKING) });
      assert.equal(requests(), 0);
      assert.equal((await captionOf(page)).look, 'rival-none');
    } finally {
      await browser.close();
    }
  });
  console.log('PASS points rival: chase, colour, pass, loss, boss, first place, long names and no ranking');
}

enterOwnCpuGroup();
await main();
