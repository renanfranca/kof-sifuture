export interface Entry {
  name: string;
  score: number;
}

const LONGEST_NAME = 80;
const HIGHEST_SCORE = 999999;
const CONTROL_CHARACTER = /\p{Cc}/u;
const PROFILE = /^@[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/;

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
  return trimmed.startsWith('@') ? acceptedProfile(trimmed.toLowerCase()) : acceptedPlainName(trimmed);
}

function acceptedProfile(name: string): string | undefined {
  return name.length <= '@'.length + LONGEST_NAME && PROFILE.test(name) ? name : undefined;
}

function acceptedPlainName(name: string): string | undefined {
  const length = [...name].length;
  return length >= 1 && length <= LONGEST_NAME && !CONTROL_CHARACTER.test(name) ? name : undefined;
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
