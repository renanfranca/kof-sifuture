#!/usr/bin/env node
import { existsSync, readFileSync, rmSync } from 'node:fs';

import { answer, readHookPayload, sessionId } from '../../scripts/hook-io.mjs';
import { ledgerFile } from '../../scripts/ledger-path.mjs';
import { sensorArguments } from '../../scripts/sensor-arguments.mjs';
import { agentTierFires } from '../../scripts/sensor-tier.mjs';

if (!agentTierFires()) {
  answer({});
  process.exit(0);
}

const { root } = sensorArguments();
const payload = await readHookPayload();
const pending = ledgerFile(root, sessionId(payload), '.pending-sensor.txt');

if (!existsSync(pending)) {
  answer({});
  process.exit(0);
}

const report = readFileSync(pending, 'utf8').trim();
rmSync(pending, { force: true });

if (!report) {
  answer({});
  process.exit(0);
}

answer({
  injectSteps: [
    {
      systemMessage: {
        systemMessage: `The cheap sensors flagged files modified by the last command. Fix these findings before you go on:\n\n${report}`,
      },
    },
  ],
});
