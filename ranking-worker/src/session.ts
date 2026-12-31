export const SEED_BATCH_SIZE = 5;
export const SESSION_TTL_MS = 4 * 60 * 60 * 1000;
const RANDOM_SEED_BOUND = 2147483647;
const ENCODER = new TextEncoder();

export interface SeedTicket {
  seed: number;
  token: string;
}

export interface SessionClaims {
  sessionId: string;
  seed: number;
  issuedAt: number;
  rulesVersion: string;
}

async function signingKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', ENCODER.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function signatureOf(key: CryptoKey, payload: string): Promise<string> {
  return toHex(await crypto.subtle.sign('HMAC', key, ENCODER.encode(payload)));
}

function randomSeed(): number {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0]! % RANDOM_SEED_BOUND;
}

export function constantTimeEqual(left: string, right: string): boolean {
  const leftBytes = ENCODER.encode(left);
  const rightBytes = ENCODER.encode(right);
  if (leftBytes.byteLength !== rightBytes.byteLength) return false;
  return crypto.subtle.timingSafeEqual(leftBytes, rightBytes);
}

export async function issueSeedBatch(secret: string, rulesVersion: string, now: number): Promise<SeedTicket[]> {
  const key = await signingKey(secret);
  const tickets: SeedTicket[] = [];
  for (let index = 0; index < SEED_BATCH_SIZE; index++) {
    const seed = randomSeed();
    const payload = `${crypto.randomUUID()}.${seed}.${now}.${rulesVersion}`;
    tickets.push({ seed, token: `${payload}.${await signatureOf(key, payload)}` });
  }
  return tickets;
}

export async function verifySessionToken(secret: string, token: unknown): Promise<SessionClaims | undefined> {
  if (typeof token !== 'string') return undefined;
  const parts = token.split('.');
  if (parts.length !== 5) return undefined;

  const [sessionId, seedText, issuedAtText, rulesVersion, signature] = parts;
  const key = await signingKey(secret);
  const expected = await signatureOf(key, `${sessionId}.${seedText}.${issuedAtText}.${rulesVersion}`);
  if (!constantTimeEqual(signature!, expected)) return undefined;

  return { sessionId: sessionId!, seed: Number(seedText!), issuedAt: Number(issuedAtText!), rulesVersion: rulesVersion! };
}
