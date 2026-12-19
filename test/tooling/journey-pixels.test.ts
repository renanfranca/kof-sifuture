import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { PNG } from 'pngjs';

import { aSpace, repositoryRoot, writeInto } from './kof-project-harness.ts';

const TOOL = path.join(repositoryRoot, 'scripts/journey-pixels.ts');

type Rgb = readonly [number, number, number];
type Capture = { size: readonly [number, number]; color: Rgb; changed?: { x: number; y: number; color: Rgb } };

const RED: Rgb = [255, 0, 0];
const BLUE: Rgb = [0, 0, 255];

function png({ size: [width, height], color, changed }: Capture): Buffer {
  const image = new PNG({ width, height, colorType: 2 });
  for (let index = 0; index < width * height; index++) image.data.set([...color, 255], index * 4);
  if (changed) image.data.set([...changed.color, 255], (changed.y * width + changed.x) * 4);
  return PNG.sync.write(image, { colorType: 2 });
}

function aRun(space: string, name: string, captures: Record<string, Capture>): string {
  const run = path.join(space, name);
  for (const [capture, description] of Object.entries(captures)) writeInto(run, path.join('png', capture), png(description));
  return run;
}

const compare = (...runs: string[]) => {
  const result = spawnSync(process.execPath, [TOOL, 'compare', ...runs], { encoding: 'utf8' });
  return { code: result.status, lines: result.stdout.split('\n').filter((line) => line !== ''), err: result.stderr };
};

const twoCaptures: Record<string, Capture> = { 'stage/hud.png': { size: [4, 3], color: RED }, 'app.png': { size: [2, 2], color: BLUE } };

test('identical runs have no unstable capture', (t) => {
  const space = aSpace(t);
  const first = aRun(space, 'first', twoCaptures);
  const second = aRun(space, 'second', twoCaptures);

  const result = compare(first, second);

  assert.equal(result.code, 0, result.lines.join('\n') + result.err);
  assert.deepEqual(result.lines, ['runs=2 common=2 only_some=0 unstable=0']);
});

test('one different pixel marks that capture unstable', (t) => {
  const space = aSpace(t);
  const first = aRun(space, 'first', twoCaptures);
  const second = aRun(space, 'second', { ...twoCaptures, 'app.png': { size: [2, 2], color: BLUE, changed: { x: 1, y: 1, color: [0, 0, 254] } } });

  const result = compare(first, second);

  assert.notEqual(result.code, 0);
  assert.deepEqual(result.lines, ['runs=2 common=2 only_some=0 unstable=1', 'unstable app.png']);
});

test('a capture missing from one run is listed as only_some', (t) => {
  const space = aSpace(t);
  const first = aRun(space, 'first', twoCaptures);
  const second = aRun(space, 'second', twoCaptures);
  const third = aRun(space, 'third', { 'stage/hud.png': { size: [4, 3], color: RED } });

  const result = compare(first, second, third);

  assert.notEqual(result.code, 0);
  assert.deepEqual(result.lines, ['runs=3 common=1 only_some=1 unstable=0', 'only_some app.png']);
});

test('a run that captured no image lists every capture of the others as only_some', (t) => {
  const space = aSpace(t);
  const empty = aRun(space, 'empty', {});
  const second = aRun(space, 'second', twoCaptures);

  const result = compare(empty, second);

  assert.equal(result.code, 1, result.err);
  assert.deepEqual(result.lines, ['runs=2 common=0 only_some=2 unstable=0', 'only_some app.png', 'only_some stage/hud.png']);
});

test('the same pixels in a different size mark the capture unstable', (t) => {
  const space = aSpace(t);
  const first = aRun(space, 'first', { 'app.png': { size: [2, 3], color: BLUE } });
  const second = aRun(space, 'second', { 'app.png': { size: [3, 2], color: BLUE } });

  const result = compare(first, second);

  assert.notEqual(result.code, 0);
  assert.deepEqual(result.lines, ['runs=2 common=1 only_some=0 unstable=1', 'unstable app.png']);
});

test('compare with a single run exits 2 and says it needs at least two runs', (t) => {
  const space = aSpace(t);
  const only = aRun(space, 'only', twoCaptures);

  const result = compare(only);

  assert.equal(result.code, 2);
  assert.match(result.err, /^usage: journey-pixels\.ts /);
  assert.match(result.err, /^journey-pixels\.ts: error: compare needs at least two runs$/m);
  assert.deepEqual(result.lines, []);
});

test('capture onto an existing directory exits 1, names its absolute path and creates nothing', (t) => {
  const space = aSpace(t);
  writeInto(space, 'taken/keep.txt', 'keep');

  const result = spawnSync(process.execPath, [TOOL, 'capture', 'taken'], { cwd: space, encoding: 'utf8' });

  assert.equal(result.status, 1);
  assert.equal(result.stderr, `capture: ${path.join(space, 'taken')} already exists\n`);
  assert.equal(result.stdout, '');
  assert.deepEqual(readdirSync(path.join(space, 'taken')), ['keep.txt']);
});
