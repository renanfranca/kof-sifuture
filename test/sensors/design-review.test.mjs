import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { requestReview } from '../../scripts/design-request.mjs';
import { aProject, fireHookText, git, writeInto } from './project.mjs';

function design(script, root, input, ...args) {
  return fireHookText(`scripts/${script}`, root, input, args);
}

function askedFor(source, prose = []) {
  const root = aProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n', 'README.md': '# probe\n' });
  git(root, 'commit', '-q', '-m', 'base');
  requestReview(root, 'asked', { source, prose }, '2026-12-08T10:00:00.000Z');
  return root;
}

const review = (body) => JSON.stringify(body);

test('a review that covers every source file and finds nothing is recorded and kept', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const recorded = design('design-review.mjs', root, review({ files: ['src/main/kof/A.kf'], findings: [] }), '-');

  assert.equal(recorded.code, 0, recorded.out + recorded.err);
  assert.match(recorded.out, /^SENSOR design: PASS \(0 findings\)/);
  const kept = path.join(root, '.sensors', 'design', 'asked.md');
  assert.match(recorded.out, new RegExp(`Kept at ${kept.replace(/[.]/g, '\\.')}`));
  assert.match(readFileSync(kept, 'utf8'), /^SENSOR design: PASS \(0 findings\)/);
});

test('a review that leaves out a source file of the request is refused and keeps nothing', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const refused = design('design-review.mjs', root, review({ files: [], findings: [] }), '-');

  assert.equal(refused.code, 1);
  assert.match(refused.out, /^SENSOR design: REFUSED/);
  assert.match(refused.out, /does not cover src\/main\/kof\/A\.kf/);
  assert.equal(existsSync(path.join(root, '.sensors', 'design')), false);
});

const aFinding = (changes = {}) => ({
  question: 5,
  where: 'src/main/kof/A.kf:1',
  what: 'The function a returns a fixed one.',
  why: 'Its name says nothing about the one it returns.',
  instead: 'Name it after the value it stands for.',
  ...changes,
});

test('more than five findings are refused, so the reviewer ranks them', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const refused = design('design-review.mjs', root, review({ files: ['src/main/kof/A.kf'], findings: Array.from({ length: 6 }, () => aFinding()) }), '-');

  assert.equal(refused.code, 1);
  assert.match(refused.out, /^SENSOR design: REFUSED/);
  assert.match(refused.out, /6 findings; the cap is 5/);
});

test('a finding that cites a question outside the charter is refused', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const refused = design('design-review.mjs', root, review({ files: ['src/main/kof/A.kf'], findings: [aFinding({ question: 13 })] }), '-');

  assert.equal(refused.code, 1);
  assert.match(refused.out, /^SENSOR design: REFUSED/);
  assert.match(refused.out, /finding 1 cites no charter question/);
});

test('a finding located at a file that is not in the project is refused', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const refused = design('design-review.mjs', root, review({ files: ['src/main/kof/A.kf'], findings: [aFinding({ where: 'src/main/kof/Missing.kf:3' })] }), '-');

  assert.equal(refused.code, 1);
  assert.match(refused.out, /^SENSOR design: REFUSED/);
  assert.match(refused.out, /finding 1 names src\/main\/kof\/Missing\.kf:3, which is not a path in this project/);
});

test('a finding whose reason is too short to act on is refused', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const refused = design('design-review.mjs', root, review({ files: ['src/main/kof/A.kf'], findings: [aFinding({ why: 'bad' })] }), '-');

  assert.equal(refused.code, 1);
  assert.match(refused.out, /^SENSOR design: REFUSED/);
  assert.match(refused.out, /finding 1 leaves why empty or too short to act on/);
});

test('a review that is not JSON is refused with the reason', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const refused = design('design-review.mjs', root, 'files: A.kf', '-');

  assert.equal(refused.code, 1);
  assert.match(refused.out, /^SENSOR design: REFUSED/);
  assert.match(refused.out, /the review on stdin is not readable JSON/);
});

test('a review that is JSON but not an object is refused as having no findings array', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const refused = design('design-review.mjs', root, 'null', '-');

  assert.equal(refused.code, 1);
  assert.match(refused.out, /^SENSOR design: REFUSED/);
  assert.match(refused.out, /the review has no findings array/);
});

test('a review without a findings array is refused, because an empty array is how it says nothing', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const refused = design('design-review.mjs', root, review({ files: ['src/main/kof/A.kf'] }), '-');

  assert.equal(refused.code, 1);
  assert.match(refused.out, /^SENSOR design: REFUSED/);
  assert.match(refused.out, /the review has no findings array/);
});

test('a valid finding is recorded and reported at its location with the question it answers', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const recorded = design('design-review.mjs', root, review({ files: ['src/main/kof/A.kf'], findings: [aFinding()] }), '-');

  assert.equal(recorded.code, 1);
  assert.match(recorded.out, /^SENSOR design: FAIL \(1 finding\)/);
  assert.match(recorded.out, /^src\/main\/kof\/A\.kf:1 ERROR design-q5\n {2}The function a returns a fixed one\.\n {2}Why it matters: Its name says nothing about the one it returns\.\n {2}Instead: Name it after the value it stands for\.\n {2}→ naming, question 5 \(rename it, or make it true\)\n {4}Does any name lie about what the thing does\?$/m);
  assert.match(readFileSync(path.join(root, '.sensors', 'design', 'asked.md'), 'utf8'), /src\/main\/kof\/A\.kf:1 ERROR design-q5/);
});

test('outside a hook the brief takes the changed source and prose from git and says nobody asked for it', () => {
  const root = aProject({ 'README.md': '# probe\n' });
  git(root, 'commit', '-q', '-m', 'base');
  writeInto(root, 'src/main/kof/B.kf', 'Int b() { return 2 }\n');
  writeInto(root, 'README.md', '# probe, changed\n');

  const brief = design('design-brief.mjs', root, '');

  assert.equal(brief.code, 0, brief.err);
  assert.match(brief.out, /Not asked for by a hook/);
  assert.match(brief.out, /Source changed this session[^\n]*\n {2}src\/main\/kof\/B\.kf\n\n/);
  assert.match(brief.out, /Prose changed this session[^\n]*\n {2}README\.md\n\n/);
});

test('an accepted review answers the request, so the next brief takes its scope from git again', () => {
  const root = askedFor(['src/main/kof/A.kf']);
  design('design-review.mjs', root, review({ files: ['src/main/kof/A.kf'], findings: [] }), '-');
  writeInto(root, 'src/main/kof/B.kf', 'Int b() { return 2 }\n');

  const brief = design('design-brief.mjs', root, '');

  assert.match(brief.out, /Not asked for by a hook/);
  assert.match(brief.out, /Source changed this session[^\n]*\n {2}src\/main\/kof\/B\.kf\n\n/);
});

test('a refused review leaves the request pending', () => {
  const root = askedFor(['src/main/kof/A.kf']);
  design('design-review.mjs', root, review({ files: [], findings: [] }), '-');

  const brief = design('design-brief.mjs', root, '');

  assert.match(brief.out, /^DESIGN REVIEW · session asked\nAsked for at 2026-12-08T10:00:00\.000Z/);
  assert.match(brief.out, /Source changed this session[^\n]*\n {2}src\/main\/kof\/A\.kf\n\n/);
});

test('the report command shows where the last review was kept and what it said', () => {
  const root = askedFor(['src/main/kof/A.kf']);
  design('design-review.mjs', root, review({ files: ['src/main/kof/A.kf'], findings: [] }), '-');

  const shown = design('design-report.mjs', root, '');

  assert.equal(shown.code, 0, shown.err);
  assert.match(shown.out, new RegExp(`^${path.join(root, '.sensors', 'design', 'asked.md').replace(/[.]/g, '\\.')}\n\nSENSOR design: PASS \\(0 findings\\)`));
});

test('the report command says so when no review was recorded', () => {
  const root = askedFor(['src/main/kof/A.kf']);

  const shown = design('design-report.mjs', root, '');

  assert.equal(shown.code, 1);
  assert.match(shown.out, /No design review yet/);
});
