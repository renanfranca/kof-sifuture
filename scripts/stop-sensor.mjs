#!/usr/bin/env node
import { enterOwnCpuGroup } from './cpu-group.ts';
import { answer, readHookPayload } from './hook-io.mjs';
import { sensorArguments } from './sensor-arguments.mjs';
import { stamp, stampAgent } from './sensor-liveness.mjs';
import { agentTierFires } from './sensor-tier.mjs';
import { DISABLED, evaluateStop, keepLog } from './stop-run.mjs';

if (!agentTierFires()) {
  process.stderr.write(DISABLED);
} else {
  enterOwnCpuGroup();
  const startedAt = performance.now();
  const { root, agent } = sensorArguments();
  const payload = await readHookPayload();
  const { session, outcome, response } = evaluateStop(root, payload);
  const took = ((performance.now() - startedAt) / 1000).toFixed(1);
  const header = `stop_hook_active=${Boolean(payload.stop_hook_active)} answer=${response.decision ?? 'continue'} verdict=${outcome.reused ? 'reused' : 'ran'} took=${took}s`;

  keepLog(root, session, header, outcome.verdict);
  stamp(root, 'Stop');
  stampAgent(root, agent);
  if (!response.decision) process.stderr.write(`${outcome.verdict.report}\n`);
  answer(response);
}
