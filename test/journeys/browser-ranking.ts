import assert from 'node:assert/strict';
import path from 'node:path';

import type { Page, Route } from 'playwright';

import { advance, exactButton, pausedClock } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const FIXTURE = path.join(ROOT, 'tests/stage.kf');
const FAILURE = 'Não foi possível carregar o ranking.';

async function opened(url: string, width = 800): Promise<Page> {
  const page = await browser!.newPage({ viewport: { width, height: 1000 } });
  await pausedClock(page);
  await page.goto(url);
  return page;
}

async function intercept(page: Page, reply: (route: Route) => Promise<void>): Promise<{ count: () => number }> {
  let requests = 0;
  await page.route('http://127.0.0.1:8787/ranking', async (route) => {
    requests++;
    await reply(route);
  });
  return { count: () => requests };
}

async function json(route: Route, status: number, body: string): Promise<void> {
  await route.fulfill({ status, body, contentType: 'application/json' });
}

async function waitFor(page: Page, selector: string, value: string): Promise<void> {
  await page.getByText(value, { exact: true }).waitFor({ state: 'visible' });
  assert.equal(await page.locator(selector).innerText().then((text) => text.includes(value)), true);
}

let browser: Awaited<ReturnType<typeof launch>> | undefined;

async function run(): Promise<void> {
  const launchBrowser = await launch();
  browser = launchBrowser;
  try {
    await servedBuild({ fixture: FIXTURE, ranking: true }, async (url) => {
      const counting = await opened(url);
      const pending = await intercept(counting, (route) => json(route, 200, '[]'));
      await exactButton(counting, 'Finish stage').click();
      assert.equal(await counting.locator('#ranking-list:visible').count(), 0);
      assert.equal(pending.count(), 0);
      await exactButton(counting, 'Concluir contagem').click();
      await waitFor(counting, '#ranking-list', 'Nenhuma pontuação ainda.');
      assert.equal(pending.count(), 1);
      await counting.close();

      const filled = await opened(url);
      const loaded = await intercept(filled, (route) => json(route, 200, '[{"name":"ANA","score":3300},{"name":"BIA","score":10}]'));
      await exactButton(filled, 'Zero result').click();
      await waitFor(filled, '#ranking-list', '1. ANA 3300');
      await waitFor(filled, '#ranking-list', '2. BIA 10');
      await advance(filled, 5);
      assert.equal(loaded.count(), 1);
      await filled.close();

      const delayed = await opened(url);
      let releaseDelayed: (() => Promise<void>) | undefined;
      await intercept(delayed, (route) => new Promise<void>((resolve) => {
        releaseDelayed = async () => {
          await json(route, 200, '[]');
          resolve();
        };
      }));
      await exactButton(delayed, 'Zero result').click();
      await waitFor(delayed, '#ranking-list', 'Carregando...');
      assert.ok(releaseDelayed);
      await releaseDelayed();
      await waitFor(delayed, '#ranking-list', 'Nenhuma pontuação ainda.');
      await delayed.close();

      const late = await opened(url);
      let releaseFirst: (() => Promise<void>) | undefined;
      let lateRequest = 0;
      await late.route('http://127.0.0.1:8787/ranking', async (route) => {
        lateRequest++;
        if (lateRequest === 1) {
          await new Promise<void>((resolve) => {
            releaseFirst = async () => {
              await json(route, 200, '[{"name":"OLD","score":1}]');
              resolve();
            };
          });
        } else {
          await json(route, 200, '[]');
        }
      });
      await exactButton(late, 'Zero result').click();
      await waitFor(late, '#ranking-list', 'Carregando...');
      await late.locator('#game-action').focus();
      await late.keyboard.press('Enter');
      await exactButton(late, 'Novo Jogo').waitFor({ state: 'visible' });
      assert.equal(await late.locator('#ranking-list:visible').count(), 0);
      assert.equal(lateRequest, 1);
      await exactButton(late, 'Zero result').click();
      await waitFor(late, '#ranking-list', 'Nenhuma pontuação ainda.');
      await releaseFirst!();
      await late.waitForTimeout(20);
      assert.equal(await late.locator('#ranking-list').innerText(), 'Ranking\nNenhuma pontuação ainda.');
      await late.close();

      for (const reply of [
        async (route: Route) => json(route, 500, '{"error":"failed"}'),
        async (route: Route) => json(route, 404, '{"error":"not found"}'),
        async (route: Route) => route.abort(),
      ]) {
        const failure = await opened(url);
        await intercept(failure, reply);
        await exactButton(failure, 'Zero result').click();
        await waitFor(failure, '#ranking-list', FAILURE);
        await failure.locator('#game-action').focus();
        await failure.keyboard.press('Enter');
        await exactButton(failure, 'Novo Jogo').waitFor({ state: 'visible' });
        await failure.close();
      }

      const plain = await opened(url);
      const unsafe = await intercept(plain, (route) => json(route, 200, '[{"name":"<b>X</b","score":5}]'));
      await exactButton(plain, 'Zero result').click();
      await waitFor(plain, '#ranking-list', '1. <b>X</b 5');
      assert.equal(await plain.locator('#ranking-list b').count(), 0);
      assert.equal(unsafe.count(), 1);
      await plain.close();

      for (const width of [320, 1200]) {
        const layout = await opened(url, width);
        const entries = Array.from({ length: 10 }, (_, index) => ({ name: 'WWWWWWWW', score: 999999 - index }));
        await intercept(layout, (route) => json(route, 200, JSON.stringify(entries)));
        await exactButton(layout, 'Zero result').click();
        await waitFor(layout, '#ranking-list', '10. WWWWWWWW 999990');
        const boxes = await layout.evaluate(() => {
          const rect = (selector: string) => {
            const item = document.querySelector(selector)!.getBoundingClientRect();
            return { left: item.left, right: item.right, top: item.top, bottom: item.bottom };
          };
          return {
            scroll: document.documentElement.scrollWidth,
            width: innerWidth,
            ranking: rect('#ranking-list'),
            action: rect('#game-action'),
            canvas: rect('canvas'),
            pad: rect('#game-pad'),
            special: rect('#game-special'),
          };
        });
        assert.ok(boxes.scroll <= boxes.width, JSON.stringify(boxes));
        for (const other of [boxes.action, boxes.canvas, boxes.pad, boxes.special]) {
          assert.ok(boxes.ranking.bottom <= other.top || other.bottom <= boxes.ranking.top || boxes.ranking.right <= other.left || other.right <= boxes.ranking.left, JSON.stringify(boxes));
        }
        await layout.close();
      }
    });

    await servedBuild({ fixture: FIXTURE }, async (url) => {
      const off = await opened(url);
      const requests = await intercept(off, (route) => json(route, 200, '[]'));
      await exactButton(off, 'Zero result').click();
      assert.equal(await off.getByText('Ranking', { exact: true }).count(), 0);
      assert.equal(requests.count(), 0);
      await off.close();
    });
  } finally {
    await launchBrowser.close();
  }
}

journeyArguments(import.meta.filename, { kof: true });
await run();
