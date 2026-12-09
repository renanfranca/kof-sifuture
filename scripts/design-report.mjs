#!/usr/bin/env node
import { readFileSync } from 'node:fs';

import { latestReport } from './design-store.mjs';
import { sensorArguments } from './sensor-arguments.mjs';

const kept = latestReport(sensorArguments().root);

if (kept === null) {
  process.stdout.write('No design review yet. Run `npm run design:scope`, then `npm run design:review -- -`.\n');
  process.exitCode = 1;
} else {
  process.stdout.write(`${kept}\n\n${readFileSync(kept, 'utf8')}`);
}
