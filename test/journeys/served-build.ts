import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { build, PreparationError } from '../../scripts/kof-project.ts';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
};

function servedFile(directory: string, request: IncomingMessage): string | undefined {
  const requested = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
  const file = path.join(directory, path.normalize(requested));
  if (file !== directory && !file.startsWith(directory + path.sep)) return undefined;
  const status = statSync(file, { throwIfNoEntry: false });
  if (status?.isDirectory()) return servedFile(directory, { url: path.posix.join(requested, 'index.html') } as IncomingMessage);
  return status?.isFile() ? file : undefined;
}

function answer(directory: string, request: IncomingMessage, response: ServerResponse): void {
  const file = servedFile(directory, request);
  if (file === undefined) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}

export type ServedBuildOptions = { kof?: string; root?: string; fixture?: string; modelOnly?: boolean; assets?: string[] };

export async function servedBuild<T>(options: ServedBuildOptions, use: (url: string) => Promise<T>): Promise<T> {
  const temporary = mkdtempSync(path.join(tmpdir(), 'sifuture-browser-'));
  try {
    const web = path.join(temporary, 'web');
    const code = build({ output: web, ...options });
    if (code !== 0) throw new PreparationError(`Kof build failed with exit status ${code}`);
    const server = createServer((request, response) => answer(web, request, response));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      return await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
