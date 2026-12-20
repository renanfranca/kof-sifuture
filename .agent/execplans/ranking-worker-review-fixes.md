# Ranking Worker review fixes

## Purpose and success

Two fixes on the branch `feat/ranking-worker`, found in the review of delivery 1 of `.agent/specifications/online-ranking-local-phase.md`. Both keep the Worker's HTTP behavior unchanged.

1. **Replace the frozen test package.** `ranking-worker/package.json` depends on `@cloudflare/vitest-pool-workers` 0.23.0. npm says: "@cloudflare/vitest-pool-workers has been renamed to @cloudflare/vitest-plugin. This package will not receive future updates." It pins the Worker to `wrangler` 4.124.0 and a `workerd` from August 2026, and deliveries 2 to 4 build on it. After this fix the Worker tests run through `@cloudflare/vitest-plugin`, StrykerJS still mutates through it, and the gate still passes with no surviving mutant.
2. **Run the Worker mutation for any Worker change.** `worker:mutation` in `scripts/check.mjs` skips unless a file under `ranking-worker/src/` changed. Deleting or weakening a test in `ranking-worker/test/`, or changing `ranking-worker/validation-cases.json` or a migration, skips mutation and lets mutants survive unseen. After this fix, a change to any tracked or untracked, not ignored, file under `ranking-worker/` runs StrykerJS (which still mutates all of `ranking-worker/src/`). With no change there, the step prints `SKIP (no Worker file changed against <base>)`.

## Context and limits

- Read `AGENTS.md` (no explanatory comments, TDD with `tdd-behavior-autonomous-quiet`, evidence in `.agent/tmp/`, the pull request removes this ExecPlan), then the Worker: `ranking-worker/package.json`, `vitest.config.ts`, `tsconfig.json`, `stryker.config.json`, `test/migrated-storage.ts`, `test/environment.d.ts`, `environment.d.ts`.
- Gate: `scripts/check.mjs` (`workerMutationStep`), `test/sensors/check.test.mjs` (stubbed gate tests; the Worker mutation tests are there), `scripts/git-changes.mjs` (`changedAgainstBase` already excludes ignored files such as `ranking-worker/node_modules/`, `.wrangler/` and `.stryker-tmp/`).
- The branch already holds delivery 1 (commits `c8079bb` and `0c4de60`). Its earlier ExecPlan, with the measured facts, is readable with `git show c8079bb:.agent/execplans/ranking-worker.md`. Notable: TypeScript 7 does not work with StrykerJS here (6.0.3 is used); StrykerJS needs `vitest.related: false`; `wrangler` was pinned to the exact version the test package bundled so tests and `wrangler dev` share one `workerd`.
- Measured while planning (2026-12-20, `npm view @cloudflare/vitest-plugin`): first release 1.0.0 on 2026-08-20; newest 1.13.0 on 2026-12-17; 1.10.3 is from 2026-12-03 and 1.10.4 from 2026-12-07. Version 1.10.1 has peer `vitest: ^4.1.0 || ^5.0.0`, depends on `miniflare` `5.20261127.1-beta`, does not list `wrangler` as a dependency, and exports `.` plus `./types` (`types/cloudflare-test.d.ts`).
- Out of scope: any HTTP behavior change, Vitest 5, TypeScript 7, the game, deliveries 2 to 4, opening the pull request.

## Milestones

### 1. Move the Worker tests to `@cloudflare/vitest-plugin`

Edits:

- `ranking-worker/package.json` and `package-lock.json`: remove `@cloudflare/vitest-pool-workers`; add `@cloudflare/vitest-plugin` at the newest version published at least 14 days before you install it (`npm view @cloudflare/vitest-plugin time`). Choose `wrangler` and `@cloudflare/workers-types` releases, also at least 14 days old, whose `workerd`/`miniflare` match what the plugin uses, so tests and `npm run ranking:worker` keep sharing one runtime; if no exact match exists, take the closest older `wrangler` and record the difference. Keep `vitest` 4.1.12, `typescript` 6.0.3 and StrykerJS 10.1.1 unless the plugin forces a change; record any forced change and why. Resolve the lockfile with `npm install --before=<date 14 days ago>` inside `ranking-worker/`, as the previous milestone did, so transitive packages respect the same rule.
- `ranking-worker/vitest.config.ts`, `tsconfig.json` (`types` entry `@cloudflare/vitest-plugin/types`), and any test import that names the old package: follow the plugin's own README in `ranking-worker/node_modules/@cloudflare/vitest-plugin/` for the current API. If `compatibility_date` in `wrangler.toml` must move to match the new `workerd`, move it and record it.
- `.agent/specifications/online-ranking-local-phase.md`, section Checks: name `@cloudflare/vitest-plugin` instead of `@cloudflare/vitest-pool-workers`, with a short note that the old package was renamed and frozen.
- `docs/desenvolvimento.md` and `.pt_BR.md`, `SENSORS.md`, `docs/ci-e-publicacao.md` and `.pt_BR.md`: replace the old package name wherever it appears (`git grep -n vitest-pool-workers` must find nothing outside the lockfile history).

Validation, recorded in `Progress` with the observed output:

```bash
cd ranking-worker && npm ci && npx tsc --noEmit -p tsconfig.json && npx vitest run && npx stryker run
```

Expected: type check clean; 50 tests pass (the same count as before; any difference must be explained); StrykerJS reports every mutant `Killed` or `Timeout`, none `Survived` or `NoCoverage`, exit 0.

Prove again that StrykerJS runs the tests inside `workerd` through the new plugin, the same way delivery 1 did: a throwaway test asserting `navigator.userAgent === 'Cloudflare-Workers'` must pass in StrykerJS' initial run, and a throwaway untested branch must make StrykerJS report `Survived` or `NoCoverage` and fail on `thresholds.break`. Delete both afterwards.

**If StrykerJS cannot run through `@cloudflare/vitest-plugin`, stop: restore the branch to its previous dependency state (`git checkout -- ranking-worker` and `npm ci` inside it), record what was tried and observed in `Progress`, keep milestone 2, and report to the maintainer that the migration is blocked.** Do not change the test runner.

Acceptance: the commands above pass, the `workerd` proof is recorded, and `git grep -n 'vitest-pool-workers' -- ':!ranking-worker/package-lock.json'` prints nothing.

### 2. Worker mutation runs for any Worker change

Behavior, test first in `test/sensors/check.test.mjs` through the existing stubbed project:

- A change only in a file under `ranking-worker/test/` runs StrykerJS (red today: the step skips).
- A change only in `ranking-worker/validation-cases.json` runs StrykerJS.
- A change only outside `ranking-worker/` gives `worker:mutation  SKIP (no Worker file changed against main)`; with `--since HEAD`, the base named is `HEAD`.
- The existing test where a change under `ranking-worker/src/` runs StrykerJS keeps passing.

Edits: `scripts/check.mjs` (`workerMutationStep`: test the prefix `ranking-worker/` and the new SKIP text), `test/sensors/check.test.mjs` (new cases; update the existing SKIP text assertion in the same change, since it describes the same contract, and record that choice), and every place that documents the old rule: `SENSORS.md`, `.agent/README.md`, `docs/desenvolvimento.md` and `.pt_BR.md` (find them with `git grep -n -e 'ranking-worker/src' -e 'Worker source' -e 'código do Worker'`, then reread each paragraph).

Acceptance: the new tests fail before the change for the reason above and pass after; `npm run test:sensors` passes.

## Progress

- [x] Milestone 1: `@cloudflare/vitest-plugin`, StrykerJS proof (2026-12-20). The migration is not blocked.
  - Versions and `npm view <package> time`: `@cloudflare/vitest-plugin` 1.10.3 (2026-12-03T19:46:46Z; 1.10.4 is from 2026-12-07, 13 days old), `wrangler` 4.171.0 (2026-12-03T19:48:52Z), `@cloudflare/workers-types` 5.20261201.1 (2026-12-01T23:30:49Z). The plugin and `wrangler` both pin `miniflare` 5.20261201.0-beta and so `workerd` 1.20261201.1: an exact match. `vitest`, `typescript`, StrykerJS and `compatibility_date` did not change.
  - Lockfile: `npm install --before=2026-12-06`, then `npm dedupe --before=2026-12-06`, because the first left two identical copies of `workerd`, `miniflare` and `esbuild`. All 359 locked package versions were checked against the registry: none is newer than 14 days; `dedupe` added none.
  - The plugin keeps the API (`cloudflareTest`, `readD1Migrations`, `cloudflare:test`), so only the package name changed in `vitest.config.ts` and `tsconfig.json`. No test changed.
  - On the final lockfile: `npm ci` exit 0; `tsc` exit 0; `vitest run` 3 files, 50 tests passed; `stryker run` 88 killed, 0 survived, 0 without coverage, exit 0, 13 s.
  - `workerd` proof: the test asserting `navigator.userAgent === 'Cloudflare-Workers'` passed in StrykerJS' initial run ("Initial test run succeeded. Ran 52 tests"); the untested branch gave 2 `Survived` and 2 `NoCoverage`, "Final mutation score 95.83 under breaking threshold 100", exit 1. Probe deleted.
- [x] Milestone 2: Worker mutation for any Worker change (2026-12-20). Cycles in `test/sensors/check.test.mjs`, each red with `docs` as the last call instead of `worker stryker in ranking-worker run`, unless noted:
  - only a Worker test changed. This replaces the test that expected a skip for the same change, since it describes the same contract;
  - only a Worker test deleted. The plan's purpose names deletion, but the prefix alone did not cover it: `changedAgainstBase` dropped deleted files. It now reports them, and `changedKofFiles` keeps the filter for files that exist;
  - only a Worker test moved out of `ranking-worker/`: Git reported just the new path, so the comparison uses `--no-renames`;
  - only a file outside the Worker changed: the red showed the old text `no Worker source changed against main`. The `--since HEAD` assertion changed in the same cycle, since it describes the same contract;
  - only `validation-cases.json` changed: green at once, from the same prefix.
- [x] Final validation (2026-12-20, working tree of the commits): `npm ci` in both directories exit 0; `npm run test:sensors` 159 passed; `npm run check` `CHECK: PASS` with `worker:types`, `worker:tests` and `worker:mutation` all `PASS`; `npm run check:task` `CHECK:TASK: PASS`; `bash tests/ci-contract.sh` exit 0; `git grep -n 'vitest-pool-workers' -- ':!ranking-worker/package-lock.json'` prints nothing.
  - Manual procedure in a pseudo terminal: `POST` answered `[{"name":"ANA","score":3300}]`; after `Ctrl+C` (exit 0, port closed) and a restart, `GET` answered the same; every listening address was 127.0.0.1.
  - Gap: the `Ranking Worker` CI job runs only when the pull request is opened.
- [x] Remove this ExecPlan in the last commit of the branch

## Validation

Executor obligations: recheck each expectation against this plan and the specification, separately from whether a test demonstrates it; record for each criterion the command, the observed result and the test name or excerpt; record gaps and failures before delivery. Each TDD red must fail for the behavior under test; record expected and observed failure.

| Criterion | Planned evidence |
| --- | --- |
| Old package gone, new one in use | `ranking-worker/package.json`, the `git grep` above |
| Versions respect the 14 day rule | `npm view <package> time` lines for each chosen version, in `Progress` |
| Tests still run inside `workerd`; StrykerJS works | Milestone 1 proof output |
| No HTTP behavior change | Same 50 Worker tests pass without edits to their assertions |
| Mutation runs for any Worker file | Milestone 2 tests |
| `npm run ranking:worker` still works | Manual procedure below |

Manual procedure (save output to `.agent/tmp/ranking-worker-fixes/`): `rm -rf .agent/tmp/ranking-d1`, `npm run ranking:worker`, then `curl -s -X POST --data '{"name":"ANA","score":3300}' http://127.0.0.1:8787/ranking` answers `[{"name":"ANA","score":3300}]`; after `Ctrl+C` and a restart, `curl -s http://127.0.0.1:8787/ranking` still lists it.

Final validation from the repository root on the final commit:

```bash
npm ci
npm ci --prefix ranking-worker
npm run test:sensors
npm run check
npm run check:task
bash tests/ci-contract.sh
git status --porcelain --untracked-files=all
```

Expected: `test:sensors` passes; `CHECK: PASS` with `worker:types`, `worker:tests` and `worker:mutation` all `PASS` (mutation runs, since the branch changes `ranking-worker/` against `main`); `CHECK:TASK: PASS`; `tests/ci-contract.sh` passes (download `yq` v4 into `.agent/tmp/` if missing); `git status` clean.
