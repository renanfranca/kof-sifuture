import type { Entry } from './entry.ts';

export const SESSION_RETENTION_MS = 24 * 60 * 60 * 1000;

export interface PendingReplay {
  entryId: number;
  sessionId: string;
  seed: number;
  rulesVersion: string;
  name: string;
  declaredScore: number;
  steps: number;
  inputsJson: string;
  createdAt: number;
}

export interface StoredSubmission {
  name: string;
  score: number;
  sessionId: string;
  seed: number;
  rulesVersion: string;
  steps: number;
  inputsJson: string;
  now: number;
}

export type Verdict = 'valid' | 'invalid';

const TEN_BEST = 'SELECT name, score FROM entries ORDER BY score DESC, id ASC LIMIT 10';
const INSERT_SESSION = 'INSERT INTO used_sessions (session_id, used_at) VALUES (?, ?)';
const INSERT_ENTRY = 'INSERT INTO entries (name, score) VALUES (?, ?)';
const INSERT_PENDING =
  'INSERT INTO pending_replays (entry_id, session_id, seed, rules_version, declared_score, steps, inputs_json, created_at) VALUES (last_insert_rowid(), ?, ?, ?, ?, ?, ?, ?)';
const PRUNE_SESSIONS = 'DELETE FROM used_sessions WHERE used_at < ?';
const SELECT_PENDING =
  'SELECT p.entry_id AS entryId, p.session_id AS sessionId, p.seed AS seed, p.rules_version AS rulesVersion, e.name AS name, p.declared_score AS declaredScore, p.steps AS steps, p.inputs_json AS inputsJson, p.created_at AS createdAt FROM pending_replays p INNER JOIN entries e ON e.id = p.entry_id ORDER BY p.entry_id ASC LIMIT 10';
const DELETE_PENDING = 'DELETE FROM pending_replays WHERE entry_id = ?';
const DELETE_ENTRY = 'DELETE FROM entries WHERE id = ?';

export async function tenBest(db: D1Database): Promise<Entry[]> {
  const { results } = await db.prepare(TEN_BEST).all<Entry>();
  return results;
}

export async function storeSubmission(db: D1Database, submission: StoredSubmission): Promise<Entry[] | undefined> {
  try {
    const [, , , , updated] = await db.batch<Entry>([
      db.prepare(INSERT_SESSION).bind(submission.sessionId, submission.now),
      db.prepare(INSERT_ENTRY).bind(submission.name, submission.score),
      db.prepare(INSERT_PENDING).bind(
        submission.sessionId,
        submission.seed,
        submission.rulesVersion,
        submission.score,
        submission.steps,
        submission.inputsJson,
        submission.now,
      ),
      db.prepare(PRUNE_SESSIONS).bind(submission.now - SESSION_RETENTION_MS),
      db.prepare(TEN_BEST),
    ]);
    return updated!.results;
  } catch (error) {
    if (String(error).includes('UNIQUE constraint failed')) return undefined;
    throw error;
  }
}

export async function pendingReplays(db: D1Database): Promise<PendingReplay[]> {
  const { results } = await db.prepare(SELECT_PENDING).all<PendingReplay>();
  return results;
}

export async function applyVerdict(db: D1Database, entryId: number, verdict: Verdict): Promise<void> {
  const sql = verdict === 'valid' ? DELETE_PENDING : DELETE_ENTRY;
  await db.prepare(sql).bind(entryId).run();
}
