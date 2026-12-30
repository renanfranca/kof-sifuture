#!/usr/bin/env node
import { appendFileSync, mkdirSync } from 'node:fs';

import { enterOwnCpuGroup } from './cpu-group.ts';
import { answer, readHookPayload } from './hook-io.mjs';
import { ledgerFile, ledgerRoot } from './ledger-path.mjs';
import { sensorArguments } from './sensor-arguments.mjs';
import { stamp } from './sensor-liveness.mjs';
import { agentTierFires } from './sensor-tier.mjs';
import { stopAnswer } from './stop-response.mjs';
import { keptOrRun } from './stop-reuse.mjs';
import { requestedScope, verdictFor } from './stop-verdict.mjs';

const DISABLED = 'sensors: SENSORS=git turns the agent tier off, so the Stop sensors did not run. `npm run check` still runs them.\n';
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

function keep(root, payload, { verdict, reused }, response, startedAt) {
  const took = ((performance.now() - startedAt) / 1000).toFixed(1);
  const said = `stop_hook_active=${Boolean(payload.stop_hook_active)} answer=${response.decision ?? 'continue'} verdict=${reused ? 'reused' : 'ran'} took=${took}s`;
  const entry = `${new Date().toISOString()} ${said}\n${verdict.report.trim()}\n\n`;
  try {
    mkdirSync(ledgerRoot(root), { recursive: true });
    appendFileSync(ledgerFile(root, payload.session_id, '.stop.log'), entry);
  } catch {
    return;
  }
}

if (!agentTierFires()) {
  process.stderr.write(DISABLED);
} else {
  enterOwnCpuGroup();
  const startedAt = performance.now();
  const { root } = sensorArguments();
  const payload = await readHookPayload();
  const scope = requestedScope(root, payload.session_id);
  const outcome = verdictOn(root, payload.session_id, scope);
  const { verdict } = outcome;
  const response = stopAnswer(root, payload, verdict, scope);

  keep(root, payload, outcome, response, startedAt);
  stamp(root, 'Stop');
  if (!response.decision) process.stderr.write(`${verdict.report}\n`);
  answer(response);
}
