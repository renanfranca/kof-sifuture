import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

export type RejectionReason = 'SCORE_MISMATCH' | 'DID_NOT_FINISH' | 'MALFORMED_REPLAY';
export type ArchiveVerdict = 'verified' | 'rejected';

export type ArchivedRecord = {
  verdict: ArchiveVerdict;
  entryId: number;
  sessionId: string;
  seed: number;
  rulesVersion: string;
  name: string;
  submittedAt: number;
  verifiedAt: number;
  reason?: RejectionReason;
  declaredScore: number;
  computedScore: number;
  declaredSteps: number;
  simulatedSteps: number;
  finalScreen: string;
  finalLives: number;
  inputs: unknown;
};

export type AuditSummary = {
  entryId: number;
  verdict: ArchiveVerdict;
  name: string;
  declaredScore: number;
  computedScore: number;
  declaredSteps: number;
  simulatedSteps: number;
  reason?: RejectionReason;
  submittedAt: number;
  verifiedAt: number;
  rulesVersion: string;
};

export type ArchiveLimits = {
  maxRejectedFiles: number;
  maxRejectedBytes: number;
  maxVerifiedBytes: number;
};

export const DEFAULT_ARCHIVE_LIMITS: ArchiveLimits = {
  maxRejectedFiles: 200,
  maxRejectedBytes: 50 * 1024 * 1024,
  maxVerifiedBytes: 200 * 1024 * 1024,
};

export function defaultStateDir(): string {
  const base = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local/state');
  return path.join(base, 'kof-sifuture-ranking');
}

function auditFile(stateDir: string): string {
  return path.join(stateDir, 'audit.jsonl');
}

function summaryOf(record: ArchivedRecord): AuditSummary {
  const summary: AuditSummary = {
    entryId: record.entryId,
    verdict: record.verdict,
    name: record.name,
    declaredScore: record.declaredScore,
    computedScore: record.computedScore,
    declaredSteps: record.declaredSteps,
    simulatedSteps: record.simulatedSteps,
    submittedAt: record.submittedAt,
    verifiedAt: record.verifiedAt,
    rulesVersion: record.rulesVersion,
  };
  if (record.reason !== undefined) summary.reason = record.reason;
  return summary;
}

function listGzFiles(directory: string): Array<{ file: string; name: string; size: number; mtimeMs: number }> {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith('.json.gz'))
    .map((name) => {
      const file = path.join(directory, name);
      const info = statSync(file);
      return { file, name, size: info.size, mtimeMs: info.mtimeMs };
    })
    .sort((first, second) => first.mtimeMs - second.mtimeMs || first.name.localeCompare(second.name));
}

function rotateDirectory(directory: string, maxFiles: number, maxBytes: number): void {
  const files = listGzFiles(directory);
  let totalBytes = files.reduce((sum, item) => sum + item.size, 0);
  let remaining = files.length;
  for (const item of files) {
    if (remaining <= maxFiles && totalBytes <= maxBytes) break;
    unlinkSync(item.file);
    totalBytes -= item.size;
    remaining -= 1;
  }
}

export function archiveRecord(
  stateDir: string,
  record: ArchivedRecord,
  limits: ArchiveLimits = DEFAULT_ARCHIVE_LIMITS,
): string {
  const bucket = record.verdict === 'rejected' ? 'rejected' : 'verified';
  const bucketDir = path.join(stateDir, bucket);
  mkdirSync(bucketDir, { recursive: true });
  const destination = path.join(bucketDir, `${record.entryId}.json.gz`);
  writeFileSync(destination, gzipSync(JSON.stringify(record)));
  appendFileSync(auditFile(stateDir), `${JSON.stringify(summaryOf(record))}\n`);
  if (bucket === 'rejected') {
    rotateDirectory(bucketDir, limits.maxRejectedFiles, limits.maxRejectedBytes);
  } else {
    rotateDirectory(bucketDir, Number.POSITIVE_INFINITY, limits.maxVerifiedBytes);
  }
  return destination;
}

export function readAuditLog(stateDir: string): AuditSummary[] {
  const file = auditFile(stateDir);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as AuditSummary);
}

export function findArchive(stateDir: string, entryId: number): ArchivedRecord | undefined {
  for (const bucket of ['rejected', 'verified'] as const) {
    const file = path.join(stateDir, bucket, `${entryId}.json.gz`);
    if (existsSync(file)) {
      return JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as ArchivedRecord;
    }
  }
  return undefined;
}
