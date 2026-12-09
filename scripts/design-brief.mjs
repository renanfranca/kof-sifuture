#!/usr/bin/env node
import { currentRequest } from './design-request.mjs';
import { sensorArguments } from './sensor-arguments.mjs';

function listed(files) {
  return files.length === 0 ? '  (none)' : files.map((file) => `  ${file}`).join('\n');
}

function brief(request) {
  return [
    `DESIGN REVIEW · session ${request.session ?? 'unidentified'}`,
    request.at ? `Asked for at ${request.at}` : 'Not asked for by a hook; scope taken from git.',
    '',
    'Source changed this session, every one of these must appear in `files`:',
    listed(request.source),
    '',
    'Prose changed this session, context for questions 10 to 12:',
    listed(request.prose),
    '',
    'The twelve questions and how to judge a candidate: .agents/skills/design-sensor/SKILL.md',
    'Record the review with: npm run design:review -- -   (JSON on stdin)',
    '',
  ].join('\n');
}

process.stdout.write(brief(currentRequest(sensorArguments().root)));
