import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const PRODUCTION = 'src/main/kof/';
export const MOST_FILES = 25;
export const COMMIT_LIMITS = { budgetMs: 595_000, timeoutMs: 600_000 };
export const STOP_LIMITS = { budgetMs: 85_000, timeoutMs: 90_000, commandTimeoutMs: 30_000 };

const VERDICTS = {
  0: { state: 'PASS' },
  1: { state: 'FAIL', detail: 'KofMut exit 1: at least one mutant survived' },
  2: { state: 'FAIL', detail: 'KofMut exit 2: baseline_failed or error; unavailable' },
};

function evidence(root, runId, result) {
  const runs = path.join(root, '.agent', 'tmp', 'kof-mut-runs');
  mkdirSync(runs, { recursive: true });
  writeFileSync(path.join(runs, `${runId}.stdout`), result.stdout ?? '');
  writeFileSync(path.join(runs, `${runId}.stderr`), result.stderr ?? '');
  writeFileSync(path.join(runs, `${runId}.exit`), `${result.status}\n`);
}

const REPORT_PATH = 'reportPath=';
const NOT_APPROVED = new Set(['incomplete', 'no_scope', 'no_mutants']);

function announcedReport(stdout) {
  const announcements = stdout.split('\n').filter((line) => line.startsWith(REPORT_PATH));
  if (announcements.length !== 1) throw new Error(`expected one ${REPORT_PATH} line, found ${announcements.length}`);

  const reportPath = JSON.parse(announcements[0].slice(REPORT_PATH.length));
  if (typeof reportPath !== 'string' || !path.isAbsolute(reportPath)) throw new Error('reportPath is not absolute');

  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const limitations = report?.limitations;
  if (typeof report?.status !== 'string' || !Array.isArray(limitations) || limitations.some((item) => typeof item !== 'string')) {
    throw new Error('status or limitations missing');
  }
  if (!Array.isArray(report.discardedCandidates)) throw new Error('discardedCandidates is not an array');
  return report;
}

const notApproved = (detail) => ({ state: 'FAIL', detail: `${detail}; quality not approved` });

function noMutantsDetail(discarded) {
  const detail = 'KofMut no_mutants: no applicable mutants';
  return discarded > 0 ? `${detail}, ${discarded} discarded` : detail;
}

function unapprovedVerdict({ status, limitations, discardedCandidates }) {
  if (!NOT_APPROVED.has(status)) return notApproved(`KofMut exit 3 contradicts report: ${status}`);
  if (status !== 'no_mutants') return notApproved(`KofMut ${status}${limitations.length > 0 ? `: ${limitations.join('; ')}` : ''}`);
  if (limitations.length > 0) return notApproved('KofMut exit 3 contradicts report: no_mutants with limitations');
  return { state: 'SKIP', detail: noMutantsDetail(discardedCandidates.length) };
}

const INCONCLUSIVE = new Set(['Timeout', 'TestError', 'Pending']);
const UNTRAVERSED_SYNTAX = /^[^:]+: Unsupported AST node: \S+$/;

function limitedOnlyBySyntax({ status, baseline, limitations, mutants }) {
  if (status !== 'incomplete' || baseline?.status !== 'passed' || !Array.isArray(mutants) || limitations.length === 0) return false;
  if (mutants.some((mutant) => INCONCLUSIVE.has(mutant?.status))) return false;
  return limitations.every((limitation) => UNTRAVERSED_SYNTAX.test(limitation));
}

function limitedVerdict(report) {
  const survivors = survivorsIn(report);
  if (survivors.length > 0) return { state: 'FAIL', detail: 'KofMut exit 3: at least one mutant survived', survivors };
  return { state: report.mutants.length > 0 ? 'PASS' : 'SKIP', detail: `limited: ${report.limitations.join('; ')}`, limited: true };
}

function readAnnounced(stdout) {
  try {
    return { report: announcedReport(stdout) };
  } catch (error) {
    return { unreadable: error.message };
  }
}

function foreignIdentity(report, runId, scope) {
  if (report.runId !== runId) return `runId ${report.runId} instead of ${runId}`;
  const expected = JSON.stringify([...new Set(scope)].sort());
  const reported = JSON.stringify(report.scope);
  if (reported !== expected) return `scope ${reported} instead of ${expected}`;
  return undefined;
}

const tooSlow = (limits, known = {}) => ({ state: 'FAIL', detail: `scope-too-large: mutation did not finish within ${limits.timeoutMs / 1000} s; split this commit`, exhausted: true, ...known });

function outOfBudget(report, limits) {
  return Boolean(limits) && report.status === 'incomplete' && Number.isInteger(report.durationMs) && report.durationMs >= limits.budgetMs;
}

function survivorsIn(report) {
  if (!Array.isArray(report.mutants)) return [];
  return report.mutants
    .filter((mutant) => mutant?.status === 'Survived')
    .map(({ file, operator, original, replacement, location }) => ({ file, line: location?.line, column: location?.column, operator, original, replacement }));
}

function thisRunReport(stdout, runId, scope) {
  const { report, unreadable } = readAnnounced(stdout);
  if (unreadable) return { problem: `report unreadable: ${unreadable}` };
  const foreign = foreignIdentity(report, runId, scope);
  if (foreign) return { problem: `report is not from this run: ${foreign}` };
  return { report };
}

function exitThreeVerdict(stdout, runId, scope, limits) {
  const { report, problem } = thisRunReport(stdout, runId, scope);
  if (problem) return notApproved(`KofMut exit 3 ${problem}`);
  if (outOfBudget(report, limits)) return tooSlow(limits, { survivors: survivorsIn(report), pending: report.counts?.pending ?? 0 });
  if (limitedOnlyBySyntax(report)) return limitedVerdict(report);
  return unapprovedVerdict(report);
}

function exitOneVerdict(stdout, runId, scope) {
  const { report, problem } = thisRunReport(stdout, runId, scope);
  if (problem) return { ...VERDICTS[1], unavailable: `KofMut exit 1 ${problem}` };
  const survivors = survivorsIn(report);
  if (survivors.length === 0) return { ...VERDICTS[1], unavailable: 'KofMut exit 1 report lists no surviving mutant' };
  return { ...VERDICTS[1], survivors };
}

const CONFIG = 'kof-mut.json';

function configWithin(root, workspace, limits) {
  if (!limits) return CONFIG;

  const config = path.join(workspace, CONFIG);
  const project = JSON.parse(readFileSync(path.join(root, CONFIG), 'utf8'));
  const overrides = limits.commandTimeoutMs === undefined
    ? { budgetMs: limits.budgetMs }
    : { budgetMs: limits.budgetMs, commandTimeoutMs: limits.commandTimeoutMs };
  writeFileSync(config, JSON.stringify({ ...project, ...overrides }));
  return config;
}

function outerTimeout(limits) {
  if (!limits) return undefined;
  return Number(process.env.SIFUTURE_MUTATION_TIMEOUT_MS ?? limits.timeoutMs);
}

const SCHEMATA_REDUCED = /^mutantSchemata=(?:disabled: |partial ).*$/m;

function withSchemataNotice(verdict, stdout) {
  const notice = verdict.state === 'SKIP' ? undefined : stdout.match(SCHEMATA_REDUCED)?.[0];
  return notice ? { ...verdict, notice } : verdict;
}

function processVerdict({ status, stdout, error }, runId, scope, limits) {
  if (error?.code === 'ETIMEDOUT') return tooSlow(limits);
  if (error) return { state: 'FAIL', detail: `kof-mut did not run: ${error.code}; unavailable`, started: false };
  if (status === 1) return exitOneVerdict(stdout, runId, scope);
  if (status === 3) return exitThreeVerdict(stdout, runId, scope, limits);
  return VERDICTS[status] ?? { state: 'FAIL', detail: `KofMut exit ${status}: unexpected` };
}

export function mutate(root, scope, limits, { stdout = process.stdout, stderr = process.stderr } = {}) {
  const runId = randomUUID();
  const workspace = mkdtempSync(path.join(tmpdir(), 'sifuture-mutation-'));
  const scopeFile = path.join(workspace, 'scope.json');
  const reports = path.join(root, '.agent', 'tmp', 'kof-mut-reports');
  try {
    writeFileSync(scopeFile, JSON.stringify(scope));
    mkdirSync(reports, { recursive: true });
    const config = configWithin(root, workspace, limits);
    const args = ['run', '--project', root, '--files', scopeFile, '--config', config, '--report-dir', reports, '--run-id', runId];
    stdout.write(`\n> kof-mut ${args.join(' ')}\n`);
    const result = spawnSync('kof-mut', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: outerTimeout(limits) });
    stdout.write(result.stdout ?? '');
    stderr.write(result.stderr ?? '');
    if (!result.error) evidence(root, runId, result);
    return withSchemataNotice(processVerdict(result, runId, scope, limits), result.stdout ?? '');
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}
