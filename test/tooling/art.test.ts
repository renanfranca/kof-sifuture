import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { PNG } from 'pngjs';

import { spriteFile } from '../../scripts/art/pixels.ts';
import { artSheet } from '../../scripts/art/sheet.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const assetBytes = (name: string) => readFileSync(path.join(ROOT, 'assets', name));

test('drawing the art again gives the pictures the game ships', () => {
  const changed = Object.entries(artSheet()).filter(([name, picture]) => {
    const [drawn, shipped] = [PNG.sync.read(spriteFile(picture)), PNG.sync.read(assetBytes(name))];
    return drawn.width !== shipped.width || !drawn.data.equals(shipped.data);
  });

  assert.deepEqual(changed.map(([name]) => name), []);
});

test('every picture named by the game exists and is made of whole art pixels', () => {
  const named = [...readFileSync(path.join(ROOT, 'src/main/kof/sifuture/Sheet.kf'), 'utf8').matchAll(/assets\/([^"]+)"/g)].map((match) => match[1]!);

  assert.ok(named.length > 0);
  for (const name of named) {
    const picture = PNG.sync.read(assetBytes(name));
    assert.deepEqual([picture.width % 4, picture.height % 4], [0, 0], name);
  }
});
