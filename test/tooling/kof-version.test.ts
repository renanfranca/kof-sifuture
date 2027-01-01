import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { checkKofVersion, KOF_VERSION_FILE, readExpectedKofVersion, readInstalledKofVersion } from '../../scripts/kof-version.ts';

function withTempDir(use: (dir: string) => void): void {
  const dir = mkdtempSync(path.join(tmpdir(), 'sifuture-kof-version-'));
  try {
    use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function writeExecutable(dir: string, name: string, script: string): string {
  const file = path.join(dir, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, `#!/usr/bin/env bash\n${script}\n`);
  chmodSync(file, 0o755);
  return file;
}

test('readExpectedKofVersion reads a valid single-line version and rejects missing or malformed files', () => {
  withTempDir((dir) => {
    assert.deepEqual(readExpectedKofVersion(dir), { ok: false, detail: `missing ${KOF_VERSION_FILE}` });

    writeFileSync(path.join(dir, KOF_VERSION_FILE), '0.8.1\n');
    assert.deepEqual(readExpectedKofVersion(dir), { ok: true, version: '0.8.1' });

    writeFileSync(path.join(dir, KOF_VERSION_FILE), '  1.0.0-RC-1  \r\n');
    assert.deepEqual(readExpectedKofVersion(dir), { ok: true, version: '1.0.0-RC-1' });

    for (const bad of ['', '   \n', '0.8.1\n0.9.0\n', 'v0.8.1\n', '0.8.1 beta\n']) {
      writeFileSync(path.join(dir, KOF_VERSION_FILE), bad);
      assert.deepEqual(readExpectedKofVersion(dir), { ok: false, detail: `invalid ${KOF_VERSION_FILE}` });
    }
  });
});

test('readInstalledKofVersion parses kof version output and reports missing, failing, or unexpected output', () => {
  withTempDir((dir) => {
    const valid = writeExecutable(dir, 'kof-ok', "printf 'kof 0.8.1\\n'");
    assert.deepEqual(readInstalledKofVersion(valid), { ok: true, version: '0.8.1' });

    const failing = writeExecutable(dir, 'kof-fail', "printf 'broken\\n' >&2\nexit 3");
    assert.deepEqual(readInstalledKofVersion(failing), { ok: false, detail: `${failing} version exited 3` });

    const weird = writeExecutable(dir, 'kof-weird', "printf 'version 0.8.1\\n'");
    assert.deepEqual(readInstalledKofVersion(weird), { ok: false, detail: 'unexpected kof version output: version 0.8.1' });

    const missing = path.join(dir, 'no-such-kof');
    const result = readInstalledKofVersion(missing);
    assert.equal(result.ok, false);
    assert.match(result.detail, /^cannot run /);
  });
});

test('checkKofVersion compares .kof-version against the selected executable', () => {
  withTempDir((dir) => {
    writeFileSync(path.join(dir, KOF_VERSION_FILE), '0.8.1\n');
    const matching = writeExecutable(dir, 'kof-match', "printf 'kof 0.8.1\\n'");
    const other = writeExecutable(dir, 'kof-other', "printf 'kof 1.0.0-RC-1\\n'");

    assert.deepEqual(checkKofVersion(dir, matching), { ok: true, expected: '0.8.1', actual: '0.8.1' });
    assert.deepEqual(checkKofVersion(dir, other), {
      ok: false,
      expected: '0.8.1',
      actual: '1.0.0-RC-1',
      detail: 'expected kof 0.8.1 from .kof-version, found kof 1.0.0-RC-1',
    });
  });
});
