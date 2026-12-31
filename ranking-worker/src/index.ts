import { acceptedEntry, parseObject } from './entry.ts';
import { applyVerdict, pendingReplays, storeSubmission, tenBest, type Verdict } from './ranking.ts';
import { acceptedReplay, plausibleScore, plausibleTiming } from './replay.ts';
import { SendCounter, type LimitKind } from './send-counter.ts';
import { constantTimeEqual, issueSeedBatch, SESSION_TTL_MS, verifySessionToken } from './session.ts';

export { SendCounter };

const RANKING_METHODS = 'GET, POST, OPTIONS';
const SEEDS_METHODS = 'POST, OPTIONS';
const MAX_BODY_BYTES = 1_048_576;
const DECODER = new TextDecoder();

function failure(status: number, error: string, headers?: HeadersInit): Response {
  return Response.json({ error }, { status, headers });
}

async function answerJson<T>(work: Promise<T>): Promise<Response> {
  try {
    return Response.json(await work);
  } catch {
    return failure(500, 'storage_unavailable');
  }
}

function maySend(request: Request, counters: DurableObjectNamespace<SendCounter>, kind: LimitKind): Promise<boolean> {
  const connection = String(request.headers.get('CF-Connecting-IP'));
  return counters.getByName(connection).accept(kind);
}

async function answerToRankingPost(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (!(await maySend(request, env.SEND_COUNTER, 'entry'))) return failure(429, 'too_many_entries');

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return failure(413, 'payload_too_large');

  const fields = parseObject(DECODER.decode(bytes));
  if (!fields) return failure(400, 'invalid_entry');

  const entry = acceptedEntry(fields);
  if (!entry) return failure(400, 'invalid_entry');

  const claims = await verifySessionToken(env.SESSION_SECRET, fields.token);
  if (!claims) return failure(400, 'invalid_entry');

  if (claims.rulesVersion !== env.RULES_VERSION) return failure(400, 'outdated_version');

  const now = Date.now();
  const elapsed = now - claims.issuedAt;
  if (elapsed > SESSION_TTL_MS) return failure(400, 'expired_session');

  const replay = acceptedReplay(fields.replay);
  if (!replay) return failure(400, 'invalid_entry');

  if (!plausibleTiming(replay.steps, elapsed)) return failure(400, 'invalid_entry');
  if (!plausibleScore(entry.score, replay.steps)) return failure(400, 'invalid_entry');

  try {
    const updated = await storeSubmission(env.DB, {
      name: entry.name,
      score: entry.score,
      sessionId: claims.sessionId,
      seed: claims.seed,
      rulesVersion: claims.rulesVersion,
      steps: replay.steps,
      inputsJson: JSON.stringify(replay),
      now,
    });
    return updated ? Response.json(updated) : failure(400, 'used_session');
  } catch {
    return failure(500, 'storage_unavailable');
  }
}

async function answerToRanking(request: Request, env: Cloudflare.Env): Promise<Response> {
  switch (request.method) {
    case 'GET':
      return answerJson(tenBest(env.DB));
    case 'POST':
      return answerToRankingPost(request, env);
    case 'OPTIONS':
      return new Response(null, { status: 204 });
    default:
      return failure(405, 'method_not_allowed', { Allow: RANKING_METHODS });
  }
}

async function answerToSeeds(request: Request, env: Cloudflare.Env): Promise<Response> {
  switch (request.method) {
    case 'POST':
      if (!(await maySend(request, env.SEND_COUNTER, 'seeds'))) return failure(429, 'too_many_requests');
      if (!env.SESSION_SECRET || !env.RULES_VERSION) return failure(500, 'storage_unavailable');
      return Response.json(await issueSeedBatch(env.SESSION_SECRET, env.RULES_VERSION, Date.now()));
    case 'OPTIONS':
      return new Response(null, { status: 204 });
    default:
      return failure(405, 'method_not_allowed', { Allow: SEEDS_METHODS });
  }
}

function isVerifier(request: Request, token: string): boolean {
  const authorization = String(request.headers.get('Authorization'));
  return constantTimeEqual(authorization, `Bearer ${token}`);
}

async function answerToPending(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (!env.VERIFIER_TOKEN) return failure(500, 'storage_unavailable');
  if (!isVerifier(request, env.VERIFIER_TOKEN)) return failure(401, 'unauthorized');
  if (request.method !== 'GET') return failure(405, 'method_not_allowed', { Allow: 'GET' });
  return answerJson(pendingReplays(env.DB));
}

async function answerToVerdict(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (!env.VERIFIER_TOKEN) return failure(500, 'storage_unavailable');
  if (!isVerifier(request, env.VERIFIER_TOKEN)) return failure(401, 'unauthorized');
  if (request.method !== 'POST') return failure(405, 'method_not_allowed', { Allow: 'POST' });

  const fields = parseObject(await request.text());
  const entryId = fields?.entryId;
  const verdict = fields?.verdict;
  if (!Number.isInteger(entryId) || Number(entryId) < 1 || (verdict !== 'valid' && verdict !== 'invalid')) {
    return failure(400, 'invalid_verdict');
  }
  return answerJson(applyVerdict(env.DB, Number(entryId), verdict as Verdict).then(() => ({ ok: true })));
}

function readableByGame(gameOrigin: string, request: Request, response: Response, methods: string): Response {
  response.headers.set('Vary', 'Origin');
  if (request.headers.get('Origin') !== gameOrigin) return response;

  response.headers.set('Access-Control-Allow-Origin', gameOrigin);
  response.headers.set('Access-Control-Allow-Methods', methods);
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return response;
}

export default {
  async fetch(request, env): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    if (pathname === '/ranking') {
      return readableByGame(env.GAME_ORIGIN, request, await answerToRanking(request, env), RANKING_METHODS);
    }
    if (pathname === '/ranking/seeds') {
      return readableByGame(env.GAME_ORIGIN, request, await answerToSeeds(request, env), SEEDS_METHODS);
    }
    if (pathname === '/ranking/pending') return answerToPending(request, env);
    if (pathname === '/ranking/verdict') return answerToVerdict(request, env);
    return failure(404, 'not_found');
  },
} satisfies ExportedHandler<Cloudflare.Env>;
