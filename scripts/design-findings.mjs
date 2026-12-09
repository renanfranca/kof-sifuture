import { existsSync } from 'node:fs';
import path from 'node:path';

import { charter, questionById } from './design-charter.mjs';
import { pluralize, sensorReport } from './sensor-report.mjs';

export const MOST_FINDINGS = 5;

function capFault(findings) {
  if (findings.length <= MOST_FINDINGS) return null;
  return `${findings.length} findings; the cap is ${MOST_FINDINGS}, so rank them and keep the ${MOST_FINDINGS} that matter`;
}

function coverageFault(reviewed, scope) {
  const seen = new Set(reviewed);
  const missed = scope.filter((file) => !seen.has(file));
  return missed.length === 0 ? null : `the review does not cover ${missed.join(', ')}`;
}

const SHORTEST = 15;
const PROSE_FIELDS = ['what', 'why', 'instead'];

function said(finding, field) {
  return typeof finding?.[field] === 'string' && finding[field].trim().length >= SHORTEST;
}

function inProject(root, where) {
  const file = String(where ?? '').split(':')[0];
  const inside = path.relative(root, path.resolve(root, file));
  return file !== '' && !inside.startsWith('..') && !path.isAbsolute(inside) && existsSync(path.join(root, inside));
}

function faultsIn(root, finding, index) {
  const at = `finding ${index + 1}`;
  const missing = PROSE_FIELDS.filter((field) => !said(finding, field));
  return [
    questionById(finding?.question) ? null : `${at} cites no charter question`,
    inProject(root, finding?.where) ? null : `${at} names ${finding?.where}, which is not a path in this project`,
    missing.length === 0 ? null : `${at} leaves ${missing.join(', ')} empty or too short to act on`,
  ].filter(Boolean);
}

function shapeFault(review) {
  return Array.isArray(review?.findings) ? null : 'the review has no findings array; an empty one is how you say "nothing"';
}

export function validate(root, review, scope) {
  const files = Array.isArray(review?.files) ? review.files : [];
  const findings = Array.isArray(review?.findings) ? review.findings : [];
  return [shapeFault(review), coverageFault(files, scope), capFault(findings), ...findings.flatMap((finding, index) => faultsIn(root, finding, index))].filter(Boolean);
}

function format(finding) {
  const question = questionById(finding.question);
  return [
    `${finding.where} ERROR design-q${question.id}`,
    `  ${finding.what.trim()}`,
    `  Why it matters: ${finding.why.trim()}`,
    `  Instead: ${finding.instead.trim()}`,
    `  → ${question.group.toLowerCase()}, question ${question.id} (${question.kernel})`,
    `    ${question.ask}`,
  ].join('\n');
}

function accounting(review) {
  const counted = [pluralize(charter.length, 'question'), pluralize(review.files.length, 'file'), pluralize(review.prose.length, 'document')];
  return `  ${counted.join(' · ')} · reviewed ${review.at}\n`;
}

export function designReport(review) {
  return sensorReport('design', review.findings.map(format)) + accounting(review);
}
