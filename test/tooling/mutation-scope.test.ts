import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mutationExclusions, mutationScope } from '../../scripts/mutation-scope.ts';

test('mutation scope retains changed production Kof behavior and excludes only the untraversable UI adapter', () => {
  const changed = [
    'README.md',
    'src/main/kof/sifuture/RankingModel.kf',
    'src/main/kof/sifuture/RankingSetting.kf',
    'src/main/kof/sifuture/RankingView.kf',
    'src/test/kof/sifuture/RankingModelJourney.kf',
  ];

  assert.deepEqual(mutationScope(changed), [
    'src/main/kof/sifuture/RankingModel.kf',
    'src/main/kof/sifuture/RankingSetting.kf',
  ]);
  assert.match(mutationExclusions.get('src/main/kof/sifuture/RankingView.kf')!, /SpawnStmt/);
  assert.match(mutationExclusions.get('src/main/kof/sifuture/RankingView.kf')!, /browser-ranking/);
});
