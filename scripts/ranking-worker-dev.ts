import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';

import { rulesVersion } from './rules-version.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const WORKER = path.join(ROOT, 'ranking-worker');
const WRANGLER = path.join(WORKER, 'node_modules/wrangler/bin/wrangler.js');
const DEFAULT_STORAGE = path.join(ROOT, '.agent/tmp/ranking-d1');
const DEFAULT_SECRETS = path.join(ROOT, '.agent/tmp/ranking-local-secrets.json');

export type LocalSecrets = {
  SESSION_SECRET: string;
  VERIFIER_TOKEN: string;
};

export type WorkerDevOptions = {
  root?: string;
  workerDir?: string;
  wrangler?: string;
  storage?: string;
  secretsPath?: string;
  port?: number;
  env?: NodeJS.ProcessEnv;
};

export function loadLocalSecrets(secretsPath: string, env: NodeJS.ProcessEnv = process.env): LocalSecrets {
  const fromEnvSession = env.SESSION_SECRET;
  const fromEnvVerifier = env.VERIFIER_TOKEN;
  if (fromEnvSession && fromEnvVerifier) {
    return { SESSION_SECRET: fromEnvSession, VERIFIER_TOKEN: fromEnvVerifier };
  }
  let saved: Partial<LocalSecrets> = {};
  if (existsSync(secretsPath)) {
    saved = JSON.parse(readFileSync(secretsPath, 'utf8')) as Partial<LocalSecrets>;
  }
  const next: LocalSecrets = {
    SESSION_SECRET: fromEnvSession || saved.SESSION_SECRET || randomBytes(32).toString('hex'),
    VERIFIER_TOKEN: fromEnvVerifier || saved.VERIFIER_TOKEN || randomBytes(32).toString('hex'),
  };
  if (next.SESSION_SECRET !== saved.SESSION_SECRET || next.VERIFIER_TOKEN !== saved.VERIFIER_TOKEN) {
    mkdirSync(path.dirname(secretsPath), { recursive: true });
    writeFileSync(secretsPath, JSON.stringify(next, null, 2), { mode: 0o600 });
  }
  return next;
}

export function wranglerDevArgs(
  wrangler: string,
  storage: string,
  port: number,
  version: string,
  secrets: LocalSecrets,
): string[] {
  return [
    wrangler,
    'dev',
    '--ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--persist-to',
    storage,
    '--var',
    `RULES_VERSION:${version}`,
    '--var',
    `SESSION_SECRET:${secrets.SESSION_SECRET}`,
    '--var',
    `VERIFIER_TOKEN:${secrets.VERIFIER_TOKEN}`,
  ];
}

function forwardSignal(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill(signal);
}

export async function runWorkerDev(options: WorkerDevOptions = {}): Promise<number> {
  const root = options.root ?? ROOT;
  const workerDir = options.workerDir ?? path.join(root, 'ranking-worker');
  const wrangler = options.wrangler ?? WRANGLER;
  const storage = options.storage ?? DEFAULT_STORAGE;
  const secretsPath = options.secretsPath ?? DEFAULT_SECRETS;
  const port = options.port ?? 8787;
  const env = options.env ?? process.env;

  const migration = spawnSync(
    process.execPath,
    [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', storage],
    { cwd: workerDir, stdio: 'inherit', env: { ...env, CI: 'true' } },
  );
  if (migration.status !== 0) return migration.status ?? 1;

  const version = rulesVersion(root);
  const secrets = loadLocalSecrets(secretsPath, env);
  const args = wranglerDevArgs(wrangler, storage, port, version, secrets);
  const child = spawn(process.execPath, args, { cwd: workerDir, stdio: 'inherit', env });
  const onInt = () => forwardSignal(child, 'SIGINT');
  const onTerm = () => forwardSignal(child, 'SIGTERM');
  process.once('SIGINT', onInt);
  process.once('SIGTERM', onTerm);
  try {
    const [code] = await once(child, 'close');
    return typeof code === 'number' ? code : 1;
  } finally {
    process.removeListener('SIGINT', onInt);
    process.removeListener('SIGTERM', onTerm);
  }
}

if (import.meta.main) {
  process.exitCode = await runWorkerDev();
}
