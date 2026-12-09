import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { ledgerFile, ledgerRoot } from './ledger-path.mjs';

const NOTHING_YET = { blocks: 0, reviewed: [], review: null };

function entryPath(root, session) {
  return ledgerFile(root, session, '.design.json');
}

export function designLedger(root, session) {
  try {
    const file = entryPath(root, session);
    return existsSync(file) ? { ...NOTHING_YET, ...JSON.parse(readFileSync(file, 'utf8')) } : NOTHING_YET;
  } catch {
    return NOTHING_YET;
  }
}

function save(root, session, entry) {
  try {
    mkdirSync(ledgerRoot(root), { recursive: true });
    writeFileSync(entryPath(root, session), JSON.stringify(entry));
  } catch {
    return;
  }
}

export function noteBlock(root, session) {
  const entry = designLedger(root, session);
  save(root, session, { ...entry, blocks: entry.blocks + 1 });
}

export function recordReview(root, session, files, review) {
  const entry = designLedger(root, session);
  save(root, session, { blocks: 0, reviewed: [...new Set([...entry.reviewed, ...files])].sort(), review });
}
