export interface Entry {
  name: string;
  score: number;
}

const LONGEST_NAME = 12;
const HIGHEST_SCORE = 999999;
const CONTROL_CHARACTER = /\p{Cc}/u;

function fieldsIn(body: string): { name?: unknown; score?: unknown } {
  try {
    return Object(JSON.parse(body));
  } catch {
    return {};
  }
}

function acceptedName(name: unknown): string | undefined {
  if (typeof name !== 'string') return undefined;

  const trimmed = name.trim();
  const length = [...trimmed].length;
  return length >= 1 && length <= LONGEST_NAME && !CONTROL_CHARACTER.test(trimmed) ? trimmed : undefined;
}

function acceptedScore(score: unknown): number | undefined {
  return Number.isInteger(score) && Number(score) >= 1 && Number(score) <= HIGHEST_SCORE ? Number(score) : undefined;
}

export function acceptedEntry(body: string): Entry | undefined {
  const fields = fieldsIn(body);
  const name = acceptedName(fields.name);
  const score = acceptedScore(fields.score);
  return name !== undefined && score !== undefined ? { name, score } : undefined;
}
