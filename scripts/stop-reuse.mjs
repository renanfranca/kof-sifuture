import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { ledgerFile, ledgerRoot } from './ledger-path.mjs';
import { worktreeChanges } from './worktree-watch.mjs';

const sha256 = (content) => createHash('sha256').update(content).digest('hex');

function head(root) {
  return spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout?.trim() ?? '';
}

function contentOf(root, file) {
  try {
    return sha256(readFileSync(path.join(root, file)));
  } catch {
    return 'deleted';
  }
}

function stateKey(root, scope) {
  const changed = worktreeChanges(root).map((file) => [file, contentOf(root, file)]);
  return sha256(JSON.stringify({ head: head(root), scope: [...scope].sort(), changed }));
}

const keptPath = (root, session) => ledgerFile(root, session, '.verdict.json');

function keptFor(root, session) {
  try {
    return JSON.parse(readFileSync(keptPath(root, session), 'utf8'));
  } catch {
    return null;
  }
}

function keep(root, session, entry) {
  try {
    mkdirSync(ledgerRoot(root), { recursive: true });
    writeFileSync(keptPath(root, session), JSON.stringify(entry));
  } catch {
    return;
  }
}

function reused({ at, verdict }) {
  const said = `Reused the passing verdict of ${at}: HEAD and every changed file are as they were then.`;
  return { ...verdict, report: `${verdict.report.trim()}\n\n${said}` };
}

export function keptOrRun(root, session, scope, run) {
  const key = stateKey(root, scope);
  const earlier = keptFor(root, session);
  if (earlier?.key === key && earlier.verdict?.passed === true) return { verdict: reused(earlier), reused: true };

  const verdict = run();
  if (verdict.passed) keep(root, session, { key, at: new Date().toISOString(), verdict });
  return { verdict, reused: false };
}
