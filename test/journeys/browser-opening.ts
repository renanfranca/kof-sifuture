import assert from 'node:assert/strict';

import type { Page } from 'playwright';

import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { gameVersion } from '../../scripts/game-version.ts';
import { sprite } from './browser-stage.ts';
import { advance, button, drift, exactButton, noMatchButtons, openLoaded, passStory, pausedClock, skipToMenu, startMatch, STORY_SCENES, TAKE_OFF_STEPS } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch, type JourneyBrowser } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';
import { sceneIs } from './story-page.ts';

async function openedGame(browser: JourneyBrowser, url: string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 393, height: 740 }, hasTouch: true });
  await pausedClock(page);
  await openLoaded(page, url);
  return page;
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
  await skipToMenu(page);
  await startMatch(page);
  await page.evaluate("globalThis.kof__uiRootHtml = 'marker'");

  await advance(page);

  assert.equal(await page.evaluate('globalThis.kof__uiRootHtml'), 'marker');
  await page.close();
  console.log('PASS a match step does not turn the page into text');
}

const WATCH_UNREADY_PICTURES = `window.unready = 0; window.slices = 0; window.logoRows = 0;
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function(image, ...place) {
    const ready = image.complete && image.naturalWidth > 0;
    if (image.src.includes('/kof-')) window.slices++;
    if (image.src.includes('/logo-row-') && ready) window.logoRows++;
    if (!ready && /\\/(kof|logo|swoosh)-/.test(image.src)) window.unready++;
    return draw.call(this, image, ...place);
  };`;

async function slowlyOpened(browser: JourneyBrowser, url: string): Promise<{ page: Page; asked: string[] }> {
  const page = await browser.newPage({ viewport: { width: 393, height: 740 }, hasTouch: true });
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await page.addInitScript(WATCH_UNREADY_PICTURES);
  const network = await page.context().newCDPSession(page);
  await network.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200 * 1024, uploadThroughput: 200 * 1024 });
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForFunction('window.slices > 0');
  return { page, asked };
}

async function hurriedPlayerSeesTheLogo(browser: JourneyBrowser, url: string): Promise<void> {
  const { page, asked } = await slowlyOpened(browser, url);

  await page.touchscreen.tap(200, 600);
  await exactButton(page, 'Pular história').tap();
  await exactButton(page, 'Novo Jogo').waitFor();
  await page.waitForFunction('window.logoRows >= 19');

  assert.equal(await page.evaluate('window.unready'), 0);
  assert.equal(asked.filter((name) => name.endsWith('/pictures.pack')).length, 1);
  assert.deepEqual(asked.filter((name) => /\/(kof-row|logo-row|hangar|meteor)/.test(name)), []);
  await page.close();
  console.log('PASS on a slow network, whoever skips the opening and the story at once finds the logo on the menu, from a single request');
}

async function picturesComeOneByOneWithoutThePack(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 393, height: 740 }, hasTouch: true });
  await page.addInitScript(WATCH_UNREADY_PICTURES);
  await page.route('**/pictures.pack', (route) => route.fulfill({ status: 404 }));
  await page.goto(url);
  await exactButton(page, 'Pular abertura').waitFor();

  await page.touchscreen.tap(200, 700);
  await exactButton(page, 'Pular história').tap();
  await page.waitForFunction('window.logoRows >= 19');

  await page.close();
  console.log('PASS without the pack, the game asks for each picture and still opens');
}

async function touchAnywhereSkips(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);

  await page.touchscreen.tap(200, 600);
  await sceneIs(page, 1);
  for (let scene = 2; scene <= STORY_SCENES; scene++) {
    await page.touchscreen.tap(200, 600);
    await sceneIs(page, scene);
  }
  await page.touchscreen.tap(200, 600);
  await exactButton(page, 'Pular créditos').waitFor();
  await page.touchscreen.tap(20, 730);

  await exactButton(page, 'Novo Jogo').waitFor();
  await page.touchscreen.tap(200, 700);
  await exactButton(page, 'Novo Jogo').waitFor();
  await page.close();
  console.log('PASS a touch below the field skips the opening, one scene at a time and then the credits, and does nothing on the menu');
}

const UNTIL_THE_SHIP_BLINKS_BACK = 5;

async function keysReachTheGameFromAnywhere(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);
  assert.equal(await page.evaluate('document.activeElement.tagName'), 'BODY');
  await page.keyboard.press('Enter');
  await exactButton(page, 'Passar cena').waitFor({ timeout: 2000 });
  await page.keyboard.press('Escape');
  await exactButton(page, 'Novo Jogo').waitFor({ timeout: 2000 });
  await startMatch(page);
  await sprite(page, 'Middle.png', 0, 100);

  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.down('ArrowRight');
  await advance(page, 2);
  await page.keyboard.up('ArrowRight');
  await advance(page, UNTIL_THE_SHIP_BLINKS_BACK);

  await sprite(page, 'Middle.png', 10, 100);
  await page.close();
  console.log('PASS the keys reach the game when nothing on the page has the focus');
}

async function oneSkyOnThePage(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);
  const opening = await drift(page);
  await skipToMenu(page);
  await button(page, 'Novo Jogo');
  await button(page, 'Pesado');
  await advance(page);
  const takingOff = await drift(page);
  await advance(page, TAKE_OFF_STEPS);
  const match = await drift(page);
  await button(page, 'Pausar');
  await advance(page);
  const paused = await drift(page);

  assert.deepEqual(opening, { sky: 'sky-drift', rush: 'rush-none', moving: ['sky-drift running 3160', 'sky-drift running 9480'] });
  assert.deepEqual(takingOff, { sky: 'sky-drift', rush: 'rush-take-off', moving: ['sky-drift running 3160', 'sky-drift running 9480', 'sky-rush running 780'] });
  assert.deepEqual(match, { sky: 'sky-match', rush: 'rush-none', moving: ['sky-drift running 948', 'sky-drift running 948'] });
  assert.deepEqual(paused, { sky: 'sky-paused', rush: 'rush-none', moving: ['sky-drift paused 948', 'sky-drift paused 948'] });
  await page.close();
  console.log('PASS the stars of the page drift, rush at the take off, follow the match and stop on pause');
}

async function twoPicturesPerStep(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);
  await skipToMenu(page);
  await startMatch(page);
  await page.clock.runFor(30);
  await page.evaluate(`window.pictures = 0; window.tiles = [];
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.clearRect = function(...area) {
      if (area[1] === 0 && area[3] === 1600) { window.pictures++; window.tiles.push(null); }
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

async function openedAddress(page: Page, open: () => Promise<void>): Promise<string> {
  const [tab] = await Promise.all([page.waitForEvent('popup'), open()]);
  const address = tab.url();
  await tab.close();
  return address;
}

async function linksOpenInAnotherTab(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);
  await page.context().route('https://github.com/**', (route) => route.fulfill({ body: 'github' }));
  await button(page, 'Pular abertura');
  await passStory(page);
  const profile = page.getByRole('link', { name: 'github.com/renanfranca', exact: true });
  await profile.evaluate((link) => link.closest('#credits')!.getAnimations({ subtree: true }).forEach((animation) => { animation.pause(); animation.currentTime = 2000; }));

  assert.equal(await openedAddress(page, () => profile.tap()), 'https://github.com/renanfranca');
  assert.equal(await openedAddress(page, () => profile.press('Enter')), 'https://github.com/renanfranca');
  assert.ok(await exactButton(page, 'Pular créditos').isVisible());
  await page.locator('#game-keyboard').tap({ position: { x: 176, y: 420 } });
  const kof = page.getByRole('link', { name: 'Feito em Kof', exact: true });
  assert.equal(await openedAddress(page, () => kof.tap()), 'https://github.com/KofLang/Kof4j');
  assert.equal(await openedAddress(page, () => kof.press('Enter')), 'https://github.com/KofLang/Kof4j');
  assert.ok(await exactButton(page, 'Novo Jogo').isVisible());
  await page.close();
  console.log('PASS the GitHub and Kof links open another tab by touch and by Enter, and the game stays where it was');
}

const selectedFighter = (page: Page): Promise<string[]> => page.locator('#hangar-heavy, #hangar-stealth').evaluateAll((cards) =>
  cards.filter((card) => getComputedStyle(card).color === 'rgb(255, 255, 255)').map((card) => (card as HTMLElement).innerText.split('\n')[0]!));

async function fighterChoice(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);
  await skipToMenu(page);
  await exactButton(page, 'Novo Jogo').tap();
  await advance(page, 40);
  assert.deepEqual(await selectedFighter(page), ['Pesado']);
  await noMatchButtons(page);
  for (const fighter of ['Pesado', 'Furtivo']) {
    const card = (await exactButton(page, fighter).boundingBox())!;
    assert.deepEqual([card.width, card.height], [320, 168]);
  }

  await exactButton(page, 'Furtivo').tap();
  await advance(page, TAKE_OFF_STEPS);
  assert.deepEqual(await selectedFighter(page), ['Furtivo']);
  assert.ok(await page.getByText('Toque para decolar').isVisible());
  await exactButton(page, 'Furtivo').tap();
  await advance(page, 5);
  await exactButton(page, 'Pesado').tap();
  assert.deepEqual(await selectedFighter(page), ['Furtivo']);
  await advance(page, TAKE_OFF_STEPS - 5);
  await sprite(page, 'stealth.png', 0, 100);

  await button(page, 'Pausar');
  await button(page, 'Reiniciar');
  await advance(page);
  await sprite(page, 'stealth.png', 0, 100);
  await button(page, 'Pausar');
  await button(page, 'Menu principal');
  await button(page, 'Novo Jogo');
  assert.deepEqual(await selectedFighter(page), ['Furtivo']);

  await page.reload({ waitUntil: 'networkidle' });
  await skipToMenu(page);
  await button(page, 'Novo Jogo');
  assert.deepEqual(await selectedFighter(page), ['Pesado']);
  await page.close();
  console.log('PASS the first tap selects a fighter, the second takes off, the match and its restart fly Furtivo, and a reload selects Pesado');
}

async function menuShowsGameVersion(browser: JourneyBrowser, url: string): Promise<void> {
  const page = await openedGame(browser, url);
  const version = page.locator('#game-version');

  assert.equal(await version.isVisible(), false);
  await button(page, 'Pular abertura');
  assert.equal(await version.isVisible(), false);
  await button(page, 'Pular história');
  await exactButton(page, 'Novo Jogo').waitFor();
  assert.equal(await version.isVisible(), true);
  assert.equal(await version.innerText(), `v${gameVersion()}`);

  await exactButton(page, 'Novo Jogo').tap();
  await advance(page);
  assert.equal(await version.isVisible(), false);
  await page.close();
  console.log('PASS the menu displays the version of the build, and the opening, the story and the hangar hide it');
}

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { url: true, kof: true });
  const journeys = async (url: string) => {
    const browser = await launch();
    try {
      await gameOnItsOwnPage(browser, url);
      await matchWithoutSerialization(browser, url);
      await hurriedPlayerSeesTheLogo(browser, url);
      await picturesComeOneByOneWithoutThePack(browser, url);
      await touchAnywhereSkips(browser, url);
      await keysReachTheGameFromAnywhere(browser, url);
      await oneSkyOnThePage(browser, url);
      await twoPicturesPerStep(browser, url);
      await linksOpenInAnotherTab(browser, url);
      await fighterChoice(browser, url);
      await menuShowsGameVersion(browser, url);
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
