import type { Entry } from './entry.ts';

const TEN_BEST = 'SELECT name, username, score FROM entries ORDER BY score DESC, id ASC LIMIT 10';
const INSERT = 'INSERT INTO entries (name, username, score) VALUES (?, ?, ?)';

export async function tenBest(db: D1Database): Promise<Entry[]> {
  const { results } = await db.prepare(TEN_BEST).all<Entry>();
  return results;
}

export async function tenBestAfterStoring(db: D1Database, { name, username, score }: Entry): Promise<Entry[]> {
  const [, updated] = await db.batch<Entry>([db.prepare(INSERT).bind(name, username, score), db.prepare(TEN_BEST)]);
  return updated!.results;
}
