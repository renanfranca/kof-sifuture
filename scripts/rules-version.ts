import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const ROOT = path.resolve(import.meta.dirname, '..');
const GAME_DIRECTORY = 'src/main/kof/sifuture/game';

function gameSourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return gameSourceFiles(full);
    return entry.name.endsWith('.kf') ? [full] : [];
  });
}

function normalizedRelative(base: string, file: string): string {
  return path.relative(base, file).split(path.sep).join('/');
}

export function rulesVersion(root = ROOT): string {
  const gameRoot = path.join(root, GAME_DIRECTORY);
  if (!statSync(gameRoot, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`game source directory is missing: ${gameRoot}`);
  }
  const files = gameSourceFiles(gameRoot).sort((first, second) =>
    normalizedRelative(gameRoot, first).localeCompare(normalizedRelative(gameRoot, second)));
  if (files.length === 0) {
    throw new Error(`no Kof sources found in game directory: ${gameRoot}`);
  }
  const digest = createHash('sha256');
  for (const file of files) {
    digest.update(normalizedRelative(gameRoot, file));
    digest.update('\0');
    digest.update(readFileSync(file));
    digest.update('\0');
  }
  return digest.digest('hex');
}

function main(argv: string[]): number {
  const { values } = parseArgs({
    args: argv,
    options: { root: { type: 'string' } },
  });
  process.stdout.write(`${rulesVersion(values.root ?? ROOT)}\n`);
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`error: ${(error as Error).message}\n`);
    process.exitCode = 1;
  }
}
