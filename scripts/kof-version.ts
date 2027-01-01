import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const KOF_VERSION_FILE = '.kof-version';
export const KOF_VERSION_PATTERN = /^[0-9][A-Za-z0-9.+-]*$/;

type VersionRead = { ok: true; version: string } | { ok: false; detail: string };

export type KofVersionCheck =
  | { ok: true; expected: string; actual: string }
  | { ok: false; expected?: string; actual?: string; detail: string };

export function readExpectedKofVersion(root: string): VersionRead {
  const file = path.join(root, KOF_VERSION_FILE);
  if (!existsSync(file)) return { ok: false, detail: `missing ${KOF_VERSION_FILE}` };
  const lines = readFileSync(file, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length !== 1 || !KOF_VERSION_PATTERN.test(lines[0])) return { ok: false, detail: `invalid ${KOF_VERSION_FILE}` };
  return { ok: true, version: lines[0] };
}

export function readInstalledKofVersion(executable: string): VersionRead {
  const run = spawnSync(executable, ['version'], { encoding: 'utf8' });
  if (run.error) return { ok: false, detail: `cannot run ${executable}: ${run.error.message}` };
  if (run.status !== 0) return { ok: false, detail: `${executable} version exited ${run.status}` };
  const line = `${run.stdout ?? ''}`.split(/\r?\n/).map((entry) => entry.trim()).find(Boolean) ?? '';
  const match = line.match(/^kof ([0-9][A-Za-z0-9.+-]*)$/);
  if (!match) return { ok: false, detail: `unexpected kof version output: ${line || '(empty)'}` };
  return { ok: true, version: match[1] };
}

export function checkKofVersion(root: string, executable = process.env.KOF || 'kof'): KofVersionCheck {
  const expected = readExpectedKofVersion(root);
  if (!expected.ok) return { ok: false, detail: expected.detail };
  const actual = readInstalledKofVersion(executable);
  if (!actual.ok) return { ok: false, expected: expected.version, detail: actual.detail };
  if (actual.version !== expected.version) {
    return {
      ok: false,
      expected: expected.version,
      actual: actual.version,
      detail: `expected kof ${expected.version} from ${KOF_VERSION_FILE}, found kof ${actual.version}`,
    };
  }
  return { ok: true, expected: expected.version, actual: actual.version };
}
