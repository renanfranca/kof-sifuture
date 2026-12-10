#!/usr/bin/env node
import { readFileSync } from 'node:fs';

import { designReport, validate } from './design-findings.mjs';
import { recordReview } from './design-ledger.mjs';
import { answerRequest, currentRequest } from './design-request.mjs';
import { keepReport } from './design-store.mjs';
import { sensorArguments } from './sensor-arguments.mjs';

function refuse(problems) {
  const said = problems.map((problem) => `  ${problem}`);
  process.stdout.write(['SENSOR design: REFUSED (the review was not recorded)', '', ...said, '', '  Nothing was recorded, so the Stop will ask again. Fix these and run it again.', ''].join('\n'));
  process.exitCode = 1;
}

function readReview(target) {
  try {
    return JSON.parse(readFileSync(target === '-' ? 0 : target, 'utf8'));
  } catch (error) {
    return { unreadable: String(error?.message ?? error) };
  }
}

function named(target) {
  return target === '-' ? 'the review on stdin' : target;
}

function record(root, target) {
  const request = currentRequest(root);
  const given = readReview(target);
  if (given?.unreadable) return refuse([`${named(target)} is not readable JSON: ${given.unreadable}`]);

  const problems = validate(root, given, request.source);
  if (problems.length > 0) return refuse(problems);

  const review = { ...given, prose: request.prose, at: new Date().toISOString() };
  const report = designReport(review);
  recordReview(root, request.session, review.files, { at: review.at, findings: review.findings.length });
  answerRequest(root);
  process.stdout.write(`${report}\n  Kept at ${keepReport(root, request.session, report)}\n`);
  process.exitCode = review.findings.length === 0 ? 0 : 1;
}

const { root, paths } = sensorArguments();
record(root, paths[0]);
