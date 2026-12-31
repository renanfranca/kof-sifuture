import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { archiveRecord } from '../../scripts/ranking-archive.ts';
import { rankingAudit } from '../../scripts/ranking-audit.ts';

function runAudit(argv: string[], stateDir: string) {
  const out: string[] = [];
  const err: string[] = [];
  const code = rankingAudit([...argv, '--state-dir', stateDir], {
    print: (line) => { out.push(line); },
    printError: (line) => { err.push(line); },
  });
  return { code, out, err };
}

test('ranking audit lists rejected entries by default, includes verified with --all and shows full dossiers', (t) => {
  const stateDir = mkdtempSync(path.join(tmpdir(), 'sifuture-audit-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));

  archiveRecord(stateDir, {
    verdict: 'verified',
    entryId: 1,
    sessionId: 'sess-1',
    seed: 11,
    rulesVersion: 'abc',
    name: 'FAIR',
    submittedAt: 1_700_000_000_000,
    verifiedAt: 1_700_000_060_000,
    declaredScore: 400,
    computedScore: 400,
    declaredSteps: 120,
    simulatedSteps: 120,
    finalScreen: 'Result',
    finalLives: 0,
    inputs: { steps: 120, events: [] },
  });
  archiveRecord(stateDir, {
    verdict: 'rejected',
    entryId: 2,
    sessionId: 'sess-2',
    seed: 22,
    rulesVersion: 'abc',
    name: 'CHEATER',
    submittedAt: 1_700_000_120_000,
    verifiedAt: 1_700_000_180_000,
    reason: 'SCORE_MISMATCH',
    declaredScore: 9999,
    computedScore: 150,
    declaredSteps: 80,
    simulatedSteps: 80,
    finalScreen: 'Result',
    finalLives: 0,
    inputs: { steps: 80, events: [1, 3] },
  });

  const defaultList = runAudit(['list'], stateDir);
  assert.equal(defaultList.code, 0);
  assert.equal(defaultList.out.length, 1);
  assert.match(defaultList.out[0], /\t2\tCHEATER\t9999 -> 150\tSCORE_MISMATCH$/);

  const allList = runAudit(['list', '--all'], stateDir);
  assert.equal(allList.code, 0);
  assert.equal(allList.out.length, 2);
  assert.match(allList.out[0], /\t1\tFAIR\t400 -> 400\tVALID$/);
  assert.match(allList.out[1], /\t2\tCHEATER\t9999 -> 150\tSCORE_MISMATCH$/);

  const shown = runAudit(['show', '2'], stateDir);
  assert.equal(shown.code, 0);
  const text = shown.out.join('\n');
  assert.match(text, /verdict: rejected/);
  assert.match(text, /entryId: 2/);
  assert.match(text, /reason: SCORE_MISMATCH/);
  assert.match(text, /declaredScore: 9999/);
  assert.match(text, /computedScore: 150/);
  assert.match(text, /events: 2/);

  const missing = runAudit(['show', '99'], stateDir);
  assert.equal(missing.code, 1);
  assert.deepEqual(missing.err, ['error: no archived entry with id 99']);

  const bad = runAudit(['bogus'], stateDir);
  assert.equal(bad.code, 2);
  assert.deepEqual(bad.err, ['usage: ranking-audit.ts list [--all] [--state-dir DIR] | show ID [--state-dir DIR]']);
});
