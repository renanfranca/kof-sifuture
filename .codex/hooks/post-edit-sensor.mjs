#!/usr/bin/env node
import { inspect } from '../../scripts/edit-sensors.mjs';
import { answer, readHookPayload, sessionId } from '../../scripts/hook-io.mjs';
import { sensorArguments } from '../../scripts/sensor-arguments.mjs';
import { stamp, stampAgent } from '../../scripts/sensor-liveness.mjs';
import { agentTierFires } from '../../scripts/sensor-tier.mjs';
import { record } from '../../scripts/session-ledger.mjs';
import { changedSinceLastLook } from '../../scripts/worktree-watch.mjs';

const FAILED_CALL = 'PostToolUseFailure';

const FIX = 'The cheap sensors flagged the files it changed. Fix these findings before you go on:';
const RAN = `The command ran and its changes are on disk; do not run it again.\n${FIX}\n`;
const FAILED = `The command failed, but its changes are on disk.\n${FIX}\n`;

function findingsAnswer(event, report) {
  if (event !== FAILED_CALL) return { decision: 'block', reason: `${RAN}${report}` };

  return { hookSpecificOutput: { hookEventName: FAILED_CALL, additionalContext: `${FAILED}${report}` } };
}

if (agentTierFires()) {
  const { root, agent } = sensorArguments();
  const payload = await readHookPayload();
  const session = sessionId(payload);
  stamp(root, 'PostToolUse');
  stampAgent(root, agent);

  const changed = changedSinceLastLook(root, session);
  record(root, session, changed);

  const verdict = inspect(root, changed);
  if (verdict && !verdict.passed) answer(findingsAnswer(payload.hook_event_name, verdict.report));
}
