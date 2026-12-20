import { acceptedEntry, type Entry } from './entry.ts';
import { tenBest, tenBestAfterStoring } from './ranking.ts';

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

async function answerToPost(request: Request, db: D1Database): Promise<Response> {
  const entry = acceptedEntry(await request.text());
  return entry ? answerWith(tenBestAfterStoring(db, entry)) : failure(400, 'invalid entry');
}

async function answer(request: Request, db: D1Database): Promise<Response> {
  if (new URL(request.url).pathname !== '/ranking') return failure(404, 'not found');

  switch (request.method) {
    case 'GET':
      return answerWith(tenBest(db));
    case 'POST':
      return answerToPost(request, db);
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
    return readableByGame(env.GAME_ORIGIN, request, await answer(request, env.DB));
  },
} satisfies ExportedHandler<Cloudflare.Env>;
