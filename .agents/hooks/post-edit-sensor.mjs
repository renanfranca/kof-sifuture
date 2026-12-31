#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';

import { inspect, scopedFiles } from '../../scripts/edit-sensors.mjs';
import { answer, editedPaths, readHookPayload, sessionId } from '../../scripts/hook-io.mjs';
import { ledgerFile, ledgerRoot } from '../../scripts/ledger-path.mjs';
import { sensorArguments } from '../../scripts/sensor-arguments.mjs';
import { stamp, stampAgent } from '../../scripts/sensor-liveness.mjs';
import { agentTierFires } from '../../scripts/sensor-tier.mjs';
import { record } from '../../scripts/session-ledger.mjs';
import { changedSinceLastLook } from '../../scripts/worktree-watch.mjs';

if (!agentTierFires()) {
  answer({});
  process.exit(0);
}

const { root, agent } = sensorArguments();
const payload = await readHookPayload();
const session = sessionId(payload);

stamp(root, 'PostToolUse');
stampAgent(root, agent ?? 'antigravity');

const changed = [...new Set([...changedSinceLastLook(root, session), ...scopedFiles(root, editedPaths(payload))])];
record(root, session, changed);

const verdict = inspect(root, changed);
if (!verdict || verdict.passed) {
  answer({});
} else if (payload.toolCall?.name === 'run_command') {
  mkdirSync(ledgerRoot(root), { recursive: true });
  writeFileSync(ledgerFile(root, session, '.pending-sensor.txt'), verdict.report);
  answer({});
} else {
  answer({
    overwriteResult: `File updated, but the cheap sensors flagged what changed. Fix these findings before you go on:\n\n${verdict.report}`,
  });
}
