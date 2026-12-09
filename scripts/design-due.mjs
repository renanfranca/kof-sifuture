import { designGate, MOST_REQUESTS, OUTCOMES } from './design-gate.mjs';
import { designLedger, noteBlock } from './design-ledger.mjs';
import { requestReview } from './design-request.mjs';
import { reviewScope } from './design-scope.mjs';
import { pluralize } from './sensor-report.mjs';

const SKILL = '.agents/skills/design-sensor/SKILL.md';

function blockReason(source) {
  return [
    'SENSOR design: DUE (no recorded review covers these files)',
    '',
    'Every sensor passed, and the one sensor that can see design has not looked at the files below.',
    `Review them against the twelve questions in \`${SKILL}\`,`,
    'then record what you found. A review that is not recorded did not happen:',
    '',
    '  npm run design:scope',
    '  npm run design:review -- -   (the review as JSON on stdin)',
    '',
    'The review has this shape; each finding\'s fields are under "The shape the recorder takes" in the skill:',
    '',
    '  {"files": [...every file below], "findings": []}',
    '',
    ...source.map((file) => `  ${file}`),
  ].join('\n');
}

function reviewedNote(review) {
  const said = review.findings === 0 ? 'no findings' : pluralize(review.findings, 'finding');
  return `design: reviewed at ${review.at}, ${said}. npm run design:report`;
}

const ASKED_ENOUGH = `The design review was asked for ${MOST_REQUESTS} times and not recorded, so this turn ends without it. The Stop asks again after a review is recorded.`;

function noteFor(outcome, entry) {
  if (outcome === OUTCOMES.askedEnough) return ASKED_ENOUGH;
  return outcome === OUTCOMES.nothingNew && entry.review ? reviewedNote(entry.review) : null;
}

export function designDue(root, session, scope, sensorsGreen, at) {
  const { source, prose } = reviewScope(root, scope);
  const entry = designLedger(root, session);
  const reviewed = new Set(entry.reviewed);
  const uncovered = source.filter((file) => !reviewed.has(file));
  const outcome = designGate({ sensorsGreen, uncovered, requests: entry.blocks });

  if (outcome !== OUTCOMES.reviewDue) return { fires: false, note: noteFor(outcome, entry) };

  requestReview(root, session, { source: uncovered, prose }, at);
  noteBlock(root, session);
  return { fires: true, reason: blockReason(uncovered) };
}
