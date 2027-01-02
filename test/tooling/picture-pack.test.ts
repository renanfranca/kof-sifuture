import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { PNG } from 'pngjs';

import { indexedPng } from '../../scripts/art/indexed-png.ts';
import { picturePack } from '../../scripts/picture-pack.ts';

test('the pack brings the opening and the logo first, then the start of the story, the hangar, the match and the rest of the story', (t) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'sifuture-pack-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const names = ['story-mars-0.png', 'bos.png', 'story-earth-0.png', 'hangar-heavy-0.png', 'kof-row-0.png', 'logo-row-3.png', 'note.txt'];
  for (const name of names) writeFileSync(path.join(folder, name), `bytes of ${name}`);

  const pack = picturePack(names.map((name) => path.join(folder, name)));

  const indexEnd = 4 + pack.readUInt32BE(0);
  assert.deepEqual(JSON.parse(pack.toString('utf8', 4, indexEnd)), {
    first: 2,
    pictures: [['kof-row-0.png', 22], ['logo-row-3.png', 23], ['story-earth-0.png', 26], ['hangar-heavy-0.png', 27], ['bos.png', 16], ['story-mars-0.png', 25]],
  });
  assert.equal(pack.toString('utf8', indexEnd), 'bytes of kof-row-0.pngbytes of logo-row-3.pngbytes of story-earth-0.pngbytes of hangar-heavy-0.pngbytes of bos.pngbytes of story-mars-0.png');
});

test('an indexed picture keeps every color and every hole of the drawing', () => {
  const colors = Array.from({ length: 20 }, (_color, index) => [index * 12, 255 - index, index] as const);
  const colorAt = (x: number, y: number) => ((x + y) % 5 === 0 ? undefined : colors[(x * 7 + y) % colors.length]);

  const drawn = PNG.sync.read(indexedPng(9, 6, colorAt));

  assert.deepEqual([drawn.width, drawn.height], [9, 6]);
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 9; x++) assert.deepEqual([...drawn.data.subarray((y * 9 + x) * 4, (y * 9 + x) * 4 + 4)], colorAt(x, y) ? [...colorAt(x, y)!, 255] : [0, 0, 0, 0]);
  }
  assert.throws(() => indexedPng(300, 1, (x) => [x % 256, x >> 8, 0]), /holds 256/);
});
