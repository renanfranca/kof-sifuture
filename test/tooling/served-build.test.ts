import assert from 'node:assert/strict';
import { mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

import { PreparationError } from '../../scripts/kof-project.ts';
import { servedBuild } from '../journeys/served-build.ts';
import { aFakeKof, aKofProject, aSpace, twoFileSources } from './kof-project-harness.ts';

const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

test('a served build answers on 127.0.0.1 with the page, a JavaScript module, a PNG asset and 404 for a missing file', async (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, { ...twoFileSources, 'assets/ship.png': PNG_BYTES });
  const kof = aFakeKof(space, { artifacts: '<!doctype html>' });

  const responses = await servedBuild({ root, kof }, async (url) => {
    const fetched = async (name: string) => {
      const response = await fetch(new URL(name, url));
      return { status: response.status, type: response.headers.get('content-type'), body: Buffer.from(await response.arrayBuffer()) };
    };
    return { url, page: await fetched('/'), module: await fetched('/Default.mjs'), asset: await fetched('/assets/ship.png'), missing: await fetched('/nothing.js') };
  });

  assert.match(responses.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.deepEqual([responses.page.status, responses.page.type, responses.page.body.toString()], [200, 'text/html', '<!doctype html>']);
  assert.deepEqual([responses.module.status, responses.module.type], [200, 'text/javascript']);
  assert.deepEqual([responses.asset.status, responses.asset.type], [200, 'image/png']);
  assert.deepEqual(responses.asset.body, Buffer.from(PNG_BYTES));
  assert.equal(responses.missing.status, 404);
});

function aTemporaryRoot(t: TestContext, space: string): string {
  const temporary = path.join(space, 'tmp');
  mkdirSync(temporary);
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = temporary;
  t.after(() => {
    if (previous === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previous;
  });
  return temporary;
}

const refused = async (url: string) => fetch(url).then(() => false, () => true);

test('a served build stops listening and removes its directory after use returns and after use throws', async (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const kof = aFakeKof(space, { artifacts: '<!doctype html>' });
  const temporary = aTemporaryRoot(t, space);

  const returned = await servedBuild({ root, kof }, async (url) => url);
  const returnedRefused = await refused(returned);
  const leftAfterReturn = readdirSync(temporary);
  let thrownUrl = '';
  const thrown = await servedBuild({ root, kof }, async (url) => {
    thrownUrl = url;
    throw new Error('journey failed');
  }).catch((error: Error) => error.message);

  assert.equal(returnedRefused, true);
  assert.deepEqual(leftAfterReturn, []);
  assert.equal(thrown, 'journey failed');
  assert.equal(await refused(thrownUrl), true);
  assert.deepEqual(readdirSync(temporary), []);
});

test('a failing Kof build is a preparation error naming its exit status, and nothing is served', async (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const kof = aFakeKof(space, { artifacts: '<!doctype html>', code: 3 });
  const temporary = aTemporaryRoot(t, space);
  let used = false;

  const failure = servedBuild({ root, kof }, async () => {
    used = true;
  });

  await assert.rejects(failure, (error) => error instanceof PreparationError && error.message === 'Kof build failed with exit status 3');
  assert.equal(used, false);
  assert.deepEqual(readdirSync(temporary), []);
});
