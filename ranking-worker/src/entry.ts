export interface Entry {
  name: string;
  username: string;
  score: number;
}

const LONGEST_NAME = 20;
const LONGEST_USERNAME = 80;
const HIGHEST_SCORE = 999999;
const CONTROL_CHARACTER = /\p{Cc}/u;
const USERNAME = /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/;

function fieldsIn(body: string): { name?: unknown; username?: unknown; score?: unknown } {
  try {
    return Object(JSON.parse(body));
  } catch {
    return {};
  }
}

function acceptedName(name: unknown): string | undefined {
  if (typeof name !== 'string') return undefined;

  const trimmed = name.trim();
  return [...trimmed].length <= LONGEST_NAME && !CONTROL_CHARACTER.test(trimmed) ? trimmed : undefined;
}

function acceptedUsername(username: unknown): string | undefined {
  if (typeof username !== 'string') return undefined;

  const normalized = username.trim().replace(/^@/, '').toLowerCase();
  return normalized === '' || (normalized.length <= LONGEST_USERNAME && USERNAME.test(normalized)) ? normalized : undefined;
}

function acceptedScore(score: unknown): number | undefined {
  return Number.isInteger(score) && Number(score) >= 1 && Number(score) <= HIGHEST_SCORE ? Number(score) : undefined;
}

export function acceptedEntry(body: string): Entry | undefined {
  const { name: sentName = '', username: sentUsername = '', score: sentScore } = fieldsIn(body);
  const name = acceptedName(sentName);
  const username = acceptedUsername(sentUsername);
  const score = acceptedScore(sentScore);
  if (name === undefined || username === undefined || score === undefined) return undefined;

  return name !== '' || username !== '' ? { name, username, score } : undefined;
}
