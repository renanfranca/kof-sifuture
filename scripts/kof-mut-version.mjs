import { spawnSync } from 'node:child_process';

export const MINIMUM_KOF_MUT = '0.2.0';
export const REINSTALL_KOF_MUT = 'cd ~/projects/kof-mut && ./install.sh';

const VERSION = /^KofMut (\d+)\.(\d+)\.(\d+)/;

export function kofMutVersionLine(executable = 'kof-mut') {
  const run = spawnSync(executable, ['--version'], { encoding: 'utf8' });
  if (run.error) return null;
  return `${run.stdout}\n${run.stderr}`.split('\n').map((line) => line.trim()).find(Boolean) ?? null;
}

export function kofMutVersion(line) {
  const found = line?.match(VERSION);
  if (!found) return { readable: false };

  const numbers = found.slice(1).map(Number);
  const minimum = MINIMUM_KOF_MUT.split('.').map(Number);
  const differing = numbers.findIndex((number, at) => number !== minimum[at]);
  return { readable: true, name: found[0], sufficient: differing === -1 || numbers[differing] > minimum[differing] };
}
