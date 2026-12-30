import { readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { parseArgs } from 'node:util';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

function requestedPath(request: IncomingMessage): string | undefined {
  try {
    const requested = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
    return requested.includes('\0') ? undefined : requested;
  } catch {
    return undefined;
  }
}

function servedFile(directory: string, requested: string): string | undefined {
  const file = path.join(directory, path.normalize(requested));
  if (file !== directory && !file.startsWith(directory + path.sep)) return undefined;
  const status = statSync(file, { throwIfNoEntry: false });
  if (status?.isDirectory()) return servedFile(directory, path.posix.join(requested, 'index.html'));
  return status?.isFile() ? file : undefined;
}

function answer(directory: string, request: IncomingMessage, response: ServerResponse): void {
  const requested = requestedPath(request);
  const file = requested === undefined ? undefined : servedFile(directory, requested);
  if (file === undefined) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}

export function buildServer(directory: string): Server {
  return createServer((request, response) => answer(directory, request, response));
}

const USAGE = 'usage: serve-build.ts [-h] <directory> [--port PORT]\n';

class UsageError extends Error {}

function parsedCommandLine(argv: string[]) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { help: { type: 'boolean', short: 'h' }, port: { type: 'string', default: '8766' } },
    });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const { values, positionals } = parsed;
  if (values.help) return { help: true as const };
  const [directory, ...extra] = positionals;
  if (directory === undefined) throw new UsageError('the following arguments are required: directory');
  if (extra.length > 0) throw new UsageError(`unrecognized arguments: ${extra.join(' ')}`);
  if (!/^\d+$/.test(values.port) || Number(values.port) > 65535) throw new UsageError(`argument --port: invalid port: '${values.port}'`);
  return { help: false as const, directory: path.resolve(directory), port: Number(values.port) };
}

function refuse(message: string): void {
  process.stderr.write(`error: ${message}\n`);
  process.exitCode = 1;
}

function serve(directory: string, port: number): void {
  if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
    refuse(`${directory} is not a directory`);
    return;
  }
  const server = buildServer(directory);
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EADDRINUSE') throw error;
    refuse(`port ${port} is in use`);
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`serving ${directory} at http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  });
}

function main(argv: string[]): void {
  let commandLine;
  try {
    commandLine = parsedCommandLine(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`${USAGE}serve-build.ts: error: ${error.message}\n`);
    process.exitCode = 2;
    return;
  }
  if (commandLine.help) {
    process.stdout.write(USAGE);
    return;
  }
  serve(commandLine.directory, commandLine.port);
}

if (import.meta.main) main(process.argv.slice(2));
