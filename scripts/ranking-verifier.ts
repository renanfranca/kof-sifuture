import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { enterOwnCpuGroup } from './cpu-group.ts';
import { buildReplayModule } from './kof-project.ts';
import {
  archiveRecord,
  defaultStateDir,
  type ArchiveLimits,
  type ArchivedRecord,
  type RejectionReason,
} from './ranking-archive.ts';
import { rulesVersion } from './rules-version.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const USAGE = 'usage: ranking-verifier.ts --ranking-url URL --token TOKEN [--state-dir DIR] [--repo-dir DIR] [--kof PATH] [--no-auto-update]';

export type PendingReplay = {
  entryId: number;
  sessionId: string;
  seed: number;
  rulesVersion: string;
  name: string;
  declaredScore: number;
  steps: number;
  inputsJson: string;
  createdAt: number;
};

export type ReplayResult = {
  verdict: { kofName: string };
  computedScore: number;
  simulatedSteps: number;
  finalScreen?: unknown;
  finalLives?: number;
};

export type ReplayModule = {
  Game: new () => { start(seed: number): void; step(): void; phase: unknown; steps: number; score: number };
  ReplayRecorder: new () => { start(): void; beforeStep(game: unknown): void; afterStep(game: unknown): void; encode(game: unknown): string };
  MatchPhase: { Play: unknown; Result: unknown };
  verifyReplay(seed: number, declaredScore: number, payloadJson: string): ReplayResult;
};

export type UpdateResult = { ok: true; changed: boolean } | { ok: false; error: string };

export type VerifierOptions = {
  rankingUrl: string;
  token: string;
  stateDir?: string;
  repoDir?: string;
  kof?: string;
  autoUpdate?: boolean;
  fetchImpl?: typeof fetch;
  getLocalVersion?: (repoDir: string) => string;
  updateRepo?: (repoDir: string) => UpdateResult;
  buildEngine?: (params: { output: string; root: string; kof?: string }) => number;
  loadEngine?: (version: string, stateDir: string, repoDir: string, kof?: string) => Promise<ReplayModule>;
  notify?: (title: string, body: string) => void;
  now?: () => number;
  archiveLimits?: ArchiveLimits;
  print?: (line: string) => void;
  printError?: (line: string) => void;
};

function baseEndpoint(rankingUrl: string): string {
  const trimmed = rankingUrl.replace(/\/+$/, '');
  return trimmed.endsWith('/ranking') ? trimmed.slice(0, -'/ranking'.length) : trimmed;
}

function sendDesktopNotification(title: string, body: string): void {
  spawnSync('notify-send', [title, body], { stdio: 'ignore' });
}

function currentCommit(repoDir: string): string {
  return spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repoDir, encoding: 'utf8' }).stdout;
}

function gitPullFastForward(repoDir: string): UpdateResult {
  const before = currentCommit(repoDir);
  const fetched = spawnSync('git', ['fetch', 'origin', 'main'], { cwd: repoDir, encoding: 'utf8' });
  if (fetched.status !== 0) {
    return { ok: false, error: (fetched.stderr || fetched.stdout || 'git fetch failed').trim() };
  }
  const pulled = spawnSync('git', ['pull', '--ff-only', 'origin', 'main'], { cwd: repoDir, encoding: 'utf8' });
  if (pulled.status !== 0) {
    return { ok: false, error: (pulled.stderr || pulled.stdout || 'git pull failed').trim() };
  }
  return { ok: true, changed: currentCommit(repoDir) !== before };
}

type EngineSource = {
  engineDir: string;
  build: () => number;
  printError: (line: string) => void;
};

async function importEngine(engineDir: string, origin: 'saved' | 'built'): Promise<ReplayModule> {
  const entry = pathToFileURL(path.join(engineDir, 'Default.mjs'));
  entry.searchParams.set('origin', origin);
  return (await import(entry.href)) as ReplayModule;
}

async function savedOrBuiltEngine({ engineDir, build, printError }: EngineSource): Promise<ReplayModule> {
  if (existsSync(path.join(engineDir, 'Default.mjs'))) {
    try {
      return await importEngine(engineDir, 'saved');
    } catch (error) {
      printError(`error: saved replay engine did not load and will be rebuilt: ${(error as Error).message}`);
      rmSync(engineDir, { recursive: true, force: true });
    }
  }
  const status = build();
  if (status !== 0) throw new Error(`replay module build failed with exit ${status}`);
  return importEngine(engineDir, 'built');
}

function screenName(screen: unknown): string {
  if (typeof screen === 'object' && screen !== null && 'kofName' in screen) {
    return String((screen as { kofName: unknown }).kofName);
  }
  return String(screen ?? 'Unknown');
}

function reasonFromVerdict(verdictName: string): RejectionReason | undefined {
  if (verdictName === 'Valid') return undefined;
  if (verdictName === 'ScoreMismatch') return 'SCORE_MISMATCH';
  if (verdictName === 'DidNotFinish') return 'DID_NOT_FINISH';
  return 'MALFORMED_REPLAY';
}

function parsedInputs(inputsJson: string): unknown {
  try {
    return JSON.parse(inputsJson) as unknown;
  } catch {
    return inputsJson;
  }
}

function buildRecord(
  item: PendingReplay,
  result: ReplayResult,
  reason: RejectionReason | undefined,
  verifiedAt: number,
): ArchivedRecord {
  const record: ArchivedRecord = {
    verdict: reason === undefined ? 'verified' : 'rejected',
    entryId: item.entryId,
    sessionId: item.sessionId,
    seed: item.seed,
    rulesVersion: item.rulesVersion,
    name: item.name,
    submittedAt: item.createdAt,
    verifiedAt,
    declaredScore: item.declaredScore,
    computedScore: result.computedScore,
    declaredSteps: item.steps,
    simulatedSteps: result.simulatedSteps,
    finalScreen: screenName(result.finalScreen),
    finalLives: result.finalLives ?? 0,
    inputs: parsedInputs(item.inputsJson),
  };
  if (reason !== undefined) record.reason = reason;
  return record;
}

export async function runVerifier(options: VerifierOptions): Promise<number> {
  const stateDir = options.stateDir ?? defaultStateDir();
  const repoDir = options.repoDir ?? ROOT;
  const autoUpdate = options.autoUpdate ?? true;
  const fetchImpl = options.fetchImpl ?? fetch;
  const getLocalVersion = options.getLocalVersion ?? rulesVersion;
  const updateRepo = options.updateRepo ?? gitPullFastForward;
  const buildEngine = options.buildEngine ?? buildReplayModule;
  const notify = options.notify ?? sendDesktopNotification;
  const now = options.now ?? Date.now;
  const print = options.print ?? ((line) => { process.stdout.write(`${line}\n`); });
  const printError = options.printError ?? ((line) => { process.stderr.write(`${line}\n`); });
  const loadEngine = options.loadEngine ?? ((version, dir, root, kof) => {
    const engineDir = path.join(dir, 'engine', version);
    return savedOrBuiltEngine({ engineDir, build: () => buildEngine({ output: engineDir, root, kof }), printError });
  });

  const base = baseEndpoint(options.rankingUrl);
  const authHeaders = { Authorization: `Bearer ${options.token}` };

  let pendingResponse: Response;
  try {
    pendingResponse = await fetchImpl(`${base}/ranking/pending`, { headers: authHeaders });
  } catch (error) {
    printError(`error: failed to fetch pending replays: ${(error as Error).message}`);
    return 1;
  }
  if (!pendingResponse.ok) {
    printError(`error: pending endpoint returned HTTP ${pendingResponse.status}`);
    return 1;
  }
  const pending = (await pendingResponse.json()) as PendingReplay[];
  if (pending.length === 0) return 0;

  const localVersion = getLocalVersion(repoDir);
  let attemptedUpdate = false;
  let notifiedMismatch = false;
  let engine: ReplayModule | undefined;
  let hadError = false;

  for (const item of pending) {
    if (item.rulesVersion !== localVersion) {
      if (autoUpdate && !attemptedUpdate) {
        attemptedUpdate = true;
        const updated = updateRepo(repoDir);
        if (!updated.ok) {
          printError(`error: auto-update failed: ${updated.error}`);
        } else if (updated.changed) {
          print('Repository updated. Remaining entries wait for the next run.');
          return hadError ? 1 : 0;
        }
      }
      if (!notifiedMismatch) {
        notifiedMismatch = true;
        notify('SiFuture Ranking', `rulesVersion mismatch: local ${localVersion}, pending ${item.rulesVersion}. Entry left pending.`);
      }
      continue;
    }

    if (engine === undefined) {
      try {
        engine = await loadEngine(localVersion, stateDir, repoDir, options.kof);
      } catch (error) {
        printError(`error: failed to load replay engine: ${(error as Error).message}`);
        notify('SiFuture Ranking', 'Failed to build or load replay verification engine.');
        return 1;
      }
    }

    const result = engine.verifyReplay(item.seed, item.declaredScore, item.inputsJson);
    const reason = reasonFromVerdict(result.verdict.kofName);
    const workerVerdict = reason === undefined ? 'valid' : 'invalid';

    let verdictResponse: Response;
    try {
      verdictResponse = await fetchImpl(`${base}/ranking/verdict`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId: item.entryId, verdict: workerVerdict }),
      });
    } catch (error) {
      printError(`error: failed to submit verdict for ${item.entryId}: ${(error as Error).message}`);
      hadError = true;
      continue;
    }
    if (!verdictResponse.ok) {
      printError(`error: verdict endpoint returned HTTP ${verdictResponse.status} for entry ${item.entryId}`);
      hadError = true;
      continue;
    }

    const record = buildRecord(item, result, reason, now());
    archiveRecord(stateDir, record, options.archiveLimits);
    if (reason !== undefined) {
      notify('SiFuture Ranking', `Removed invalid entry #${item.entryId} (${item.name}): ${reason}`);
      print(`Rejected #${item.entryId} (${item.name}): ${reason}`);
    } else {
      print(`Verified #${item.entryId} (${item.name})`);
    }
  }

  return hadError ? 1 : 0;
}

function parseCli(argv: string[]): VerifierOptions | undefined {
  try {
    const { values } = parseArgs({
      args: argv,
      options: {
        'ranking-url': { type: 'string' },
        token: { type: 'string' },
        'state-dir': { type: 'string' },
        'repo-dir': { type: 'string' },
        kof: { type: 'string' },
        'no-auto-update': { type: 'boolean' },
      },
    });
    const rankingUrl = values['ranking-url'] || process.env.RANKING_URL;
    const token = values.token || process.env.VERIFIER_TOKEN;
    if (!rankingUrl || !token) return undefined;
    return {
      rankingUrl,
      token,
      stateDir: values['state-dir'] || process.env.RANKING_STATE_DIR || undefined,
      repoDir: values['repo-dir'] || process.env.RANKING_VERIFIER_REPO || undefined,
      kof: values.kof || process.env.KOF || undefined,
      autoUpdate: !values['no-auto-update'],
    };
  } catch {
    return undefined;
  }
}

if (import.meta.main) {
  enterOwnCpuGroup();
  const options = parseCli(process.argv.slice(2));
  if (options === undefined) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    process.exitCode = await runVerifier(options);
  }
}
