import assert from 'node:assert/strict';
import path from 'node:path';

import { fromFile, decoded, sameRgb, type Rgb } from './image.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';
import type { Page } from 'playwright';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

async function spriteMatches(page: Page, x: number, frame: number): Promise<boolean> {
  const actual = decoded(await page.locator('canvas:visible').screenshot());
  const expected = fromFile(path.join(ROOT, 'assets', `meteor0C${frame}.png`));
  const samples: Array<[number, number, Rgb]> = [];
  for (let py = 0; py < expected.height; py++) {
    for (let px = 0; px < expected.width; px++) {
      if (expected.rgba(px, py)[3] === 255) samples.push([px, py, expected.rgb(px, py)]);
    }
  }
  const sampled = samples.filter((_sample, index) => index % 5 === 0);
  const matching = sampled.filter(([px, py, rgb]) => sameRgb(actual.rgb(x + px, 80 + py), rgb)).length;
  return matching >= sampled.length * 0.9;
}

async function waitForSprite(page: Page, x: number, frame: number): Promise<void> {
  const deadline = performance.now() + 3000;
  while (performance.now() < deadline) {
    if (await spriteMatches(page, x, frame)) return;
    await page.waitForTimeout(30);
  }
  throw new assert.AssertionError({ message: `impact frame ${frame} not visible at x=${x}` });
}

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { kof: true });
  const frames = [0, 1, 2].map((frame) => path.join(ROOT, 'assets', `meteor0C${frame}.png`));
  await servedBuild({ kof: args.kof, fixture: path.join(ROOT, 'tests/meteor-motion.kf'), modelOnly: true, assets: frames }, async (url) => {
    const browser = await launch();
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(url);
      assert.equal(await page.locator('.kof-label').innerText(), 'impact:100:0');
      await waitForSprite(page, 100, 0);
      for (let step = 1; step < 6; step++) {
        await page.getByText('Next step', { exact: true }).click();
        const x = 100 - step;
        const frame = Math.floor(step / 2);
        assert.equal(await page.locator('.kof-label').innerText(), `impact:${x}:${step}`);
        await waitForSprite(page, x, frame);
      }
      await page.getByText('Next step', { exact: true }).click();
      assert.ok((await page.locator('.kof-label').innerText()).startsWith('respawn:'));
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
  console.log('PASS moving meteor, three impact frames, and respawn in Chrome');
}

if (import.meta.main) await main();
