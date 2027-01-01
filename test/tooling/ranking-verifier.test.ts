import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { buildReplayModule } from '../../scripts/kof-project.ts';
import { archiveRecord, readAuditLog, type ArchivedRecord } from '../../scripts/ranking-archive.ts';
import { runVerifier, type PendingReplay, type ReplayModule } from '../../scripts/ranking-verifier.ts';
import { rulesVersion } from '../../scripts/rules-version.ts';

type RecordedMatch = {
  seed: number;
  score: number;
  steps: number;
  inputsJson: string;
};

type FakeWorkerState = {
  pending: PendingReplay[];
  verdicts: Array<{ entryId: number; verdict: string }>;
  authorizations: string[];
  pendingStatus?: number;
  verdictStatus?: number;
};

function workerWith(pending: PendingReplay[], failures: Pick<FakeWorkerState, 'pendingStatus'> = {}): FakeWorkerState {
  return { pending, verdicts: [], authorizations: [], ...failures };
}

function makeFakeFetch(state: FakeWorkerState): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const headers = new Headers(init?.headers);
    state.authorizations.push(headers.get('Authorization') ?? '');
    if (url.endsWith('/ranking/pending')) {
      const status = state.pendingStatus ?? 200;
      if (status !== 200) return new Response(JSON.stringify({ error: 'unauthorized' }), { status });
      return Response.json(state.pending);
    }
    if (url.endsWith('/ranking/verdict')) {
      const status = state.verdictStatus ?? 200;
      if (status !== 200) return new Response(JSON.stringify({ error: 'storage_unavailable' }), { status });
      const body = JSON.parse(String(init?.body ?? '{}')) as { entryId: number; verdict: string };
      state.verdicts.push(body);
      return Response.json({ ok: true });
    }
    return new Response('not found', { status: 404 });
  };
}

function recordMatch(replay: ReplayModule, seed: number): RecordedMatch {
  const game = new replay.Game();
  const recorder = new replay.ReplayRecorder();
  game.start(seed);
  recorder.start();
  while (game.phase === replay.MatchPhase.Play && game.steps < 5000) {
    recorder.beforeStep(game);
    game.step();
    recorder.afterStep(game);
  }
  assert.equal(game.phase, replay.MatchPhase.Result);
  return {
    seed,
    score: game.score,
    steps: game.steps,
    inputsJson: recorder.encode(game),
  };
}

function readGzipJson(file: string): ArchivedRecord {
  return JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as ArchivedRecord;
}

function pendingItem(
  entryId: number,
  version: string,
  match: RecordedMatch,
  overrides: Partial<PendingReplay> = {},
): PendingReplay {
  return {
    entryId,
    sessionId: `sess-${entryId}`,
    seed: match.seed,
    rulesVersion: version,
    name: `P${entryId}`,
    declaredScore: match.score,
    steps: match.steps,
    inputsJson: match.inputsJson,
    createdAt: 1_700_000_000_000 + entryId * 1000,
    ...overrides,
  };
}

function git(cwd: string, ...args: string[]): void {
  const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false'];
  const result = spawnSync('git', [...identity, ...args], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

function commitVersion(repo: string, version: string): void {
  writeFileSync(path.join(repo, 'version'), version);
  git(repo, 'add', 'version');
  git(repo, 'commit', '-q', '--no-verify', '-m', version);
}

function makeTempDir(prefix: string): string {
  return mkdtempSync(path.join(tmpdir(), prefix));
}

const engineDir = makeTempDir('sifuture-verifier-engine-');
after(() => rmSync(engineDir, { recursive: true, force: true }));
assert.equal(buildReplayModule({ output: engineDir }), 0);
const replay = (await import(pathToFileURL(path.join(engineDir, 'Default.mjs')).href)) as ReplayModule;
const match = recordMatch(replay, 42);

function temporaryDir(t: TestContext, prefix: string): string {
  const directory = makeTempDir(prefix);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('ranking verifier validates real matches and classifies and archives invalid replays', async (t) => {
  const stateDir = temporaryDir(t, 'sifuture-verifier-state-');
  const activeVersion = rulesVersion();

  const shortPayload = JSON.stringify({ steps: 2, events: [] });
  const worker = workerWith([
    pendingItem(1, activeVersion, match, { name: 'FAIR' }),
    pendingItem(2, activeVersion, match, { name: 'FORGED', declaredScore: match.score + 500 }),
    pendingItem(3, activeVersion, match, { name: 'CUT', steps: 2, inputsJson: shortPayload }),
    pendingItem(4, activeVersion, match, { name: 'BROKEN', inputsJson: '{' }),
  ]);
  const notices: string[] = [];

  const code = await runVerifier({
    rankingUrl: 'http://127.0.0.1:8787',
    token: 'secret-token',
    stateDir,
    fetchImpl: makeFakeFetch(worker),
    loadEngine: async () => replay,
    notify: (title, body) => { notices.push(`${title}: ${body}`); },
    now: () => 1_700_000_100_000,
  });

  assert.equal(code, 0);
  assert.deepEqual(worker.verdicts, [
    { entryId: 1, verdict: 'valid' },
    { entryId: 2, verdict: 'invalid' },
    { entryId: 3, verdict: 'invalid' },
    { entryId: 4, verdict: 'invalid' },
  ]);
  assert.ok(worker.authorizations.every((value) => value === 'Bearer secret-token'));

  const verifiedFile = path.join(stateDir, 'verified', '1.json.gz');
  const verifiedDoc = readGzipJson(verifiedFile);
  assert.equal(verifiedDoc.verdict, 'verified');
  assert.equal(verifiedDoc.entryId, 1);
  assert.equal(verifiedDoc.computedScore, match.score);
  assert.equal('ip' in verifiedDoc, false);

  const forgedDoc = readGzipJson(path.join(stateDir, 'rejected', '2.json.gz'));
  const cutDoc = readGzipJson(path.join(stateDir, 'rejected', '3.json.gz'));
  const brokenDoc = readGzipJson(path.join(stateDir, 'rejected', '4.json.gz'));
  assert.equal(forgedDoc.reason, 'SCORE_MISMATCH');
  assert.equal(forgedDoc.declaredScore, match.score + 500);
  assert.equal(forgedDoc.computedScore, match.score);
  assert.equal(forgedDoc.finalScreen, 'Result');
  assert.equal(cutDoc.reason, 'DID_NOT_FINISH');
  assert.equal(brokenDoc.reason, 'MALFORMED_REPLAY');

  assert.equal(notices.length, 3);
  const audit = readAuditLog(stateDir);
  assert.equal(audit.length, 4);
  assert.deepEqual(audit.map((row) => [row.entryId, row.verdict, row.reason]), [
    [1, 'verified', undefined],
    [2, 'rejected', 'SCORE_MISMATCH'],
    [3, 'rejected', 'DID_NOT_FINISH'],
    [4, 'rejected', 'MALFORMED_REPLAY'],
  ]);
});

test('ranking verifier leaves entries pending when the update fails', async (t) => {
  const stateDir = temporaryDir(t, 'sifuture-verifier-state-');
  const worker = workerWith([pendingItem(11, 'unreachable-version', match)]);
  const notices: string[] = [];

  const code = await runVerifier({
    rankingUrl: 'https://worker.example',
    token: 't',
    stateDir,
    fetchImpl: makeFakeFetch(worker),
    getLocalVersion: () => 'still-old',
    updateRepo: () => ({ ok: false, error: 'git pull failed' }),
    loadEngine: async () => replay,
    notify: (title, body) => { notices.push(`${title}: ${body}`); },
    printError: () => undefined,
  });

  assert.equal(code, 0);
  assert.deepEqual(worker.verdicts, []);
  assert.equal(notices.length, 1);
  assert.equal(existsSync(path.join(stateDir, 'rejected', '11.json.gz')), false);
});

test('ranking verifier that pulls new code judges only on the next run, without waiting for retired versions', async (t) => {
  const stateDir = temporaryDir(t, 'sifuture-verifier-state-');
  const published = temporaryDir(t, 'sifuture-verifier-published-');
  const clone = path.join(temporaryDir(t, 'sifuture-verifier-clone-'), 'repo');
  git(published, 'init', '-q', '-b', 'main');
  commitVersion(published, 'old-version');
  git(published, 'clone', '-q', published, clone);
  commitVersion(published, 'new-version');
  const worker = workerWith([pendingItem(20, 'retired-version', match), pendingItem(21, 'new-version', match)]);
  const enginesLoaded: string[] = [];
  const notices: string[] = [];
  const run = (): Promise<number> => runVerifier({
    rankingUrl: 'https://worker.example',
    token: 't',
    stateDir,
    repoDir: clone,
    fetchImpl: makeFakeFetch(worker),
    getLocalVersion: (repoDir) => readFileSync(path.join(repoDir, 'version'), 'utf8'),
    loadEngine: async (version) => {
      enginesLoaded.push(version);
      return replay;
    },
    notify: (title, body) => { notices.push(`${title}: ${body}`); },
    print: () => undefined,
  });

  assert.equal(await run(), 0);
  assert.equal(readFileSync(path.join(clone, 'version'), 'utf8'), 'new-version');
  assert.deepEqual(enginesLoaded, []);
  assert.deepEqual(worker.verdicts, []);
  assert.deepEqual(notices, []);

  assert.equal(await run(), 0);
  assert.deepEqual(worker.verdicts, [{ entryId: 21, verdict: 'valid' }]);
  assert.deepEqual(enginesLoaded, ['new-version']);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /pending retired-version/);
});

test('ranking verifier rebuilds a saved engine that does not load', async (t) => {
  const stateDir = temporaryDir(t, 'sifuture-verifier-state-');
  const savedEngine = path.join(stateDir, 'engine', 'current-version');
  mkdirSync(savedEngine, { recursive: true });
  writeFileSync(path.join(savedEngine, 'Default.mjs'), 'export { sifuture_game_Screen };\n');
  writeFileSync(path.join(savedEngine, 'leftover.mjs'), '');
  const worker = workerWith([pendingItem(30, 'current-version', match)]);
  const errors: string[] = [];

  const code = await runVerifier({
    rankingUrl: 'https://worker.example',
    token: 't',
    stateDir,
    fetchImpl: makeFakeFetch(worker),
    getLocalVersion: () => 'current-version',
    buildEngine: ({ output }) => {
      cpSync(engineDir, output, { recursive: true });
      return 0;
    },
    notify: () => undefined,
    print: () => undefined,
    printError: (line) => { errors.push(line); },
  });

  assert.deepEqual(worker.verdicts, [{ entryId: 30, verdict: 'valid' }]);
  assert.equal(code, 0);
  assert.equal(existsSync(path.join(savedEngine, 'leftover.mjs')), false);
  assert.match(errors.join('\n'), /saved replay engine.*sifuture_game_Screen/);
});

test('ranking verifier returns non-zero on unauthorized worker response without archiving', async (t) => {
  const stateDir = makeTempDir('sifuture-verifier-auth-');
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const worker = workerWith([], { pendingStatus: 401 });
  const errors: string[] = [];

  const code = await runVerifier({
    rankingUrl: 'http://127.0.0.1:8787',
    token: 'wrong',
    stateDir,
    fetchImpl: makeFakeFetch(worker),
    printError: (line) => { errors.push(line); },
  });

  assert.equal(code, 1);
  assert.ok(errors.some((line) => line.includes('401')));
  assert.deepEqual(readAuditLog(stateDir), []);
});

test('archive rotation enforces rejected file count, rejected byte limit and verified byte limit while keeping audit.jsonl', (t) => {
  const stateDir = makeTempDir('sifuture-archive-rotate-');
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));

  const baseRecord: Omit<ArchivedRecord, 'entryId' | 'sessionId'> = {
    verdict: 'rejected',
    seed: 1,
    rulesVersion: 'v1',
    name: 'ROT',
    submittedAt: 1000,
    verifiedAt: 2000,
    reason: 'SCORE_MISMATCH',
    declaredScore: 500,
    computedScore: 100,
    declaredSteps: 10,
    simulatedSteps: 10,
    finalScreen: 'Result',
    finalLives: 0,
    inputs: { steps: 10, events: Array.from({ length: 100 }, (_, index) => index + 0.25) },
  };

  for (let id = 1; id <= 4; id += 1) {
    archiveRecord(
      stateDir,
      { ...baseRecord, entryId: id, sessionId: `r-${id}` },
      { maxRejectedFiles: 2, maxRejectedBytes: 50 * 1024 * 1024, maxVerifiedBytes: 200 * 1024 * 1024 },
    );
    const file = path.join(stateDir, 'rejected', `${id}.json.gz`);
    const stamp = new Date(1_700_000_000_000 + id * 10_000);
    utimesSync(file, stamp, stamp);
  }
  const rejectedFiles = readdirSync(path.join(stateDir, 'rejected')).sort();
  assert.deepEqual(rejectedFiles, ['3.json.gz', '4.json.gz']);

  const verifiedDir = path.join(stateDir, 'verified');
  archiveRecord(
    stateDir,
    { ...baseRecord, verdict: 'verified', reason: undefined, entryId: 20, sessionId: 'v-20' },
    { maxRejectedFiles: 200, maxRejectedBytes: 50 * 1024 * 1024, maxVerifiedBytes: 1 },
  );
  writeFileSync(path.join(verifiedDir, 'stale.json.gz'), Buffer.alloc(1024, 1));
  archiveRecord(
    stateDir,
    { ...baseRecord, verdict: 'verified', reason: undefined, entryId: 21, sessionId: 'v-21' },
    { maxRejectedFiles: 200, maxRejectedBytes: 50 * 1024 * 1024, maxVerifiedBytes: 300 },
  );
  assert.equal(readdirSync(verifiedDir).includes('stale.json.gz'), false);

  const audit = readAuditLog(stateDir);
  assert.equal(audit.length, 6);
  assert.deepEqual(audit.map((entry) => entry.entryId), [1, 2, 3, 4, 20, 21]);
});
