import { acceptedEntry, type Entry } from './entry.ts';
import { tenBest, tenBestAfterStoring } from './ranking.ts';
import { SendCounter } from './send-counter.ts';

export { SendCounter };

const METHODS = 'GET, POST, OPTIONS';

function failure(status: number, error: string, headers?: HeadersInit): Response {
  return Response.json({ error }, { status, headers });
}

async function answerWith(ranking: Promise<Entry[]>): Promise<Response> {
  try {
    return Response.json(await ranking);
  } catch {
    return failure(500, 'storage unavailable');
  }
}

function maySend(request: Request, counters: DurableObjectNamespace<SendCounter>): Promise<boolean> {
  const connection = String(request.headers.get('CF-Connecting-IP'));
  return counters.getByName(connection).accept();
}

async function answerToPost(request: Request, { DB: db, SEND_COUNTER }: Cloudflare.Env): Promise<Response> {
  if (!(await maySend(request, SEND_COUNTER))) return failure(429, 'too many entries');

  const entry = acceptedEntry(await request.text());
  return entry ? answerWith(tenBestAfterStoring(db, entry)) : failure(400, 'invalid entry');
}

async function answer(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (new URL(request.url).pathname !== '/ranking') return failure(404, 'not found');

  switch (request.method) {
    case 'GET':
      return answerWith(tenBest(env.DB));
    case 'POST':
      return answerToPost(request, env);
    case 'OPTIONS':
      return new Response(null, { status: 204 });
    default:
      return failure(405, 'method not allowed', { Allow: METHODS });
  }
}

function readableByGame(gameOrigin: string, request: Request, response: Response): Response {
  response.headers.set('Vary', 'Origin');
  if (request.headers.get('Origin') !== gameOrigin) return response;

  response.headers.set('Access-Control-Allow-Origin', gameOrigin);
  response.headers.set('Access-Control-Allow-Methods', METHODS);
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return response;
}

export default {
  async fetch(request, env): Promise<Response> {
    return readableByGame(env.GAME_ORIGIN, request, await answer(request, env));
  },
} satisfies ExportedHandler<Cloudflare.Env>;
