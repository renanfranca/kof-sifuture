import assert from 'node:assert/strict';
import { test } from 'node:test';

import { launch, pageFunction } from '../journeys/journey-browser.ts';

const draw = () => Array.from(crypto.getRandomValues(new Uint8Array(16)));

test('every page of the journey browser draws the same random sequence', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const first = await browser.newPage();
  await first.goto('about:blank');
  const second = await (await browser.newContext()).newPage();
  await second.goto('about:blank');

  const drawn = [await first.evaluate(draw), await second.evaluate(draw)];

  assert.deepEqual(drawn[0], drawn[1]);
  assert.notDeepEqual(drawn[0], new Array(16).fill(0));
});

test('a page function written as JavaScript source is called with its argument, on a page and on a locator', async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<p>seven</p>');

  const doubled = await page.evaluate(pageFunction('n => n * 2'), 21);
  const text = await page.locator('p').evaluate(pageFunction('n => n.textContent.toUpperCase()'));
  const expression = await page.evaluate('document.title.length + 3');

  assert.equal(doubled, 42);
  assert.equal(text, 'SEVEN');
  assert.equal(expression, 3);
});
