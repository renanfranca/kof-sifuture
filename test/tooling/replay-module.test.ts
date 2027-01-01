import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { buildReplayModule } from '../../scripts/kof-project.ts';

type ReplayResult = {
  verdict: { kofName: string };
  computedScore: number;
  simulatedSteps: number;
};

type ReplayModule = {
  Game: new () => { start(seed: number): void; step(): void; phase: unknown; steps: number; score: number };
  ReplayRecorder: new () => { start(): void; beforeStep(game: unknown): void; afterStep(game: unknown): void; encode(game: unknown): string };
  MatchPhase: { Play: unknown; Result: unknown };
  verifyReplay(seed: number, declaredScore: number, payloadJson: string): ReplayResult;
};

test('headless JS replay module verifies recorded matches and rejects tampered or malformed payloads in Node 24', async (t) => {
  const output = mkdtempSync(path.join(tmpdir(), 'sifuture-replay-module-'));
  t.after(() => rmSync(output, { recursive: true, force: true }));

  assert.equal(buildReplayModule({ output }), 0);

  const replay = (await import(pathToFileURL(path.join(output, 'Default.mjs')).href)) as ReplayModule;
  const game = new replay.Game();
  const recorder = new replay.ReplayRecorder();
  game.start(42);
  recorder.start();
  while (game.phase === replay.MatchPhase.Play && game.steps < 5000) {
    recorder.beforeStep(game);
    game.step();
    recorder.afterStep(game);
  }
  const encoded = recorder.encode(game);

  const valid = replay.verifyReplay(42, game.score, encoded);
  const forged = replay.verifyReplay(42, game.score + 100, encoded);
  const malformed = replay.verifyReplay(42, 0, '{');

  assert.equal(game.phase, replay.MatchPhase.Result);
  assert.equal(valid.verdict.kofName, 'Valid');
  assert.equal(valid.computedScore, game.score);
  assert.equal(valid.simulatedSteps, game.steps);
  assert.equal(forged.verdict.kofName, 'ScoreMismatch');
  assert.equal(forged.computedScore, game.score);
  assert.equal(malformed.verdict.kofName, 'MalformedReplay');
});
