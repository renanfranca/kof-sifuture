import assert from 'node:assert/strict';
import path from 'node:path';

import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { bitmap, openLoaded, spriteMatches } from './fixture-page.ts';
import { journeyArguments } from './journey-arguments.ts';
import { launch } from './journey-browser.ts';
import { servedBuild } from './served-build.ts';
import type { Page } from 'playwright';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const HEART_LEFT = 78;
const HEART_TOP = 74;
const UNDER_SPARKS = 0.75;

const motion = (page: Page) => page.locator('.kof-label').innerText();

async function advance(page: Page, steps: number): Promise<void> {
  for (let step = 0; step < steps; step++) await page.getByText('Next step', { exact: true }).click();
}

async function main(): Promise<void> {
  const args = journeyArguments(import.meta.filename, { kof: true });
  await servedBuild({ kof: args.kof, fixture: path.join(ROOT, 'tests/meteor-motion.kf') }, async (url) => {
    const browser = await launch();
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await openLoaded(page, url);
      await page.waitForLoadState('networkidle');
      assert.equal(await motion(page), 'flying:101');

      await advance(page, 1);
      assert.match(await motion(page), /^impact:100:0:/);
      spriteMatches(await bitmap(page), 'star-heart-0.png', HEART_LEFT, HEART_TOP, UNDER_SPARKS);

      await advance(page, 5);
      assert.match(await motion(page), /^impact:95:5:/);
      await advance(page, 1);
      assert.match(await motion(page), /^respawn:/);
      await advance(page, 7);
      spriteMatches(await bitmap(page), 'star-heart-6.png', HEART_LEFT, HEART_TOP, UNDER_SPARKS);

      await advance(page, 20);
      assert.equal(await motion(page), 'respawn:0');
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
  console.log('PASS a meteor hit by a laser respawns after six steps while its star heart keeps opening where it broke, in Chrome');
}

if (import.meta.main) {
  enterOwnCpuGroup();
  await main();
}
