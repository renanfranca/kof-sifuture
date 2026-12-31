import { appendFileSync, mkdirSync } from 'node:fs';

import { sessionId } from './hook-io.mjs';
import { ledgerFile, ledgerRoot } from './ledger-path.mjs';
import { stopAnswer } from './stop-response.mjs';
import { keptOrRun } from './stop-reuse.mjs';
import { requestedScope, verdictFor } from './stop-verdict.mjs';

export const DISABLED = 'sensors: SENSORS=git turns the agent tier off, so the Stop sensors did not run. `npm run check` still runs them.\n';

const SKIPPED = { passed: true, outcome: 'skip', report: 'STOP SENSORS: SKIP (nothing changed in this session)', findings: [] };

function unavailable(error) {
  const report = `STOP SENSORS: UNAVAILABLE\n\n${String(error?.stack ?? error)}\nA sensor that could not run has not passed.`;
  return { passed: false, outcome: 'unavailable', report, findings: [{ rule: 'unavailable', where: String(error?.message ?? error) }] };
}

function verdictOn(root, session, scope) {
  if (scope.length === 0) return { verdict: SKIPPED, reused: false };

  try {
    return keptOrRun(root, session, scope, () => verdictFor(root, scope));
  } catch (error) {
    return { verdict: unavailable(error), reused: false };
  }
}

export function keepLog(root, session, header, verdict) {
  const entry = `${new Date().toISOString()} ${header}\n${verdict.report.trim()}\n\n`;
  try {
    mkdirSync(ledgerRoot(root), { recursive: true });
    appendFileSync(ledgerFile(root, session, '.stop.log'), entry);
  } catch {
    return;
  }
}

export function evaluateStop(root, payload) {
  const session = sessionId(payload);
  const scope = requestedScope(root, session);
  const outcome = verdictOn(root, session, scope);
  const response = stopAnswer(root, payload, outcome.verdict, scope);
  return { session, scope, outcome, response };
}
