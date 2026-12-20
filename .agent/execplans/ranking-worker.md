# Ranking Worker (online ranking, delivery 1)

## Purpose and success

Deliver the server side of the online ranking: a Cloudflare Worker in TypeScript, backed by a local D1 database, that answers `GET /ranking` and `POST /ranking` exactly as `.agent/specifications/online-ranking-local-phase.md` defines. This is delivery 1 of 4 in that specification. The game does not change in this delivery.

Success, observable by the maintainer:

- `npm run check` runs the Worker's type check, its tests inside `workerd` and StrykerJS mutation, and passes with no surviving Worker mutant.
- `npm run ranking:worker` starts the Worker on `http://127.0.0.1:8787` with its migrations applied and its D1 data under `.agent/tmp/`. A score posted with `curl` is listed again after `Ctrl+C` and a restart.
- A new CI job runs the Worker's type check and tests on every pull request.

The specification is the source of truth for every rule below. When this plan and the specification disagree, the specification wins; record the discrepancy in `Progress` and stop to ask.

## Context and limits

Read before starting:

- `.agent/specifications/online-ranking-local-phase.md`, sections Architecture, Running locally, Storage, Request format, Shared validation cases and Checks. Delivery 1 covers only the Worker.
- `AGENTS.md`: no explanatory code comments (this includes `// Stryker disable` comments), TDD with the `tdd-behavior-autonomous-quiet` skill, evidence in `.agent/tmp/`, and this ExecPlan is removed by the pull request that completes the work.
- `scripts/check.mjs` (the gate and its step list), `test/sensors/check.test.mjs` (asserts the exact call order of the steps with stubs), `scripts/git-changes.mjs` (`changedAgainstBase`, used to scope by changed files), `scripts/mutation-step.mjs` (how the Kof mutation step reports PASS, SKIP and FAIL).
- `.github/workflows/kof-ci-and-pages.yml`, job `test`, for the pinned `actions/checkout` and `actions/setup-node` (Node 24) actions to reuse.
- `SENSORS.md`, `.agent/README.md`, `docs/desenvolvimento.md` and `docs/ci-e-publicacao.md` with their `.pt_BR.md` translations.

Fixed by the specification:

- The Worker lives in its own directory with its own `package.json`, `package-lock.json`, `tsconfig.json`, `wrangler.toml`, D1 migrations and tests. The root `package.json` dependencies do not change. The directory MUST stay outside the root `tsconfig.json` `include` (`scripts/**/*.ts`, `test/**/*.ts`).
- Game origin `http://127.0.0.1:8766`, Worker `127.0.0.1:8787`, both only on `127.0.0.1`.
- Out of scope here: the feature flag, the game screens, sending from the game, the menu option, the combined game-and-Worker command (delivery 2), deploying to Cloudflare.

Measured while planning (2026-12-19, `npm view`):

- `@cloudflare/vitest-pool-workers` 0.23.0 (released 2026-10-07) requires `vitest ^4.1.0`; the newest Vitest 4 is 4.1.12 (2026-10-15). Vitest 5.1.2 is newer but not supported by the pool.
- `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` are at 10.2.0; the runner accepts `vitest >=2.0.0`.
- Whether StrykerJS works with the Workers Vitest pool is not known. The specification makes it the first thing delivery 1 verifies.

## Decisions

- **Directory `ranking-worker/`.** A plain name next to `src/`, `scripts/` and `test/`. The shared validation file is `ranking-worker/validation-cases.json`, so delivery 3's Kof tests read it from there.
- **Worker mutation runs only when Worker source changed** (maintainer decision, 2026-12-19). Like the Kof mutation step, `worker:mutation` reports `SKIP` when no file under `ranking-worker/src/` changed against the comparison base (`main`, or `HEAD` with `--since HEAD`), using `changedAgainstBase`. When any changed, StrykerJS mutates all of `ranking-worker/src/`, which is small. The Worker's type check and tests always run.
- **Delivery 1 ships a Worker-only local command** (maintainer decision, 2026-12-19). `npm run ranking:worker` at the root applies the D1 migrations locally and starts `wrangler dev`. The single command that also serves the game with the ranking on comes in delivery 2, where the flag exists.
- **A missing Worker install fails the gate with the fix in the message.** If `ranking-worker/node_modules` is absent, `worker:types` reports `FAIL (ranking-worker dependencies missing: run npm ci --prefix ranking-worker)` and the gate stops. The gate never installs packages or touches the network. Consequence: every checkout must run that command once before committing; the development guide says so.
- **Error bodies.** 400 answers `{"error": "invalid entry"}` (also for invalid JSON), 500 answers `{"error": "storage unavailable"}`, 404 answers `{"error": "not found"}`, 405 answers `{"error": "method not allowed"}` with an `Allow: GET, POST, OPTIONS` header. The game only looks at the status; fixed texts keep the tests exact.
- **Shared validation file format.** A JSON array of flat objects, so delivery 3 can decode it into a list of a Kof class without nested or nullable fields:

  ```json
  {"description": "name of 8 characters", "body": "{\"name\":\"ABCDEFGH\",\"score\":10}", "accepted": true, "storedName": "ABCDEFGH", "storedScore": 10}
  ```

  `body` is the raw request body text, which is what makes "invalid JSON" and "a body that is an array" expressible. A refused case has `"accepted": false`, `"storedName": ""` and `"storedScore": 0`.
- **Length is counted in Unicode code points** (`[...trimmed].length`): `José` is 4 characters precomposed and 5 with a combining accent, both within the limit, and an emoji is 1. Kof's `length` on the JVM counts UTF-16 units, so delivery 3 must not use it alone; the shared file has a case that tells the two apart. "Surrounding spaces" means `String.prototype.trim`. Control characters are `\p{Cc}`.

## Milestones

### 1. Prove the toolchain, StrykerJS first

Behavior: one trivial Worker test runs inside `workerd`, and StrykerJS mutates Worker code through that same Vitest pool, killing a mutant a test catches and reporting a survivor a test misses.

Edits:

- `ranking-worker/package.json` with exact versions, no ranges: `wrangler`, `@cloudflare/vitest-pool-workers` 0.23.0, `vitest` 4.1.12, `typescript`, the Workers types (`@cloudflare/workers-types` or `wrangler types` output, whichever the pool documents), `@stryker-mutator/core` and `@stryker-mutator/vitest-runner`. Every chosen version MUST have been published at least 14 days before you install it (`npm view <package> time`) and satisfy the peer ranges of the others. Record the chosen versions in `Progress`.
- `ranking-worker/package-lock.json` from `npm install` in that directory.
- `ranking-worker/tsconfig.json`, `ranking-worker/wrangler.toml` (D1 binding, `[vars]` with the game origin), `ranking-worker/vitest.config.ts` using the Workers pool and isolated storage, `ranking-worker/stryker.config.json` (vitest runner, `mutate: ["src/**/*.ts"]`, `thresholds.break: 100`, reporters without an HTML report, temp dir inside `ranking-worker/` and ignored by Git).
- `.gitignore`: `ranking-worker/.wrangler/` and the Stryker temp directory. `node_modules/` already matches at any depth.

Validation (record the commands and observed output in `Progress`):

```bash
npm ci --prefix ranking-worker
cd ranking-worker && npx vitest run && npx stryker run
```

To prove StrykerJS really runs the tests inside `workerd`, use a throwaway module with one tested branch and one untested branch: Stryker MUST report the tested mutant `Killed` and the untested one `Survived` or `NoCoverage`, and fail because of `thresholds.break`. Then delete the throwaway module and test.

Acceptance: both outcomes observed. **If StrykerJS cannot run the Workers pool (it errors, silently uses Node instead of `workerd`, or reports every mutant without running tests), stop here, record what was tried and observed in `Progress`, and report to the maintainer. Do not continue to milestone 2, do not swap the test runner, and do not commit.** This stop comes from the specification.

### 2. Routing, methods and CORS

Behavior, each checked through `SELF.fetch` (or the pool's current equivalent) in a Vitest test:

- `GET /other` → 404 with `{"error": "not found"}`.
- `PUT /ranking` and `DELETE /ranking` → 405 with the `Allow` header.
- `OPTIONS /ranking` → 204, empty body.
- A request with `Origin: http://127.0.0.1:8766` gets `Access-Control-Allow-Origin: http://127.0.0.1:8766` on `GET`, `POST` (success and 400) and `OPTIONS`; `OPTIONS` also allows `GET, POST, OPTIONS` and `Content-Type`. Responses carry `Vary: Origin`.
- A request with `Origin: http://evil.example` and one with no `Origin` get no `Access-Control-Allow-Origin` header at all.
- The origin comes from the `wrangler.toml` variable, not from a constant in code: a test with a different configured origin (the pool allows overriding bindings per test or per project) sees the header follow the variable.

Edits: `ranking-worker/src/` entry module and whatever small modules the tests drive out; `ranking-worker/test/`.

### 3. Validation and the shared cases file

Behavior: `POST /ranking` refuses every invalid entry with 400 `{"error": "invalid entry"}` and stores nothing; accepts valid entries.

Edits: `ranking-worker/validation-cases.json` and a test that, for each case, posts `body` with `Content-Type: text/plain` and asserts status 200 plus exactly one stored row `(storedName, storedScore)` when `accepted`, or status 400 plus zero rows when not. Each case runs against empty storage.

The file MUST contain at least (from the specification, plus both sides of every limit):

- Refused: empty name; name of only spaces; name of 9 characters; a line break inside the name; name given as a number; score 0; score 1000000; score 1.5; score `"10"`; score `true`; name missing; score missing; body `[]` (an array); body `{` (invalid JSON).
- Accepted: name of 1 character; name of 8 characters; `José`; `<b>X</b`; score 1; score 999999; an extra field (`{"name":"ANA","score":3300,"extra":1}`, stored without the field); a name with surrounding spaces (`"  ANA "`, stored as `ANA`).

A separate assertion confirms the request is read as JSON with `Content-Type: text/plain`, `application/json` and no `Content-Type` alike.

### 4. Storage and ordering

Behavior:

- Empty database: `GET /ranking` → 200 `[]`.
- After a valid `POST`: 200 with the updated array, the new entry included, objects with exactly `name` and `score`.
- Eleven stored entries, two of them tied: `GET` returns exactly ten, highest score first, the earlier of the tied pair before the later one, and the lowest of the eleven absent. Arrange the tie so arrival order differs from insertion of a different sort key (for example, the later-arriving tied entry has the alphabetically smaller name), so a sort by name would fail.
- Five simultaneous `POST`s (`Promise.all`) all answer 200 and all five rows are stored.
- With the table dropped in the isolated test database, `GET` and `POST` answer 500 `{"error": "storage unavailable"}`.

Edits: `ranking-worker/migrations/0001_*.sql` (one table: an autoincrement integer id giving arrival order, `name`, `score`), the storage code (one `INSERT` per entry; ordering by `score DESC, id ASC LIMIT 10` in the query), tests. Migrations are applied in the Vitest setup with the pool's migration helpers, so every test file starts from isolated, migrated storage.

### 5. Gate, local command and CI

Behavior:

- `npm run check` runs, in this order: the current steps up to `tooling tests`, then `worker:types` and `worker:tests`, then the current steps through `mutation`, then `worker:mutation` last. `npm run check:task` inherits them.
- `worker:types` runs the Worker's `tsc --noEmit -p ranking-worker/tsconfig.json`; `worker:tests` runs its Vitest suite once (not in watch mode); `worker:mutation` runs StrykerJS from `ranking-worker/`.
- `worker:mutation` is `SKIP (no Worker source changed against <base>)` when nothing under `ranking-worker/src/` changed, and `FAIL` when any mutant survives or has no coverage.
- Missing `ranking-worker/node_modules` gives the `FAIL` message from Decisions.
- `npm run ranking:worker` applies migrations with `--local` and starts `wrangler dev --ip 127.0.0.1 --port 8787`, both persisting to `.agent/tmp/ranking-d1/`.
- New CI job `Ranking Worker` in `.github/workflows/kof-ci-and-pages.yml`: `ubuntu-24.04`, the same pinned `actions/checkout` (with `ref: ${{ github.sha }}`, `persist-credentials: false`) and `actions/setup-node` with Node 24 as job `test`, then `npm ci`, type check and tests inside `ranking-worker/`. It does not depend on `resolve-kof`, runs no StrykerJS, and `build-pages` does not need it.

Edits:

- `scripts/check.mjs`: the three steps. Invoke the Worker's tools by path with `node`, as `types:tooling` already does with the root `tsc`, so `test/sensors/check.test.mjs` can stub them with files under `ranking-worker/node_modules/`.
- `test/sensors/check.test.mjs`: write the failing test first for each new behavior: the new call order; `worker:mutation` skipped with no Worker change and run with one; a failing `worker:tests` stopping the gate before the Kof tests; the missing-install message. Update the existing order assertions in the same change, since they describe the same contract (record that choice in `Progress`, per `AGENTS.md`).
- Root `package.json`: script `ranking:worker` delegating to the Worker's own `dev` script. No dependency changes.
- `ranking-worker/package.json` scripts: `dev`, and whatever the gate and CI call.
- The workflow file.

### 6. Documentation and notes

- `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`: a "Ranking Worker" section: one-time `npm ci --prefix ranking-worker`, `npm run ranking:worker`, a `curl` session (`POST` an entry, `GET` the list), where the local data lives and how to reset it (delete `.agent/tmp/ranking-d1/`), and how to run its tests and mutation alone. Update the "Quality sensors" paragraph listing the gate.
- `SENSORS.md`: the three new steps, their order, the mutation scope rule and the missing-install failure.
- `docs/ci-e-publicacao.md` and `.pt_BR.md`: the new job under "Checks".
- `.agent/README.md` "Validate": mention the Worker steps and the one-time install. Rewrite the paragraph; do not append.
- Keep the specification unchanged; it stays until delivery 4.

## Progress

- [x] Milestone 1: toolchain and StrykerJS proof. Versions: `wrangler` 4.124.0 (the exact one the pool depends on, so tests and `dev` share `workerd` 1.20260815.1), `@cloudflare/vitest-pool-workers` 0.23.0, `@cloudflare/workers-types` 5.20260815.1, `vitest` 4.1.12, `@stryker-mutator/core` and `vitest-runner` 10.1.1 (10.2.0 was two days old on 2026-12-20), `typescript` 6.0.3. The lockfile was resolved with `--before=2026-12-05`, so transitive packages also respect the 14 days.
  - TypeScript 7.0.2 does not work here: StrykerJS calls `ts.parseConfigFileTextToJson`, which the native compiler no longer exports. The specification lets the Worker choose its own version.
  - StrykerJS needs `vitest.related: false`, because the tests reach the Worker through `exports` and import no source file. `concurrency` is 4; the default started 31 processes.
  - Probe: a test asserting `navigator.userAgent === 'Cloudflare-Workers'` passed in StrykerJS' initial run; 12 mutants `Killed`, 3 `Survived`, 1 `NoCoverage`, "Final mutation score 75.00 under breaking threshold 100", exit 1. Probe deleted.
  - npm marks `@cloudflare/vitest-pool-workers` as renamed to `@cloudflare/vitest-plugin`, with no further updates. Kept, since the specification names it; the maintainer decides on the migration.
- [x] Milestone 2: routing, methods and CORS. Reds observed: 200 instead of 404; 404 instead of 405; 405 instead of 204; null instead of the allow header; allow headers present for other origins; null for the overridden origin. CORS on `GET`, `POST`, 400 and 500 was green at once (one function adds the headers to every answer); mutation proves those tests.
- [x] Milestone 3: validation and shared cases file, done after the storage core of milestone 4 because "stores nothing" needs a `POST` that stores. Reds observed: untrimmed names stored; 200 or 500 instead of 400 for names, scores and unusable bodies; 400 instead of 200 for a name of 8 emoji while length counted UTF-16 units. Cases added beyond the required list: `null` body, trimmed name of 8 characters, name of 8 emoji. Content-Type test green at once.
- [x] Milestone 4: storage and ordering. Reds observed: 405 instead of 200 for `GET` and `POST`; insertion order instead of score order; uncaught `D1_ERROR` instead of 500; an entry stored although its `POST` answered 500. That last one made insert and list one `batch` transaction, so a retry cannot repeat an entry. The simultaneous posts test was green at once.
  - Evidence: `npx vitest run` 50 passed; `npx stryker run` 88 of 88 killed in 13 s, exit 0.
- [x] Milestone 5: gate, local command and CI. Reds observed in `test/sensors/check.test.mjs`: the two Worker calls missing from the order; the missing-install message absent; no `worker:mutation` line; StrykerJS not called after a source change. The test that a red Worker suite stops the gate was green at once. The existing order assertion was extended in the same change, because it describes the same contract.
  - In an interactive terminal `wrangler d1 migrations apply` waits for a confirmation, so the `dev` script sets `CI=true` for that step only. `send_metrics = false` turns off Wrangler's usage reports.
- [x] Milestone 6: documentation and notes, in both languages.
- [x] Final validation and acceptance evidence (2026-12-20, working tree of the first commit):
  - `npm ci`, `npm ci --prefix ranking-worker`: exit 0. `npm run test:sensors`: 155 passed. `npm run check`: `CHECK: PASS` in 64 s, with `worker:types`, `worker:tests` (50 passed) and `worker:mutation` (88 of 88 killed, 15 s) all `PASS`. `npm run check:task`: `CHECK:TASK: PASS` in 246 s, seven journeys. `bash tests/ci-contract.sh`: exit 0. `git status`: nothing from `.wrangler/`, StrykerJS or `.agent/tmp/`.
  - Local database: `.agent/tmp/ranking-d1/` had the same files, sizes and mtimes before and after the whole sequence.
  - Manual procedure, in a pseudo terminal: `POST` answered 200 `[{"name":"ANA","score":3300}]` with `Access-Control-Allow-Origin: http://127.0.0.1:8766`; `GET` from `http://evil.example` had no allow header; `ss -ltnp` showed only 127.0.0.1 addresses, 8787 among them; after `Ctrl+C` (exit 0, port closed) and a restart, `GET` still answered `[{"name":"ANA","score":3300}]`.
  - Gap: the `Ranking Worker` CI job runs only when the pull request is opened.
- [x] Remove this ExecPlan in the last commit of the branch

## Validation

Obligations for the executor before delivery:

- Recheck each expectation against the specification sections named above, separately from checking that a test demonstrates it. A green test whose expected value disagrees with the specification is a failure.
- For each acceptance item below, record in `Progress` (and later in the pull request description) the command or procedure, the observed result and the test name or log excerpt. A passing suite alone does not establish every item.
- Record failed checks, gaps and unverified items before delivery; do not present them as satisfied.
- Each TDD red must fail for the behavior under test; record expected and observed failure for each cycle.

Acceptance (specification item in parentheses):

| Criterion | Planned evidence |
| --- | --- |
| StrykerJS works with the Workers pool | Milestone 1 output: one `Killed`, one `Survived`/`NoCoverage`, break threshold failing |
| Routing, 404, 405, `OPTIONS` 204 (Request format) | Milestone 2 tests |
| CORS allow only the configured origin (acceptance 12) | Milestone 2 tests, including the overridden-origin test |
| Invalid entries give 400 and store nothing; shared cases (acceptance 6) | Milestone 3 test over every case of `validation-cases.json` |
| JSON read regardless of `Content-Type` | Milestone 3 assertion |
| Ten best, tie by arrival (acceptance 4, Worker side) | Milestone 4 test with eleven entries |
| Simultaneous posts all stored (acceptance 11) | Milestone 4 test |
| Missing table gives 500 (Storage) | Milestone 4 test |
| Tests never touch the maintainer database | `.agent/tmp/ranking-d1/` absent or unchanged (compare file list and mtimes) before and after `npm run check` |
| Data survives a restart (acceptance 3, Worker side) | Manual procedure below |
| Gate order, scope and failures | `test/sensors/check.test.mjs` |
| CI job runs on the pull request | Link to the job's green run |

Manual procedure, with output saved to `.agent/tmp/ranking-worker/`:

```bash
rm -rf .agent/tmp/ranking-d1
npm run ranking:worker
curl -s -X POST -H 'Content-Type: text/plain' -H 'Origin: http://127.0.0.1:8766' -D - --data '{"name":"ANA","score":3300}' http://127.0.0.1:8787/ranking
curl -s -H 'Origin: http://evil.example' -D - http://127.0.0.1:8787/ranking
```

Expected: the `POST` answers 200 with `[{"name":"ANA","score":3300}]` and the allow header for the game origin; the second `GET` has no allow header. Stop with `Ctrl+C`, start `npm run ranking:worker` again, and `curl -s http://127.0.0.1:8787/ranking` still lists `ANA 3300`. Confirm `ss -ltn` shows the Worker on `127.0.0.1:8787` only.

Final validation, all from the repository root on the final commit:

```bash
npm ci
npm ci --prefix ranking-worker
npm run check
npm run check:task
bash tests/ci-contract.sh
git status --porcelain --untracked-files=all
```

Expected: `CHECK: PASS` with `worker:types`, `worker:tests` and `worker:mutation` all `PASS` (the branch changes Worker source against `main`, so mutation runs and leaves no surviving mutant); `CHECK:TASK: PASS`; `tests/ci-contract.sh` passes (it needs `yq` v4 and `rg`; download `yq` into `.agent/tmp/` if it is missing, as in the previous pull request); and `git status` shows nothing from `.wrangler/`, Stryker or `.agent/tmp/`.

The pull request description lists the tested SHA, each command with its result, the acceptance evidence above, the CI run link, the chosen package versions and the StrykerJS run time.
