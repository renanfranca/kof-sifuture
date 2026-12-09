import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { reviewScope } from './design-scope.mjs';
import { ledgerRoot } from './ledger-path.mjs';
import { worktreeChanges } from './worktree-watch.mjs';

function requestPath(root) {
  return path.join(ledgerRoot(root), '.design-request.json');
}

export function requestReview(root, session, scope, at) {
  try {
    mkdirSync(ledgerRoot(root), { recursive: true });
    writeFileSync(requestPath(root), JSON.stringify({ session, at, ...scope }));
  } catch {
    return;
  }
}

export function answerRequest(root) {
  rmSync(requestPath(root), { force: true });
}

function pendingRequest(root) {
  try {
    const file = requestPath(root);
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
}

export function currentRequest(root) {
  return pendingRequest(root) ?? { session: null, at: null, ...reviewScope(root, worktreeChanges(root)) };
}
