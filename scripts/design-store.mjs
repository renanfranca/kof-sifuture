import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { safeSessionName } from './ledger-path.mjs';

function reportRoot(root) {
  return path.join(root, '.sensors', 'design');
}

export function keepReport(root, session, text) {
  const kept = path.join(reportRoot(root), `${safeSessionName(session)}.md`);
  mkdirSync(reportRoot(root), { recursive: true });
  writeFileSync(kept, text);
  return kept;
}

export function latestReport(root) {
  if (!existsSync(reportRoot(root))) return null;

  const kept = readdirSync(reportRoot(root))
    .filter((name) => name.endsWith('.md'))
    .map((name) => path.join(reportRoot(root), name))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return kept[0] ?? null;
}
