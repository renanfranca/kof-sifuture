import assert from 'node:assert/strict';
import path from 'node:path';

import type { Page, Route } from 'playwright';

import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { recordMenu, shipTouches } from './browser.ts';
import { advance, exactButton, openLoaded, pausedClock, skipToMenu, startMatch } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const FIXTURE = path.join(ROOT, 'tests/stage.kf');
const LONG_NAMES = ['🚀'.repeat(20), 'W'.repeat(17), 'M'.repeat(80)];
const GUIDANCE = 'Comece com @ para virar link do seu perfil no Énóis.';
const FAILURE = 'Não foi possível carregar o ranking.';

const SEEDS_URL = 'http://127.0.0.1:8787/ranking/seeds';
const seedBatch = (start: number) => JSON.stringify(Array.from({ length: 5 }, (_, index) => {
  const seed = start + index;
  return { seed, token: `s${seed}.${seed}.1000.v1.sig` };
}));

async function mockSeeds(page: Page, reply: (route: Route) => Promise<void>): Promise<{ count: () => number }> {
  let requests = 0;
  await page.route(SEEDS_URL, async (route) => {
    requests++;
    await reply(route);
  });
  return { count: () => requests };
}

function assertSubmissionShape(raw: string, name: string, score: number, token = ''): void {
  const parsed = JSON.parse(raw) as { name: string; score: number; token: string; replay: { steps: number; events: number[] } };
  assert.equal(parsed.name, name);
  assert.equal(parsed.score, score);
  assert.equal(parsed.token, token);
  assert.equal(typeof parsed.replay?.steps, 'number');
  assert.ok(Array.isArray(parsed.replay?.events));
}

async function opened(url: string, width = 800, hasTouch = false, setup?: (page: Page) => Promise<void>): Promise<Page> {
  const page = await browser!.newPage({ viewport: { width, height: 1000 }, hasTouch });
  await pausedClock(page);
  if (setup) await setup(page);
  await openLoaded(page, url);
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

async function waitForEntry(page: Page, entry: string, score: string): Promise<void> {
  const [place, name] = [entry.slice(0, entry.indexOf('. ')), entry.slice(entry.indexOf('. ') + 2)];
  await page.locator('#ranking-list').getByText(name, { exact: true }).first().waitFor({ state: 'visible' });
  const text = await page.locator('#ranking-list').innerText();
  assert.ok(text.includes(`${place}\n${name}\n${score}`), text);
}

async function cutTexts(page: Page): Promise<string[]> {
  return page.locator('#ranking-list').evaluate((list) => {
    const right = list.getBoundingClientRect().right;
    return [...list.querySelectorAll<HTMLElement>('*')]
      .filter((item) => item.childElementCount === 0 && item.offsetWidth > 0)
      .filter((item) => item.scrollWidth > item.clientWidth || item.getBoundingClientRect().right > right)
      .map((item) => item.innerText);
  });
}

async function profileLinksOpenTheProfile(url: string): Promise<void> {
  const page = await opened(url, 360);
  const longProfile = `@${'a'.repeat(80)}`;
  const longName = 'W'.repeat(80);
  await intercept(page, (route) => json(route, 200, JSON.stringify([
    { name: '@renan-franca', score: 40 },
    { name: longProfile, score: 3 },
    { name: longName, score: 2 },
    { name: 'ANA', score: 1 },
  ])));
  await page.context().route('https://enois.ia.br/**', (route) => route.fulfill({ body: 'profile' }));
  await skipToMenu(page);
  await page.locator('#game-ranking').click();
  await waitForEntry(page, '4. ANA', '1');

  const links = page.locator('#ranking-list a:visible');
  assert.deepEqual(await links.allInnerTexts(), ['@renan-franca', longProfile]);
  assert.deepEqual(await cutTexts(page), [longProfile, longName]);
  const middles = await page.locator('#ranking-list').getByText(/^(@renan-franca|40)$/).evaluateAll((texts) => texts.map((text) => {
    const range = document.createRange();
    range.selectNodeContents(text);
    const line = range.getBoundingClientRect();
    return (line.top + line.bottom) / 2;
  }));
  assert.equal(middles.length, 2);
  assert.ok(Math.abs(middles[0]! - middles[1]!) <= 2, JSON.stringify(middles));
  for (const cut of [longProfile, longName]) {
    assert.equal(await page.getByText(cut, { exact: true }).evaluate((text) => getComputedStyle(text).textOverflow), 'ellipsis');
  }
  assert.equal(await links.nth(1).getAttribute('href'), `https://enois.ia.br/perfil/${'a'.repeat(80)}`);

  const byPointer = page.waitForEvent('popup');
  await links.first().click();
  assert.equal((await byPointer).url(), 'https://enois.ia.br/perfil/renan-franca');

  const byKeyboard = page.waitForEvent('popup');
  await links.first().focus();
  await page.keyboard.press('Enter');
  assert.equal((await byKeyboard).url(), 'https://enois.ia.br/perfil/renan-franca');
  await advance(page, 2);
  assert.equal(await page.locator('#ranking-list').isVisible(), true);
  await page.close();
}

async function typedProfileIsSentAsALink(url: string): Promise<void> {
  const page = await opened(url, 360);
  let posted = '';
  await page.route('http://127.0.0.1:8787/ranking', async (route) => {
    if (route.request().method() === 'POST') posted = route.request().postData() ?? '';
    await json(route, 200, posted === '' ? '[]' : `[${posted}]`);
  });
  await finishResult(page);
  const field = page.locator('#ranking-name');
  const sendTop = () => page.locator('#ranking-send').evaluate((button) => button.getBoundingClientRect().top - button.parentElement!.getBoundingClientRect().top);
  await waitFor(page, '#ranking-message', GUIDANCE);
  assert.equal(await field.getAttribute('placeholder'), 'Seu nome ou @ do Énóis');
  const restingTop = await sendTop();

  await field.pressSequentially('Renan');
  await waitFor(page, '#ranking-message', 'Vai aparecer sem link. Para virar link, comece com @.');
  assert.equal(await sendTop(), restingTop);
  await field.fill('@re nan');
  await waitFor(page, '#ranking-message', 'O @ do Énóis tem só letras sem acento, números e, no meio, ponto, hífen ou _.');
  assert.equal(await sendTop(), restingTop);
  await exactButton(page, 'Enviar pontuação').click();
  assert.equal(posted, '');
  assert.equal(await field.inputValue(), '@re nan');

  await field.fill(`@${'a'.repeat(80)}`);
  await waitFor(page, '#ranking-message', `Vai aparecer como link para o perfil @${'a'.repeat(80)}.`);
  assert.equal(await page.locator('#ranking-message').evaluate((message) => message.scrollWidth <= message.clientWidth), true);

  await field.fill('');
  await field.pressSequentially('@Renan1');
  await waitFor(page, '#ranking-message', 'Vai aparecer como link para o perfil @renan1.');
  assert.equal(await field.inputValue(), '@Renan1');
  assert.equal(await field.evaluate((input) => document.activeElement === input), true);
  await exactButton(page, 'Enviar pontuação').click();
  await waitForEntry(page, '1. @renan1', '3800');
  assertSubmissionShape(posted, '@renan1', 3800);
  assert.deepEqual(await page.locator('#ranking-list a:visible').allInnerTexts(), ['@renan1']);
  await page.close();
}

async function sealOpensKofAndKeepsTheName(url: string): Promise<void> {
  const page = await opened(url, 360);
  await intercept(page, (route) => json(route, 200, '[{"name":"ANA","score":5230},{"name":"BIA","score":960}]'));
  await page.context().route('https://github.com/**', (route) => route.fulfill({ body: 'kof' }));
  await finishResult(page);
  await waitForEntry(page, '2. Você ficaria aqui', '3800');
  await waitForEntry(page, '3. BIA', '960');
  await page.locator('#ranking-name').fill('Renan');

  const popup = page.waitForEvent('popup');
  await page.locator('#result-seal').click();

  assert.equal((await popup).url(), 'https://github.com/KofLang/Kof4j');
  assert.equal(await page.locator('#ranking-name').inputValue(), 'Renan');
  assert.equal(await exactButton(page, 'Voltar ao menu').isVisible(), true);
  await page.close();
}

async function finishResult(page: Page, score = 3800): Promise<void> {
  await exactButton(page, `Result ${score}`).click();
  await exactButton(page, 'Concluir contagem').click();
}

let browser: Awaited<ReturnType<typeof launch>> | undefined;

async function seedPoolPreloadAndRefill(url: string): Promise<void> {
  let seedCalls = 0;
  const page = await opened(url, 360, false, async (target) => {
    await mockSeeds(target, (route) => {
      seedCalls++;
      return json(route, 200, seedBatch(seedCalls * 10 + 1));
    });
    await intercept(target, (route) => json(route, 200, '[{"name":"ANA","score":500}]'));
  });
  await skipToMenu(page);
  assert.equal(seedCalls, 1);
  await startMatch(page);
  assert.equal(seedCalls, 1);
  await exactButton(page, 'Pausar').click();
  await exactButton(page, 'Continuar').click();
  assert.equal(seedCalls, 1);
  for (let restart = 0; restart < 2; restart++) {
    await exactButton(page, 'Pausar').click();
    await exactButton(page, 'Reiniciar').click();
  }
  await advance(page, 2);
  assert.equal(seedCalls, 2);
  await page.close();
}

async function connectionFailureRetryAndEscape(url: string): Promise<void> {
  let seedCalls = 0;
  const page = await opened(url, 360, false, async (target) => {
    await target.route(SEEDS_URL, async (route) => {
      seedCalls++;
      if (seedCalls === 1) await route.abort();
      else if (seedCalls === 2) await json(route, 429, '{"error":"too_many_requests"}');
      else await route.abort();
    });
    await intercept(target, (route) => json(route, 200, '[{"name":"ANA","score":500}]'));
  });
  await skipToMenu(page);
  await advance(page, 2);
  assert.equal(seedCalls, 1);
  await exactButton(page, 'Novo Jogo').click();
  assert.equal(await page.locator('#connection-heading:visible').count(), 0);
  await exactButton(page, 'Pesado').click();
  await page.locator('#connection-heading').waitFor({ state: 'visible' });
  assert.equal(seedCalls, 2);
  assert.equal(await page.locator('#connection-heading').innerText(), 'Sem conexão');
  assert.ok((await page.locator('[id^="connection-notice"]').innerText()).includes('Não foi possível conectar ao servidor do ranking.'));
  assert.deepEqual(await page.locator('#connection-retry, #connection-unranked, #connection-back').allInnerTexts(), ['Tentar de novo', 'Jogar sem ranking', 'Voltar']);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'connection-retry');
  await page.keyboard.press('Space');
  await page.locator('#connection-notice-0').waitFor({ state: 'visible' });
  assert.ok((await page.locator('#connection-notice-0').innerText()).includes('Ainda não foi possível conectar ao servidor do ranking.'));
  await page.locator('#connection-back').focus();
  await page.keyboard.press('Space');
  await exactButton(page, 'Pesado').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'hangar-heavy');
  await page.close();
}

async function hangartTimeoutLateArrivalAndUnranked(url: string): Promise<void> {
  let releaseLate: (() => Promise<void>) | undefined;
  let calls = 0;
  const page = await opened(url, 360, false, async (target) => {
    await target.route(SEEDS_URL, async (route) => {
      calls++;
      if (calls === 1) await route.abort();
      else if (calls === 2) {
        await new Promise<void>((resolve) => {
          releaseLate = async () => {
            await json(route, 200, seedBatch(90));
            resolve();
          };
        });
      } else await json(route, 200, seedBatch(100));
    });
    await intercept(target, (route) => json(route, 200, '[{"name":"ANA","score":500}]'));
  });
  await skipToMenu(page);
  await advance(page, 2);
  await exactButton(page, 'Novo Jogo').click();
  await exactButton(page, 'Pesado').click();
  await page.getByRole('button', { name: /Conectando ao ranking/ }).waitFor({ state: 'visible' });
  await page.clock.runFor(5100);
  await page.locator('#connection-heading').waitFor({ state: 'visible' });
  await releaseLate!();
  await advance(page, 2);
  assert.equal(await page.locator('#connection-heading:visible').count(), 1);
  await exactButton(page, 'Tentar de novo').click();
  await advance(page, 26);
  assert.ok(await exactButton(page, 'Pausar').isVisible());
  await page.close();

  let rankingCallsCount = 0;
  const unranked = await opened(url, 360, false, async (target) => {
    await mockSeeds(target, (route) => route.abort());
    await intercept(target, (route) => {
      rankingCallsCount++;
      return json(route, 200, '[{"name":"ANA","score":500}]');
    });
  });
  await skipToMenu(unranked);
  await exactButton(unranked, 'Novo Jogo').click();
  await exactButton(unranked, 'Pesado').click();
  await unranked.locator('#connection-heading').waitFor({ state: 'visible' });
  await exactButton(unranked, 'Jogar sem ranking').click();
  await advance(unranked, 26);
  assert.equal(await unranked.locator('#rival-name:visible').count(), 0);
  assert.ok(rankingCallsCount >= 1);
  await exactButton(unranked, 'Pausar').click();
  await exactButton(unranked, 'Reiniciar').click();
  await unranked.locator('#connection-heading').waitFor({ state: 'visible' });
  await unranked.locator('body').evaluate((body) => body.focus());
  await unranked.keyboard.press('Escape');
  await exactButton(unranked, 'Continuar').waitFor({ state: 'visible' });
  await unranked.close();
}

async function centeredInTheList(page: Page, message: string): Promise<void> {
  const { text, list } = await page.getByText(message, { exact: true }).evaluate((label) => {
    const range = document.createRange();
    range.selectNodeContents(label);
    const middle = (box: DOMRect) => box.left + box.width / 2;
    return { text: middle(range.getBoundingClientRect()), list: middle(document.getElementById('ranking-list')!.getBoundingClientRect()) };
  });
  assert.ok(Math.abs(text - list) < 1, JSON.stringify([message, text, list]));
}

async function selectorShipFollowsTheConnectionOptions(url: string): Promise<void> {
  let serverAnswers = true;
  const page = await opened(url, 360, false, async (target) => {
    await recordMenu(target);
    await intercept(target, (route) => json(route, 200, '[]'));
    await mockSeeds(target, async (route) => { if (serverAnswers) await route.abort(); });
  });
  await skipToMenu(page);
  await exactButton(page, 'Novo Jogo').click();
  await exactButton(page, 'Pesado').click();
  await page.locator('#connection-heading').waitFor({ state: 'visible' });
  for (const option of ['Jogar sem ranking', 'Voltar', 'Tentar de novo']) {
    await exactButton(page, option).focus();
    await shipTouches(page, option);
  }
  serverAnswers = false;
  await exactButton(page, 'Tentar de novo').click();
  await exactButton(page, 'Conectando...').waitFor({ state: 'visible' });
  await shipTouches(page, 'Conectando...');
  await page.close();
}

async function versionStaysWithTheLogo(url: string): Promise<void> {
  const page = await opened(url, 360);
  await intercept(page, (route) => json(route, 200, '[]'));
  const version = page.locator('#game-version');
  const animations = () => version.evaluate((label) => label.getAnimations().length);
  await skipToMenu(page);
  await exactButton(page, 'Novo Jogo').waitFor();
  const onTheMenu = await version.boundingBox();
  assert.equal(await animations(), 1);
  await page.locator('#game-ranking').click();
  await waitFor(page, '#ranking-list', 'Nenhuma pontuação ainda.');
  assert.equal(await version.isVisible(), true);
  assert.equal(await animations(), 0);
  assert.equal((await version.boundingBox())!.x, onTheMenu!.x);
  await exactButton(page, 'Voltar').click();
  await page.locator('#game-ranking').waitFor({ state: 'visible' });
  assert.equal(await animations(), 1);
  await page.close();
}

async function permanentErrorsHideForm(url: string): Promise<void> {
  for (const [code, expected] of [
    ['outdated_version', 'O jogo foi atualizado. Recarregue a página para enviar sua pontuação.'],
    ['expired_session', 'Esta partida expirou para o ranking. Comece uma nova partida.'],
    ['used_session', 'Esta partida expirou para o ranking. Comece uma nova partida.'],
  ] as const) {
    const page = await opened(url, 360);
    await page.route('http://127.0.0.1:8787/ranking', async (route) => {
      if (route.request().method() === 'POST') await json(route, 400, JSON.stringify({ error: code }));
      else await json(route, 200, '[]');
    });
    await finishResult(page);
    await page.locator('#ranking-name').fill('ANA');
    await exactButton(page, 'Enviar pontuação').click();
    await waitFor(page, '#ranking-message', expected);
    assert.equal(await page.locator('#ranking-name:visible, #ranking-send:visible').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'game-action');
    await page.close();
  }
}

async function run(): Promise<void> {
  const launchBrowser = await launch();
  browser = launchBrowser;
  try {
    await servedBuild({ ranking: true }, async (url) => {
      await profileLinksOpenTheProfile(url);
      await seedPoolPreloadAndRefill(url);
      await connectionFailureRetryAndEscape(url);
      await hangartTimeoutLateArrivalAndUnranked(url);
      await selectorShipFollowsTheConnectionOptions(url);
      await versionStaysWithTheLogo(url);

      const menu = await opened(url);
      const menuLoads = await intercept(menu, (route) => json(route, 200, '[{"name":"ANA","score":3800}]'));
      await skipToMenu(menu);
      await menu.locator('#game-ranking').waitFor({ state: 'visible' });
      await menu.keyboard.press('ArrowDown');
      await menu.keyboard.press('ArrowDown');
      await menu.keyboard.press('Enter');
      await waitForEntry(menu, '1. ANA', '3800');
      assert.equal(menuLoads.count(), 1);
      assert.equal(await menu.locator('#ranking-name:visible, #ranking-send:visible, #ranking-message:visible').count(), 0);
      assert.equal(await menu.locator('#drag-hint:visible, #game-special:visible').count(), 0);
      assert.equal(await menu.locator('#game-new:visible, #game-controls:visible, #game-ranking:visible').count(), 0);
      assert.equal(await exactButton(menu, 'Voltar').isVisible(), true);
      await advance(menu, 5);
      assert.equal(menuLoads.count(), 1);
      await exactButton(menu, 'Voltar').press('Enter');
      await menu.locator('#game-ranking').waitFor({ state: 'visible' });
      await advance(menu);
      assert.equal(await menu.evaluate(() => document.activeElement?.id), 'game-ranking');
      assert.equal(await exactButton(menu, 'Pular créditos').count(), 0);
      await menu.locator('#game-ranking').click();
      await waitForEntry(menu, '1. ANA', '3800');
      assert.equal(menuLoads.count(), 2);
      await menu.close();

      const held = await opened(url);
      await intercept(held, (route) => json(route, 200, '[]'));
      await skipToMenu(held);
      await held.keyboard.press('ArrowDown');
      await held.keyboard.press('ArrowDown');
      await held.keyboard.down('Enter');
      await waitFor(held, '#ranking-list', 'Nenhuma pontuação ainda.');
      await held.waitForTimeout(40);
      assert.equal(await exactButton(held, 'Voltar').isVisible(), true);
      await held.keyboard.up('Enter');
      await held.keyboard.press('Enter');
      await held.locator('#game-ranking').waitFor({ state: 'visible' });
      await held.close();

      const tapped = await opened(url, 800, true);
      await intercept(tapped, (route) => json(route, 200, '[]'));
      await skipToMenu(tapped);
      await tapped.locator('#game-ranking').tap();
      await waitFor(tapped, '#ranking-list', 'Nenhuma pontuação ainda.');
      await centeredInTheList(tapped, 'Nenhuma pontuação ainda.');
      await tapped.close();

      const failedRanking = await opened(url);
      await intercept(failedRanking, (route) => json(route, 500, '{"error":"failed"}'));
      await skipToMenu(failedRanking);
      await failedRanking.locator('#game-ranking').click();
      await waitFor(failedRanking, '#ranking-list', FAILURE);
      await centeredInTheList(failedRanking, FAILURE);
      assert.deepEqual(await cutTexts(failedRanking), []);
      await exactButton(failedRanking, 'Voltar').click();
      await failedRanking.locator('#game-ranking').waitFor({ state: 'visible' });
      await failedRanking.close();

      const delayedRanking = await opened(url);
      let releaseRanking: (() => Promise<void>) | undefined;
      let rankingLoads = 0;
      await delayedRanking.route('http://127.0.0.1:8787/ranking', async (route) => {
        rankingLoads++;
        if (rankingLoads === 1) {
          await new Promise<void>((resolve) => {
            releaseRanking = async () => {
              await json(route, 200, '[{"name":"OLD","score":1}]');
              resolve();
            };
          });
        } else {
          await json(route, 200, '[{"name":"NEW","score":3}]');
        }
      });
      await skipToMenu(delayedRanking);
      await delayedRanking.locator('#game-ranking').click();
      await waitFor(delayedRanking, '#ranking-list', 'Carregando...');
      await centeredInTheList(delayedRanking, 'Carregando...');
      await exactButton(delayedRanking, 'Voltar').click();
      await delayedRanking.locator('#game-ranking').click();
      await waitForEntry(delayedRanking, '1. NEW', '3');
      await releaseRanking!();
      await delayedRanking.waitForTimeout(20);
      assert.equal(rankingLoads, 2);
      assert.equal(await delayedRanking.locator('#ranking-list').innerText(), 'Ranking\n1\nNEW\n3');
      await delayedRanking.close();

      for (const width of [360, 1200]) {
        const layout = await opened(url, width);
        await intercept(layout, (route) => json(route, 200, JSON.stringify(Array.from({ length: 10 }, (_, index) => ({ name: LONG_NAMES[index % LONG_NAMES.length], score: 999999 - index })))));
        await skipToMenu(layout);
        await layout.locator('#game-ranking').click();
        await waitForEntry(layout, `10. ${LONG_NAMES[0]}`, '999990');
        assert.deepEqual((await cutTexts(layout)).filter((text) => !text.includes('🚀') && !text.includes(LONG_NAMES[2]!)), []);
        const boxes = await layout.evaluate(() => {
          const rect = (selector: string) => {
            const item = document.querySelector(selector)!.getBoundingClientRect();
            return { left: item.left, right: item.right, top: item.top, bottom: item.bottom };
          };
          return { ranking: rect('#ranking-list'), action: rect('#game-action'), canvas: rect('#game-field'), scroll: document.documentElement.scrollWidth, width: innerWidth };
        });
        assert.ok(boxes.ranking.left >= 0 && boxes.ranking.right <= boxes.width && boxes.scroll <= boxes.width, JSON.stringify(boxes));
        for (const item of [boxes.action, boxes.canvas]) {
          assert.ok(boxes.ranking.bottom <= item.top || item.bottom <= boxes.ranking.top || boxes.ranking.right <= item.left || item.right <= boxes.ranking.left, JSON.stringify(boxes));
        }
        await layout.close();
      }
    });

    await servedBuild({ fixture: FIXTURE, ranking: true }, async (url) => {
      await typedProfileIsSentAsALink(url);
      await sealOpensKofAndKeepsTheName(url);
      await permanentErrorsHideForm(url);

      const counting = await opened(url);
      const pending = await intercept(counting, (route) => json(route, 200, '[]'));
      await exactButton(counting, 'Finish stage').click();
      assert.equal(await counting.locator('#ranking-list:visible').count(), 0);
      assert.equal(pending.count(), 0);
      await exactButton(counting, 'Concluir contagem').click();
      await waitForEntry(counting, '1. Você ficaria aqui', '17');
      assert.equal(pending.count(), 1);
      await counting.close();

      const filled = await opened(url);
      const loaded = await intercept(filled, (route) => json(route, 200, '[{"name":"ANA","score":3800},{"name":"BIA","score":10}]'));
      await exactButton(filled, 'Zero result').click();
      await waitForEntry(filled, '1. ANA', '3800');
      await waitForEntry(filled, '2. BIA', '10');
      assert.equal(await filled.locator('#ranking-name:visible, #ranking-send:visible, #ranking-message:visible').count(), 0);
      await advance(filled, 5);
      assert.equal(loaded.count(), 1);
      await filled.close();

      const sent = await opened(url);
      let posted = "";
      let requests = 0;
      await sent.route('http://127.0.0.1:8787/ranking', async (route) => {
        requests++;
        if (route.request().method() === 'POST') {
          posted = route.request().postData() ?? '';
          await json(route, 200, '[{"name":"ANA","score":3800}]');
        } else {
          await json(route, 200, '[]');
        }
      });
      await exactButton(sent, 'Result 3800').click();
      await exactButton(sent, 'Concluir contagem').click();
      await sent.locator('#ranking-name').waitFor({ state: 'visible' });
      await sent.locator('#ranking-name').fill('ANA');
      await exactButton(sent, 'Enviar pontuação').click();
      await waitForEntry(sent, '1. ANA', '3800');
      await waitFor(sent, '#ranking-message', 'Pontuação enviada.');
      assertSubmissionShape(posted, 'ANA', 3800);
      assert.equal(requests, 2);
      assert.equal(await sent.locator('#ranking-name:visible, #ranking-send:visible').count(), 0);
      assert.equal(await sent.evaluate(() => document.activeElement?.id), 'game-action');
      await sent.keyboard.press('Enter');
      await exactButton(sent, 'Novo Jogo').waitFor({ state: 'visible' });
      await sent.close();

      const leftAfterSend = await opened(url);
      await intercept(leftAfterSend, (route) => json(route, 200, '[{"name":"ANA","score":3800}]'));
      await finishResult(leftAfterSend);
      await leftAfterSend.locator('#ranking-name').fill('ANA');
      await exactButton(leftAfterSend, 'Enviar pontuação').click();
      await waitFor(leftAfterSend, '#ranking-message', 'Pontuação enviada.');
      await exactButton(leftAfterSend, 'Voltar ao menu').click();
      await exactButton(leftAfterSend, 'Novo Jogo').waitFor({ state: 'visible' });
      assert.equal(await leftAfterSend.locator('#ranking-message:visible').count(), 0);
      await leftAfterSend.close();

      const leftWhileSending = await opened(url);
      await mockSeeds(leftWhileSending, (route) => json(route, 200, seedBatch(10)));
      await leftWhileSending.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'GET') await json(route, 200, '[]');
      });
      await finishResult(leftWhileSending);
      await leftWhileSending.locator('#ranking-name').fill('ANA');
      await exactButton(leftWhileSending, 'Enviar pontuação').click();
      await waitFor(leftWhileSending, '#ranking-message', 'Enviando...');
      await exactButton(leftWhileSending, 'Voltar ao menu').click();
      await exactButton(leftWhileSending, 'Novo Jogo').waitFor({ state: 'visible' });
      assert.equal(await leftWhileSending.locator('#ranking-message:visible').count(), 0);
      await startMatch(leftWhileSending);
      await advance(leftWhileSending, 2);
      assert.equal(await exactButton(leftWhileSending, 'Novo Jogo').count(), 0);
      assert.equal(await leftWhileSending.locator('#ranking-message:visible').count(), 0);
      await leftWhileSending.close();

      const names = await opened(url);
      let nameRequests = 0;
      await names.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'POST') {
          nameRequests++;
          await json(route, 200, '[{"name":"' + (route.request().postDataJSON() as { name: string }).name + '","score":3800}]');
        } else {
          await json(route, 200, '[]');
        }
      });
      await finishResult(names);
      const nameField = names.locator('#ranking-name');
      await nameField.fill('');
      await exactButton(names, 'Enviar pontuação').click();
      await waitFor(names, '#ranking-message', 'Informe seu nome ou @ do Énóis.');
      await nameField.fill('   ');
      await exactButton(names, 'Enviar pontuação').click();
      assert.equal(nameRequests, 0);
      await nameField.fill('A'.repeat(81));
      await exactButton(names, 'Enviar pontuação').click();
      await waitFor(names, '#ranking-message', 'O nome pode ter até 80 caracteres.');
      assert.equal(nameRequests, 0);
      await nameField.fill('A'.repeat(80));
      await advance(names, 4);
      assert.equal(await nameField.inputValue(), 'A'.repeat(80));
      await exactButton(names, 'Enviar pontuação').click();
      await waitForEntry(names, `1. ${'A'.repeat(80)}`, '3800');
      assert.equal(nameRequests, 1);
      await names.close();

      for (const name of ['José', '<b>X</b']) {
        const unicode = await opened(url);
        let sentName = '';
        await unicode.route('http://127.0.0.1:8787/ranking', async (route) => {
          if (route.request().method() === 'POST') {
            sentName = (route.request().postDataJSON() as { name: string }).name;
            await json(route, 200, JSON.stringify([{ name: sentName, score: 3800 }]));
          } else {
            await json(route, 200, '[]');
          }
        });
        await finishResult(unicode);
        await unicode.locator('#ranking-name').fill(name);
        await exactButton(unicode, 'Enviar pontuação').click();
        await waitFor(unicode, '#ranking-message', 'Pontuação enviada.');
        assert.equal(sentName, name);
        if (name.startsWith('<')) assert.equal(await unicode.locator('#ranking-list b').count(), 0);
        await unicode.close();
      }

      for (const failure of [
        async (route: Route) => json(route, 500, '{"error":"failed"}'),
        async (route: Route) => json(route, 400, '{"error":"invalid_entry"}'),
        async (route: Route) => json(route, 429, '{"error":"too_many_entries"}'),
        async (route: Route) => route.abort(),
      ]) {
        const retry = await opened(url);
        let posts = 0;
        await retry.route('http://127.0.0.1:8787/ranking', async (route) => {
          if (route.request().method() === 'POST') {
            posts++;
            if (posts === 1) await failure(route);
            else await json(route, 200, '[{"name":"ANA","score":3800}]');
          } else {
            await json(route, 200, '[]');
          }
        });
        await finishResult(retry);
        const input = retry.locator('#ranking-name');
        await input.fill('ANA');
        await exactButton(retry, 'Enviar pontuação').click();
        await waitFor(retry, '#ranking-message', 'Não foi possível enviar. Tente de novo.');
        assert.equal(await input.inputValue(), 'ANA');
        await retry.waitForTimeout(20);
        assert.equal(posts, 1);
        await exactButton(retry, 'Enviar pontuação').click();
        await waitFor(retry, '#ranking-message', 'Pontuação enviada.');
        assert.equal(posts, 2);
        await retry.close();
      }

      const failedLoad = await opened(url);
      let sendAfterLoadFailure = 0;
      await failedLoad.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'POST') {
          sendAfterLoadFailure++;
          await json(route, 200, '[{"name":"ANA","score":3800}]');
        } else {
          await json(route, 500, '{"error":"failed"}');
        }
      });
      await finishResult(failedLoad);
      await waitFor(failedLoad, '#ranking-list', FAILURE);
      assert.equal(await failedLoad.locator('#ranking-name:visible').count(), 1);
      await failedLoad.locator('#ranking-name').fill('ANA');
      await exactButton(failedLoad, 'Enviar pontuação').click();
      await waitFor(failedLoad, '#ranking-message', 'Pontuação enviada.');
      assert.equal(sendAfterLoadFailure, 1);
      await failedLoad.close();

      const repeat = await opened(url);
      let repeatPosts = 0;
      await repeat.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'POST') {
          repeatPosts++;
          await json(route, 200, '[{"name":"ANA","score":3800}]');
        } else {
          await json(route, 200, '[]');
        }
      });
      await finishResult(repeat);
      await repeat.locator('#ranking-name').fill('ANA');
      await repeat.locator('#ranking-send').evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
      await waitFor(repeat, '#ranking-message', 'Pontuação enviada.');
      assert.equal(repeatPosts, 1);
      await repeat.close();

      const held = await opened(url);
      let heldPosts = 0;
      await held.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'POST') {
          heldPosts++;
          if (heldPosts === 1) await json(route, 500, '{"error":"failed"}');
          else await json(route, 200, '[{"name":"ANA","score":3800}]');
        } else {
          await json(route, 200, '[]');
        }
      });
      await finishResult(held);
      await held.locator('#ranking-name').fill('ANA');
      await held.locator('#ranking-send').focus();
      await held.keyboard.down('Enter');
      await waitFor(held, '#ranking-message', 'Não foi possível enviar. Tente de novo.');
      await held.waitForTimeout(50);
      assert.equal(heldPosts, 1);
      await held.keyboard.up('Enter');
      await held.keyboard.down('Enter');
      await waitFor(held, '#ranking-message', 'Pontuação enviada.');
      assert.equal(heldPosts, 2);
      await held.keyboard.up('Enter');
      await held.close();

      const releasedAway = await opened(url);
      let releasedAwayPosts = 0;
      await releasedAway.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'POST') {
          releasedAwayPosts++;
          await json(route, 200, JSON.stringify([{ name: (route.request().postDataJSON() as { name: string }).name, score: 3800 }]));
        } else {
          await json(route, 200, '[]');
        }
      });
      await finishResult(releasedAway);
      await releasedAway.locator('#ranking-name').fill('ANA');
      await releasedAway.locator('#ranking-send').focus();
      await releasedAway.keyboard.down('Enter');
      await waitFor(releasedAway, '#ranking-message', 'Pontuação enviada.');
      await releasedAway.keyboard.up('Enter');
      await exactButton(releasedAway, 'Voltar ao menu').click();
      await exactButton(releasedAway, 'Novo Jogo').waitFor({ state: 'visible' });
      await finishResult(releasedAway);
      await releasedAway.locator('#ranking-name').fill('BIA');
      await exactButton(releasedAway, 'Enviar pontuação').click();
      await releasedAway.waitForTimeout(100);
      assert.equal(releasedAwayPosts, 2);
      await waitForEntry(releasedAway, '1. BIA', '3800');
      await waitFor(releasedAway, '#ranking-message', 'Pontuação enviada.');
      await releasedAway.close();

      const tabbed = await opened(url);
      let tabbedPosts = 0;
      await tabbed.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'POST') {
          tabbedPosts++;
          if (tabbedPosts === 1) await json(route, 500, '{"error":"failed"}');
          else await json(route, 200, '[{"name":"ANA","score":3800}]');
        } else {
          await json(route, 200, '[]');
        }
      });
      await finishResult(tabbed);
      await tabbed.locator('#ranking-name').fill('ANA');
      await tabbed.locator('#ranking-send').focus();
      await tabbed.keyboard.press('Tab');
      await exactButton(tabbed, 'Enviar pontuação').click();
      await waitFor(tabbed, '#ranking-message', 'Não foi possível enviar. Tente de novo.');
      await exactButton(tabbed, 'Enviar pontuação').click();
      await tabbed.waitForTimeout(100);
      assert.equal(tabbedPosts, 2);
      await waitFor(tabbed, '#ranking-message', 'Pontuação enviada.');
      await tabbed.close();

      const delayedLoad = await opened(url);
      let releaseLoad: (() => Promise<void>) | undefined;
      await delayedLoad.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'POST') {
          await json(route, 200, '[{"name":"ANA","score":3800}]');
        } else {
          await new Promise<void>((resolve) => {
            releaseLoad = async () => {
              await json(route, 200, '[{"name":"OLD","score":1}]');
              resolve();
            };
          });
        }
      });
      await finishResult(delayedLoad);
      await waitFor(delayedLoad, '#ranking-list', 'Carregando...');
      await delayedLoad.locator('#ranking-name').fill('ANA');
      await exactButton(delayedLoad, 'Enviar pontuação').click();
      await waitFor(delayedLoad, '#ranking-message', 'Pontuação enviada.');
      await releaseLoad!();
      await delayedLoad.waitForTimeout(20);
      assert.equal(await delayedLoad.locator('#ranking-list').innerText(), 'Ranking\n1\nANA\n3800');
      await delayedLoad.close();

      const staleSend = await opened(url);
      let releasePost: (() => Promise<void>) | undefined;
      await staleSend.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'POST') {
          await new Promise<void>((resolve) => {
            releasePost = async () => {
              await json(route, 200, '[{"name":"OLD","score":3800}]');
              resolve();
            };
          });
        } else {
          await json(route, 200, '[]');
        }
      });
      await finishResult(staleSend);
      await staleSend.locator('#ranking-name').fill('ANA');
      await exactButton(staleSend, 'Enviar pontuação').click();
      await staleSend.locator('#game-action').focus();
      await staleSend.keyboard.press('Enter');
      await exactButton(staleSend, 'Novo Jogo').waitFor({ state: 'visible' });
      await finishResult(staleSend);
      await waitForEntry(staleSend, '1. Você ficaria aqui', '3800');
      assert.equal(await staleSend.locator('#ranking-name').inputValue(), '');
      assert.equal(await staleSend.locator('#ranking-message').innerText(), GUIDANCE);
      await releasePost!();
      await staleSend.waitForTimeout(20);
      assert.equal(await staleSend.locator('#ranking-list').innerText(), 'Ranking\n1\nVocê ficaria aqui\n3800');
      assert.equal(await staleSend.locator('#ranking-message').innerText(), GUIDANCE);
      await staleSend.close();

      const keyboard = await opened(url);
      let keyboardPosts = 0;
      await keyboard.route('http://127.0.0.1:8787/ranking', async (route) => {
        if (route.request().method() === 'POST') keyboardPosts++;
        await json(route, 200, '[]');
      });
      await finishResult(keyboard);
      const keyboardName = keyboard.locator('#ranking-name');
      await keyboardName.fill('ANA');
      await keyboardName.press('1');
      await keyboardName.press('Space');
      await keyboardName.press('Enter');
      await keyboardName.press('ArrowLeft');
      await keyboardName.press('ArrowRight');
      assert.equal(await keyboardName.inputValue(), 'ANA1 ');
      assert.equal(await keyboard.locator('#ranking-list:visible').count(), 1);
      assert.equal(await exactButton(keyboard, 'Voltar ao menu').count(), 1);
      assert.equal(keyboardPosts, 0);
      await keyboard.locator('#game-action').focus();
      await keyboard.keyboard.press('Enter');
      await exactButton(keyboard, 'Novo Jogo').waitFor({ state: 'visible' });
      await keyboard.close();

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
      await waitForEntry(plain, '1. <b>X</b', '5');
      assert.equal(await plain.locator('#ranking-list b').count(), 0);
      assert.equal(unsafe.count(), 1);
      await plain.close();

      for (const width of [360, 1200]) {
        const layout = await opened(url, width);
        const entries = Array.from({ length: 10 }, (_, index) => ({ name: LONG_NAMES[index % LONG_NAMES.length], score: 999999 - index }));
        await intercept(layout, (route) => json(route, 200, JSON.stringify(entries)));
        await finishResult(layout);
        await waitForEntry(layout, `10. ${LONG_NAMES[0]}`, '999990');
        assert.deepEqual((await cutTexts(layout)).filter((text) => !text.includes('🚀') && !text.includes(LONG_NAMES[2]!)), []);
        await layout.locator('#ranking-name').fill('A'.repeat(81));
        await exactButton(layout, 'Enviar pontuação').click();
        await waitFor(layout, '#ranking-message', 'O nome pode ter até 80 caracteres.');
        await layout.locator('#verdict').evaluate(async (verdict) => { await Promise.all(verdict.getAnimations().map((animation) => animation.finished)); });
        const boxes = await layout.evaluate(() => {
          const rect = (selector: string) => {
            const item = document.querySelector(selector)!.getBoundingClientRect();
            return { left: item.left, right: item.right, top: item.top, bottom: item.bottom };
          };
          return {
            scroll: document.documentElement.scrollWidth,
            width: innerWidth,
            ranking: rect('#ranking-list'),
            form: rect('#ranking-form'),
            name: rect('#ranking-name'),
            send: rect('#ranking-send'),
            message: rect('#ranking-message'),
            action: rect('#game-action'),
            verdict: rect('#verdict'),
          };
        });
        assert.ok(boxes.scroll <= boxes.width, JSON.stringify(boxes));
        for (const other of [boxes.form, boxes.action, boxes.verdict]) {
          assert.ok(boxes.ranking.bottom <= other.top || other.bottom <= boxes.ranking.top || boxes.ranking.right <= other.left || other.right <= boxes.ranking.left, JSON.stringify(boxes));
        }
        for (const item of [boxes.name, boxes.send, boxes.message]) {
          assert.ok(item.left >= 0 && item.right <= boxes.width, JSON.stringify(boxes));
          assert.ok(boxes.ranking.bottom <= item.top || item.bottom <= boxes.ranking.top || boxes.ranking.right <= item.left || item.right <= boxes.ranking.left, JSON.stringify(boxes));
        }
        assert.ok(boxes.verdict.bottom <= boxes.form.top && boxes.name.right <= boxes.send.left, JSON.stringify(boxes));
        assert.ok(Math.max(boxes.name.bottom, boxes.send.bottom) <= boxes.message.top && boxes.form.bottom <= boxes.ranking.top, JSON.stringify(boxes));
        await layout.close();
      }
    });

    await servedBuild({}, async (url) => {
      const off = await opened(url);
      const offSeeds = await mockSeeds(off, (route) => json(route, 200, seedBatch(1)));
      const requests = await intercept(off, (route) => json(route, 200, '[]'));
      await skipToMenu(off);
      await off.locator('#game-keyboard').focus();
      await off.keyboard.press('ArrowDown');
      await off.keyboard.press('ArrowDown');
      await off.keyboard.press('ArrowDown');
      await off.keyboard.press('Enter');
      await off.locator('#controls-heading').waitFor({ state: 'visible' });
      assert.equal(await off.locator('#game-ranking').count(), 0);
      assert.equal(await off.getByText('Ranking', { exact: true }).count(), 0);
      assert.equal(await off.locator('#ranking-form, #ranking-name, #ranking-send, #ranking-message').count(), 0);
      assert.equal(requests.count(), 0);
      assert.equal(offSeeds.count(), 0);
      await off.close();
    });

    await servedBuild({ fixture: FIXTURE }, async (url) => {
      const off = await opened(url);
      const requests = await intercept(off, (route) => json(route, 200, '[]'));
      await exactButton(off, 'Zero result').click();
      assert.equal(await off.getByText('Ranking', { exact: true }).count(), 0);
      assert.equal(await off.locator('#ranking-form, #ranking-name, #ranking-send, #ranking-message').count(), 0);
      assert.equal(requests.count(), 0);
      await off.close();
    });
  } finally {
    await launchBrowser.close();
  }
}

enterOwnCpuGroup();
journeyArguments(import.meta.filename, { kof: true });
await run();
