#!/usr/bin/env node
import { enterOwnCpuGroup } from '../../scripts/cpu-group.ts';
import { answer, readHookPayload } from '../../scripts/hook-io.mjs';
import { sensorArguments } from '../../scripts/sensor-arguments.mjs';
import { stamp, stampAgent } from '../../scripts/sensor-liveness.mjs';
import { agentTierFires } from '../../scripts/sensor-tier.mjs';
import { toAntigravityDecision } from '../../scripts/stop-response.mjs';
import { DISABLED, evaluateStop, keepLog } from '../../scripts/stop-run.mjs';

if (!agentTierFires()) {
  process.stderr.write(DISABLED);
  answer({ decision: 'allow' });
  process.exit(0);
}

enterOwnCpuGroup();
const startedAt = performance.now();
const { root, agent } = sensorArguments();
const payload = await readHookPayload();

if ((payload.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') || payload.fullyIdle === false) {
  answer({ decision: 'allow' });
  process.exit(0);
}

const { session, outcome, response: raw } = evaluateStop(root, payload);
const response = toAntigravityDecision(raw);
const took = ((performance.now() - startedAt) / 1000).toFixed(1);
const header = `terminationReason=${payload.terminationReason ?? 'none'} fullyIdle=${payload.fullyIdle ?? 'unknown'} continuationActive=${Boolean(payload.continuationActive)} answer=${response.decision} verdict=${outcome.reused ? 'reused' : 'ran'} took=${took}s`;

keepLog(root, session, header, outcome.verdict);
stamp(root, 'Stop');
stampAgent(root, agent ?? 'antigravity');
if (response.decision !== 'continue') process.stderr.write(`${raw.systemMessage ?? outcome.verdict.report}\n`);
answer(response);
