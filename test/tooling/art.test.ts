import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { PNG } from 'pngjs';

import { spriteFile } from '../../scripts/art/pixels.ts';
import { artSheet } from '../../scripts/art/sheet.ts';
import { lettersSource } from '../../scripts/art/story-letters.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const assetBytes = (name: string) => readFileSync(path.join(ROOT, 'assets', name));

test('drawing the art again gives the pictures the game ships', () => {
  const changed = Object.entries(artSheet()).filter(([name, picture]) => {
    const [drawn, shipped] = [PNG.sync.read(spriteFile(picture)), PNG.sync.read(assetBytes(name))];
    return drawn.width !== shipped.width || !drawn.data.equals(shipped.data);
  });

  assert.deepEqual(changed.map(([name]) => name), []);
});

test('the places of the credits letters are the ones the game ships', () => {
  const shipped = readFileSync(path.join(ROOT, 'src/main/kof/sifuture/StoryLetters.kf'), 'utf8');

  assert.equal(shipped, lettersSource());
});

test('every picture named by the game exists and is made of whole art pixels', () => {
  const named = [...readFileSync(path.join(ROOT, 'src/main/kof/sifuture/Sheet.kf'), 'utf8').matchAll(/assets\/([^"]+)"/g)].map((match) => match[1]!);

  assert.ok(named.length > 0);
  for (const name of named) {
    const picture = PNG.sync.read(assetBytes(name));
    assert.deepEqual([picture.width % 4, picture.height % 4], [0, 0], name);
  }
});

test('the game names every picture of the story, and no other', () => {
  const families = [...readFileSync(path.join(ROOT, 'src/main/kof/sifuture/StoryArt.kf'), 'utf8').matchAll(/StoryPictures\("([^"]+)", (\d+)/g)];
  const named = families.flatMap(([, family, count]) => Array.from({ length: Number(count) }, (_, index) => `story-${family}-${index}.png`));

  assert.deepEqual(named.sort(), readdirSync(path.join(ROOT, 'assets')).filter((name) => name.startsWith('story-')).sort());
});

function starRows(name: string): number[] {
  const picture = PNG.sync.read(assetBytes(name));
  const shows = (x: number, y: number) => picture.data[(y * picture.width + x) * 4 + 3]! > 0;
  return Array.from({ length: picture.height * picture.width }, (_, at) => [at % picture.width, Math.floor(at / picture.width)] as const)
    .filter(([x, y]) => x % 4 === 0 && y % 4 === 0 && shows(x, y))
    .map(([, y]) => y / picture.height);
}

test('the stars around the game leave no empty strip', () => {
  const rows = [...starRows('page-stars-far.png'), ...starRows('page-stars-near.png')];
  const strips = Array.from({ length: 10 }, (_, strip) => rows.filter((row) => Math.floor(row * 10) === strip).length);

  assert.ok(Math.min(...strips) >= 5, `stars in each tenth of the page picture: ${strips.join(' ')}`);
});
