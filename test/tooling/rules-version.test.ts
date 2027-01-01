import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { rulesVersion } from '../../scripts/rules-version.ts';
import { aFakeKof, aKofProject, aSpace, recordOf, runKofProject, twoFileSources } from './kof-project-harness.ts';

function temporaryProject(t: test.TestContext, files: Record<string, string>): string {
  const root = path.join(tmpdir(), `sifuture-rules-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(root, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [relativePath, content] of Object.entries(files)) {
    const full = path.join(root, relativePath);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

test('rulesVersion is deterministic and changes only when engine files under game change', (t) => {
  const root = temporaryProject(t, {
    'src/main/kof/sifuture/game/Rules.kf': 'package sifuture.game\nclass Rules { static final Int STEP_MS = 30 }\n',
    'src/main/kof/sifuture/ScreenTexts.kf': 'package sifuture\nclass ScreenTexts {}\n',
    'src/main/kof/sifuture/screens/Credits.kf': 'package sifuture.screens\nclass Credits {}\n',
    'web/page.css': 'body { color: white; }\n',
  });

  const initial = rulesVersion(root);
  const repeated = rulesVersion(root);

  assert.match(initial, /^[0-9a-f]{64}$/);
  assert.equal(repeated, initial);

  writeFileSync(path.join(root, 'web/page.css'), 'body { color: black; }\n');
  writeFileSync(path.join(root, 'src/main/kof/sifuture/ScreenTexts.kf'), 'package sifuture\nclass ScreenTexts { String title = "hi" }\n');
  writeFileSync(path.join(root, 'src/main/kof/sifuture/screens/Credits.kf'), 'package sifuture.screens\nclass Credits { Int steps = 0 }\n');
  assert.equal(rulesVersion(root), initial);

  writeFileSync(path.join(root, 'src/main/kof/sifuture/game/Rules.kf'), 'package sifuture.game\nclass Rules { static final Int STEP_MS = 31 }\n');
  const afterEdit = rulesVersion(root);
  assert.notEqual(afterEdit, initial);

  writeFileSync(path.join(root, 'src/main/kof/sifuture/game/Extra.kf'), 'package sifuture.game\nclass Extra {}\n');
  assert.notEqual(rulesVersion(root), afterEdit);
});

test('rulesVersion rejects a missing or empty game directory', (t) => {
  const missing = temporaryProject(t, {});
  const empty = temporaryProject(t, { 'src/main/kof/sifuture/game/README.txt': 'not kof' });

  assert.throws(() => rulesVersion(missing), /game/);
  assert.throws(() => rulesVersion(empty), /game/);
});

test('ranking build injects rulesVersion into the prepared RankingSetting without editing the source file', (t) => {
  const space = aSpace(t);
  const setting = [
    'package sifuture',
    'class RankingSetting {',
    '    static final Bool ON = false',
    '    static final String ADDRESS = "http://127.0.0.1:8787/ranking"',
    '    static final String RULES_VERSION = "dev"',
    '}',
    '',
  ].join('\n');
  const root = aKofProject(space, {
    ...twoFileSources,
    'src/main/kof/sifuture/game/Rules.kf': 'package sifuture.game\nclass Rules { static final Int STEP_MS = 30 }\n',
    'src/main/kof/sifuture/RankingSetting.kf': setting,
  });
  const expected = rulesVersion(root);
  const kof = aFakeKof(space, { artifacts: 'new' });

  const run = runKofProject(root, ['build', '--output', path.join(space, 'web'), '--ranking', '--kof', kof]);

  assert.equal(run.code, 0, run.err);
  const prepared = readFileSync(path.join(recordOf(space), 'tree/sifuture/RankingSetting.kf'), 'utf8');
  assert.match(prepared, /ON = true/);
  assert.ok(prepared.includes(`static final String RULES_VERSION = "${expected}"`), prepared);
  assert.equal(readFileSync(path.join(root, 'src/main/kof/sifuture/RankingSetting.kf'), 'utf8'), setting);
});
