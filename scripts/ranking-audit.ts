import { parseArgs } from 'node:util';

import { defaultStateDir, findArchive, readAuditLog, type ArchivedRecord, type AuditSummary } from './ranking-archive.ts';

const USAGE = 'usage: ranking-audit.ts list [--all] [--state-dir DIR] | show ID [--state-dir DIR]';

export type RankingAuditOptions = {
  print?: (line: string) => void;
  printError?: (line: string) => void;
};

type AuditCommand =
  | { action: 'list'; all: boolean; stateDir: string }
  | { action: 'show'; id: number; stateDir: string };

function parseAuditArgs(argv: string[]): AuditCommand | undefined {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        all: { type: 'boolean' },
        'state-dir': { type: 'string' },
      },
    });
    const stateDir = values['state-dir'] || process.env.RANKING_STATE_DIR || defaultStateDir();
    const [action, id, ...extra] = positionals;
    if (extra.length > 0) return undefined;
    if (action === 'list' && id === undefined) {
      return { action: 'list', all: Boolean(values.all), stateDir };
    }
    if (action === 'show' && id !== undefined && /^[1-9]\d{0,14}$/.test(id)) {
      return { action: 'show', id: Number(id), stateDir };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function formattedDate(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 16).replace('T', ' ');
}

function formatSummaryLine(summary: AuditSummary): string {
  const outcome = summary.reason ?? 'VALID';
  return `${formattedDate(summary.verifiedAt)}\t${summary.entryId}\t${summary.name}\t${summary.declaredScore} -> ${summary.computedScore}\t${outcome}`;
}

function formatDossier(record: ArchivedRecord): string[] {
  const eventCount = Array.isArray((record.inputs as { events?: unknown })?.events)
    ? String((record.inputs as { events: unknown[] }).events.length)
    : 'raw';
  const lines = [
    `verdict: ${record.verdict}`,
    `entryId: ${record.entryId}`,
    `sessionId: ${record.sessionId}`,
    `name: ${record.name}`,
    `rulesVersion: ${record.rulesVersion}`,
    `seed: ${record.seed}`,
    `submittedAt: ${new Date(record.submittedAt).toISOString()}`,
    `verifiedAt: ${new Date(record.verifiedAt).toISOString()}`,
    `declaredScore: ${record.declaredScore}`,
    `computedScore: ${record.computedScore}`,
    `declaredSteps: ${record.declaredSteps}`,
    `simulatedSteps: ${record.simulatedSteps}`,
    `finalScreen: ${record.finalScreen}`,
    `finalLives: ${record.finalLives}`,
    `events: ${eventCount}`,
  ];
  if (record.reason !== undefined) lines.splice(1, 0, `reason: ${record.reason}`);
  return lines;
}

export function rankingAudit(argv: string[], options: RankingAuditOptions = {}): number {
  const print = options.print ?? ((line) => { process.stdout.write(`${line}\n`); });
  const printError = options.printError ?? ((line) => { process.stderr.write(`${line}\n`); });
  const command = parseAuditArgs(argv);
  if (command === undefined) {
    printError(USAGE);
    return 2;
  }

  if (command.action === 'list') {
    const entries = readAuditLog(command.stateDir)
      .filter((entry) => command.all || entry.verdict === 'rejected');
    entries.forEach((entry) => print(formatSummaryLine(entry)));
    return 0;
  }

  const record = findArchive(command.stateDir, command.id);
  if (record === undefined) {
    const rotated = readAuditLog(command.stateDir).some((entry) => entry.entryId === command.id);
    const suffix = rotated ? ' (rotated from .json.gz archive; summary remains in audit.jsonl)' : '';
    printError(`error: no archived entry with id ${command.id}${suffix}`);
    return 1;
  }
  formatDossier(record).forEach((line) => print(line));
  return 0;
}

if (import.meta.main) process.exitCode = rankingAudit(process.argv.slice(2));
