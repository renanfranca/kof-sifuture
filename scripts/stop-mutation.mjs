import { MOST_FILES, mutate, PRODUCTION, STOP_LIMITS } from './mutation-step.mjs';

const discarded = { write: () => true };

const TOO_LARGE = { rule: 'scope-too-large', where: 'mutation' };

function tooManyFiles(targets) {
  const output = `scope-too-large: this session changed ${targets.length} production Kof files, more than ${MOST_FILES}, so mutation did not run. Commit part of the work or split it, then finish again.`;
  return { name: 'mutation', status: 'FAIL', output, findings: [TOO_LARGE] };
}

const SURVIVOR_GUIDE = 'A test whose result changes under that replacement kills the mutant. Survival alone proves neither that the mutant is equivalent nor that coverage is missing.';

const survivorAt = (survivor) => `${survivor.file}:${survivor.line}:${survivor.column}`;

const survivorLines = (survivors) => survivors.flatMap((survivor) => [`${survivorAt(survivor)} ERROR mutant-survived`, `  ${survivor.operator}: ${survivor.original} → ${survivor.replacement}`]);
const survivorFindings = (survivors) => survivors.map((survivor) => ({ rule: 'mutant-survived', where: `${survivorAt(survivor)} ${survivor.original} → ${survivor.replacement}` }));

function survived(survivors) {
  const output = [`Mutation: ${survivors.length} mutant(s) survived in the files this session changed.`, '', ...survivorLines(survivors), '', SURVIVOR_GUIDE].join('\n');
  return { name: 'mutation', status: 'FAIL', output, findings: survivorFindings(survivors) };
}

function knownBeforeTheEnd({ survivors, pending }) {
  if (pending === undefined) return ['KofMut was stopped before it published a report for this run, so no mutation result is known.'];
  const known = survivors.length > 0 ? ['Results known before the budget ran out:', '', ...survivorLines(survivors), '', SURVIVOR_GUIDE, ''] : [];
  return [...known, `${pending} mutants were still pending.`];
}

function exhausted(result) {
  const said = `scope-too-large: mutation did not finish within the ${STOP_LIMITS.timeoutMs / 1000} s the Stop gives it. Commit part of the work or split it, then finish again.`;
  const output = [said, '', ...knownBeforeTheEnd(result)].join('\n');
  return { name: 'mutation', status: 'FAIL', output, findings: [...survivorFindings(result.survivors ?? []), TOO_LARGE] };
}

const KEPT_OUTPUT = "KofMut's output is kept in .agent/tmp/kof-mut-runs/.";
const NOT_STARTED = 'KofMut did not start; check that it is installed with `command -v kof-mut`.';

function unavailableMutation(detail, started) {
  const output = `mutation-unavailable: ${detail}. A mutation run that could not conclude has not passed; ${started ? KEPT_OUTPUT : NOT_STARTED}`;
  return { name: 'mutation', status: 'FAIL', output, findings: [{ rule: 'mutation-unavailable', where: 'kof-mut' }] };
}

function tierResult(result) {
  if (result.state !== 'FAIL') return { name: 'mutation', status: result.state, output: result.detail ?? '', limited: result.limited };
  if (result.exhausted) return exhausted(result);
  if (result.survivors) return survived(result.survivors);
  return unavailableMutation(result.unavailable ?? result.detail, result.started !== false);
}

function mutationTier(root, targets) {
  if (targets.length > MOST_FILES) return tooManyFiles(targets);

  const result = mutate(root, targets, STOP_LIMITS, { stdout: discarded, stderr: discarded });
  return { ...tierResult(result), notice: result.notice };
}

export const stopMutation = { name: 'mutation', targets: (files) => files.filter((file) => file.endsWith('.kf') && file.startsWith(PRODUCTION)), run: mutationTier };
