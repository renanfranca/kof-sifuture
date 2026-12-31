import { designDue } from './design-due.mjs';
import { sessionId } from './hook-io.mjs';
import { shouldPushBack } from './stop-continuation.mjs';

const OUTPUT_LIMIT = 6_000;

function head(report) {
  const text = report.trim();
  if (text.length <= OUTPUT_LIMIT) return text;

  return `${text.slice(0, OUTPUT_LIMIT)}\n\n… truncated. Run \`npm run check\` for the rest.`;
}

function failureMessage(report) {
  return [
    'The Stop sensors are not satisfied by the files this session changed.',
    'Fix the findings below, then try to finish again.',
    '',
    head(report),
  ].join('\n');
}

export function stopResponse(verdict, pushBack) {
  if (verdict.passed) return { continue: true, systemMessage: verdict.report.trim() };

  const message = failureMessage(verdict.report);
  if (pushBack) return { decision: 'block', reason: message };

  return { continue: true, systemMessage: `The Stop sensors still have findings; this session will not be pushed back again for them.\n\n${message}` };
}

function withDesign(root, payload, verdict, scope, answer) {
  const design = designDue(root, sessionId(payload), scope, verdict.passed, new Date().toISOString());
  if (design.fires) return { decision: 'block', reason: `${design.reason}\n\n${verdict.report.trim()}` };
  if (!design.note) return answer;

  return { ...answer, systemMessage: [answer.systemMessage, design.note].filter(Boolean).join('\n\n') };
}

export function stopAnswer(root, payload, verdict, scope = []) {
  const pushBack = !verdict.passed && shouldPushBack(root, sessionId(payload), verdict.findings);
  const answer = stopResponse(verdict, pushBack);
  if (answer.decision) return answer;

  return withDesign(root, payload, verdict, scope, answer);
}

export function toAntigravityDecision(response) {
  if (response.decision === 'block') return { decision: 'continue', reason: response.reason };
  return { decision: 'allow' };
}
