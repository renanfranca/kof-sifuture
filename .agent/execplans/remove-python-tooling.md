# Remove Python from the support tooling

## Purpose and success

This is pull request 3 of `.agent/specifications/remove-python-tooling.md` (read it first; it is the contract). Pull requests 1 (#62) and 2 (#63) moved the project command, the sensor launchers, the browser journeys and the pixel tool to TypeScript. Python still exists as dead code, as the `python tests` step of `npm run check`, as the Pages build step in CI, as a tool that `sensors-doctor` requires, and as commands in the documentation.

After this pull request:

- `git ls-files '*.py'` prints nothing, and `tests/requirements-browser.txt` is gone.
- `npm run check:task` passes on a machine where any call to `python3` or `python` fails, and no step tries to call them.
- The CI Pages build runs `node scripts/kof-project.ts build`, with Node 24 installed by the same pinned `actions/setup-node` the test job uses, and `bash tests/ci-contract.sh` passes against the new workflow.
- Every documented recipe works without Python, in English and in Portuguese. A reader who used to serve the build with `python3 -m http.server` uses a new `node scripts/serve-build.ts`.
- `AGENTS.md` tells agents that support code is TypeScript.

## Context and limits

Repository root: `/home/renanfranca/projects/kof-sifuture`. Node 24 runs `.ts` files directly, with no build step. `tsconfig.json` already type-checks `scripts/**/*.ts` and `test/**/*.ts`. Tooling tests run with `node --test test/tooling/*.test.ts`. The sensor tests are `node --test test/sensors/*.test.mjs`.

Out of scope, as the spec says: the game's Kof code under `src/` (it MUST NOT change), the existing `.mjs` scripts apart from the Python lines named below, the Java analyser under `scripts/kof-sensors/src`, and Kof and KofMut themselves. Historical records keep their Python mentions: everything under `.agent/specifications/` and links to the `agent-records-2026-12` branch.

Everything that still names Python, found with `git grep -niE 'python|\.py\b|pip |requirements-browser|kof_project|journey_pixels|tests/browser_|pillow'` on `main` at `efc7f80`:

- Files to delete: `scripts/kof_project.py`, `scripts/journey_pixels.py`, `tests/browser.py`, `tests/browser_boss.py`, `tests/browser_controls.py`, `tests/browser_meteor.py`, `tests/browser_stage.py`, `tests/browser_subchief.py`, `tests/browser_weapons.py`, `tests/journey_browser.py`, `tests/test_journey_browser.py`, `tests/test_journey_pixels.py`, `tests/test_kof_check.py`, `tests/test_kof_project.py`, `tests/requirements-browser.txt`. Delete the ignored caches too, `tests/__pycache__/` and `scripts/__pycache__/`, because the next item makes them visible to Git.
- `.gitignore` lines 1 and 2: `__pycache__/` and `*.py[cod]`.
- `scripts/check.mjs:20`: the `python tests` step.
- `test/sensors/check.test.mjs`: the `tests/test_stub.py` file, the `unittestStub` it uses, `__pycache__/` in the fixture `.gitignore`, the `'unittest'` call expected at the end of the slice in the test at line 96 (and that test's name, "before the python tests"), and `'python tests'` in the NOT RUN list at line 121.
- `scripts/sensors-doctor.mjs:43` and `test/sensors/sensors-doctor.test.mjs:29`: the `python3` tool.
- `.github/workflows/kof-ci-and-pages.yml:129`: the build-pages step "Build in a fresh empty directory" runs `python3 scripts/kof_project.py build`. That job has no `actions/setup-node`; the test job uses `actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1` with `node-version: '24'`. The ubuntu-24.04 runner's default Node is not guaranteed to be 24, and stripping TypeScript types needs Node 22.18 or later, so the build job needs the same setup step before the build.
- `tests/ci-contract.sh`. Line 296 copies `scripts/kof_project.py` into a fixture project. Line 348 reads the build step's `run` text from the workflow with `yq` and runs it in that fixture project, so after the workflow change the fixture needs `scripts/kof-project.ts` instead. Line 177 asserts that no workflow step runs `--suite|Playwright|Pillow|tests/test_|tests/browser`; those paths no longer exist. The guard keeps its meaning, "CI runs no browser journey and no tooling test", with the current paths: `--suite|playwright|Playwright|test/journeys|test/tooling`.
- `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`:
  - the compiler choice snippet quoting `kof_project.py#L30`;
  - `python3 scripts/kof_project.py build` and `python3 -m http.server` in "Build and open the app";
  - the two `check --json` commands;
  - `python3 -c` for a UUID and for decoding `reportPath=` in the KofMut recipes, and the sentence "with Python and `jq` installed";
  - the build snippet quoting `kof_project.py#L109`;
  - the TMPDIR snippet quoting `kof_project.py#L34`;
  - the whole "Check the browser" section (pip install, PEP 668, `tests/journey_browser.py`, Pillow, `requirements-browser.txt`, the seven `python3 tests/browser*.py` commands, the `browser.py URL` and `--kof` paragraph, the coverage table's file names);
  - "Compare captures between runs" (`scripts/journey_pixels.py`);
  - "Python automation can be checked with" and its `unittest` command.
- `docs/ci-e-publicacao.md:189` and `docs/ci-e-publicacao.pt_BR.md:129`: the build command. `docs/ci-e-publicacao.md:41-42` and its Portuguese line 31 say CI "does not install or run Python tests, Playwright, browsers, or Pillow". Keep the meaning with the current names: no tooling tests, no browser journeys, no Playwright, no browsers.
- `docs/regras-do-jogo.md:197-198, 233, 267` and `docs/regras-do-jogo.pt_BR.md:182-183, 216, 247`: links to `tests/browser_meteor.py`, `tests/browser_stage.py`, `tests/browser_subchief.py` and `tests/browser_boss.py`. They become links to `test/journeys/browser-meteor.ts`, `browser-stage.ts`, `browser-subchief.ts` and `browser-boss.ts`, with the link text changed to the new file name.
- `fonts/README.md:32` and `fonts/README.pt_BR.md:13`: `python3 tests/browser.py`.
- `NOTICE:85`: "kof_project.py check" in the description of what the Stop runs.
- `.agent/README.md:7`: "Python tests" in the list of gate steps.
- `.agent/mutation-performance.md:11`: `python3 scripts/kof-sensors/verify-kofmut`. The launcher keeps the same path, arguments and exit codes (the spec preserves them), so the command becomes `scripts/kof-sensors/verify-kofmut` with the same arguments.

Current anchors in `scripts/kof-project.ts`, read at `efc7f80`; re-read them after any edit to that file. The function `kofExecutable` is at line 155. The required artifact check in `build` is at lines 202 to 204: `missing`, the throw and `publish`. `checkTemporaryRoot` is at lines 47 to 55, with its first `if` at line 49. The TypeScript `kofExecutable` is `override || process.env.KOF || 'kof'`. It has no explicit PATH lookup, but the bare name `kof` is resolved from `PATH` when spawned, so the documented order (`--kof`, then `KOF`, then `kof` from `PATH`) stays true.

The working tree must stay clean except for this work. `.agent/tmp/` is ignored and holds local evidence.

## Definitions

- **Gate**: `npm run check`, the local quality check that the husky pre-commit hook also runs. `npm run check:task` is the gate plus the seven browser journeys.
- **Pages build step**: the workflow step with `id: build` in the `build-pages` job. It runs only on pushes to `main`, so a pull request's CI never executes it. `tests/ci-contract.sh` is the only check before merge that runs it.
- **`yq` v4**: the YAML query tool from the `mikefarah/yq` project. `tests/ci-contract.sh` uses it to read commands out of the workflow file.

## Decisions

- **The serve command becomes a new `scripts/serve-build.ts`.** The maintainer chose this option. The alternatives were `npx http-server` (an unpinned download at run time) and a `serve` subcommand in `kof-project.ts` (it changes a contract the spec preserves). The static file serving code that `test/journeys/served-build.ts` has today (`CONTENT_TYPES`, `servedFile`, `answer`) moves into `scripts/serve-build.ts` and is exported. `served-build.ts` imports it, so the journeys and the reader use one server. Consequence: one new public command.
  - Usage: `node scripts/serve-build.ts <directory> [--port PORT]`, with port 8766 by default.
  - It listens only on `127.0.0.1`.
  - It prints one line, `serving <absolute directory> at http://127.0.0.1:<port>/`, and runs until interrupted.
  - A missing directory prints `error: <absolute directory> is not a directory` to standard error and exits 1.
  - A port in use prints `error: port <port> is in use` and exits 1.
  - Usage errors print the usage and exit 2, as the other TypeScript commands do.
- **The executor gets `yq` itself.** The maintainer chose this. Download the official `yq_linux_amd64` binary of one exact v4 release published at least two weeks ago from `https://github.com/mikefarah/yq/releases`. Verify it against that release's checksum file, place it at `.agent/tmp/bin/yq` (ignored by Git), and run the contract with `PATH="$PWD/.agent/tmp/bin:$PATH"`. Record the version and checksum in the pull request. If the download or the checksum check fails, stop and ask the maintainer.
- **`.agent/mutation-performance.md` gets the current command.** The spec lists it in scope, and the launcher it names is the same file with the same contract. Only `python3 ` is removed.
- **`AGENTS.md` gets a short "Support tooling" section** after "Sensors". It says that support code (scripts, tooling tests, browser journeys) is TypeScript run directly by Node 24, type-checked by `npm run types:tooling`; that existing `.mjs` scripts stay as they are; and that Python is not used. This is where the spec's rule "new support code MUST be written in TypeScript" becomes an instruction agents read.

## Risks

- **The Pages build is not exercised by PR CI.** A broken build step would only show after merge, as a failed deploy. Mitigation: Milestone 1 records, before anything is deleted, that `node scripts/kof-project.ts build` and `python3 scripts/kof_project.py build` produce byte-identical directories for the real project. Milestone 3 runs `tests/ci-contract.sh`, which runs the new step text. After merge, the maintainer checks the Pages run (spec acceptance 9).
- **`tests/ci-contract.sh` may already fail on `main`** for reasons unrelated to this work. Milestone 1 runs it before any change. If it fails there, stop and report; do not fix unrelated failures inside this pull request.
- **Doc line anchors rot.** The doc snippets quote `kof-project.ts` by line. Take the line numbers from the file as committed, and check that each anchor's line is the first line of its quoted snippet.

## Milestones

### Milestone 1: baseline before removal

Evidence only; no tracked file changes.

1. Get `yq` as described in Decisions, and check it with `.agent/tmp/bin/yq --version`.
2. On unchanged `main`, run `PATH="$PWD/.agent/tmp/bin:$PATH" bash tests/ci-contract.sh` and save the output to `.agent/tmp/pr3/ci-contract-before.log`. Expected: exit 0 and only `PASS` lines. If it fails, stop and report.
3. Build both ways and compare:

```bash
mkdir -p .agent/tmp/pr3
out=$(mktemp -d)
python3 scripts/kof_project.py build --output "$out/py" > .agent/tmp/pr3/build-py.log 2>&1
node scripts/kof-project.ts build --output "$out/ts" > .agent/tmp/pr3/build-ts.log 2>&1
diff -r "$out/py" "$out/ts" && echo IDENTICAL
```

Expected: both builds exit 0 and the script prints `IDENTICAL`. This is the evidence that switching the CI step does not change what Pages publishes (spec Purpose). If the directories differ, stop and report.

### Milestone 2: `serve-build` command (TDD)

Use the `tdd-behavior-autonomous-quiet` skill. Add `test/tooling/serve-build.test.ts`. The tests run the real command with `spawn(process.execPath, ['scripts/serve-build.ts', ...])` against a directory made in the test (an `index.html`, a `Default.mjs`, an `assets/a.png`). When a test needs a free port, it passes `--port 0` and reads the port from the printed line. One behavior per cycle:

1. It prints `serving <dir> at http://127.0.0.1:<port>/`. A `fetch` of `/` returns the `index.html` bytes with `text/html`, `/Default.mjs` returns `text/javascript`, `/assets/a.png` returns `image/png`, `/missing` returns 404, and `/../` plus an encoded traversal such as `/%2e%2e/secret` (a file created beside the directory) return 404. The red step must fail because the command does not exist or does not serve, not because of a typo.
2. A missing directory gives exit 1, standard error `error: <absolute path> is not a directory\n`, and nothing on standard output.
3. A port that a test server already holds on `127.0.0.1` gives exit 1 and `error: port <port> is in use\n`.
4. No directory argument gives exit 2, and standard error starts with `usage: serve-build.ts`.

Then refactor: move `CONTENT_TYPES`, `servedFile` and `answer` out of `test/journeys/served-build.ts` into `scripts/serve-build.ts`, export what `served-build.ts` needs, and make `served-build.ts` import it. `test/tooling/served-build.test.ts` must stay green unchanged; it is the proof that the journeys' server behaves as before.

Validation: `npm run test:tooling` and `npm run types:tooling` exit 0.

Manual check: `node scripts/kof-project.ts build --output "$out/site"`, then `node scripts/serve-build.ts "$out/site"`, then `curl -sI http://127.0.0.1:8766/` gives `200` and `Content-Type: text/html`. Stop it with Ctrl+C. Record the output.

### Milestone 3: remove Python from code, CI and tests

1. Delete the fifteen files listed in Context, and the two `__pycache__` directories with `rm -rf "${dir:?}"` style guards.
2. Remove the two Python lines from `.gitignore`.
3. Remove the `python tests` step from `scripts/check.mjs` and update `test/sensors/check.test.mjs` as listed in Context. The test at line 96 keeps proving that fixtures are checked in name order after `types:js`. Its slice now ends at the fixture calls, or extends to whatever call the tooling step stub logs next; read `toolingTestStub` and `calls()` to decide. Rename it to "…after types:js and before the tooling tests". This is the same contract with one step fewer; record that the test changed with it, as `AGENTS.md` requires.
4. Remove `python3` from `scripts/sensors-doctor.mjs` and from the tool list in `test/sensors/sensors-doctor.test.mjs`. Add a check that the doctor's output has no `python3` row. A red first: with only the test changed, the assertion fails because the row is still printed.
5. In the workflow, add before "Build in a fresh empty directory":

```yaml
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1
        with:
          node-version: '24'
```

   and replace the build command with `node scripts/kof-project.ts build --output "$output" 2>&1 | tee "$RUNNER_TEMP/kof-build.log"`.
6. In `tests/ci-contract.sh`, copy `scripts/kof-project.ts` instead of `scripts/kof_project.py` at line 296, and change the guard at line 177 as stated in Context.

Validation:

```bash
npm run test:sensors
npm run test:tooling
PATH="$PWD/.agent/tmp/bin:$PATH" bash tests/ci-contract.sh > .agent/tmp/pr3/ci-contract-after.log 2>&1; echo "exit=$?"
```

Expected: all exit 0, and `ci-contract-after.log` has the same `PASS` lines as the before log. To show the contract really runs the new step, temporarily change the workflow build command to `node scripts/kof-project.ts build --output "$output" --no-such-option`. The contract must fail at the build step. Revert it and record both results.

### Milestone 4: documentation and instructions

Change every item listed in Context, keeping English and Portuguese equivalent:

- Compiler choice: quote `const kofExecutable = (override?: string): string => override || process.env.KOF || 'kof';` in a `ts` block linked to `../scripts/kof-project.ts#L<line>`. Keep the sentence about the order: `kof` from `PATH` is now the bare name that the system resolves.
- Build and open: `node scripts/kof-project.ts build --output /tmp/sifuture-game`, then `node scripts/serve-build.ts /tmp/sifuture-game`. The URL stays `http://127.0.0.1:8766/`.
- Check: `node scripts/kof-project.ts check --target jvm --json --kof kof`, and the same for js.
- KofMut recipes: `run_id=$(node -e 'console.log(crypto.randomUUID())')`. Replace the `reportPath=` decoder with a `node -e` one-liner that keeps the same rules: exactly one `reportPath=` line, the value decoded as JSON, a non-empty string, otherwise a nonzero exit. Change "with Python and `jq` installed" to "with Node and `jq`". Test both one-liners in a shell: feed the decoder stdin with zero, one and two `reportPath=` lines, and with a non-string value, and record the exit codes.
- Build snippet: quote lines 202 to 204 of `kof-project.ts` in a `ts` block, anchored at the `missing` line.
- TMPDIR snippet: quote `checkTemporaryRoot`'s two checks in a `ts` block, anchored at its first `if`.
- Check the browser:
  - install with `npm ci` and `npx playwright install chromium`, and remove the PEP 668 paragraph;
  - `launch` lives in `test/journeys/journey-browser.ts`;
  - pinning Playwright in `package.json` pins Chromium, and updating it can change captures;
  - pngjs, not Pillow, decodes sprites;
  - the seven commands become `node test/journeys/browser.ts` … `node test/journeys/browser-boss.ts`;
  - `node test/journeys/browser.ts URL` accepts a served app;
  - list the journeys that accept `--kof CAMINHO` as `test/journeys/journey-arguments.ts` and each journey's argument handling show them now, not as the old text said;
  - the table uses the `.ts` names.
- Compare captures: `node scripts/journey-pixels.ts capture|compare` with the same folders.
- Replace "Python automation can be checked with" and `unittest` with the tooling tests, `npm run test:tooling`.
- `docs/ci-e-publicacao*.md`: the build command, and the "does not install or run" sentence.
- `docs/regras-do-jogo*.md`, `fonts/README*.md`, `NOTICE`, `.agent/README.md`, `.agent/mutation-performance.md`: as listed in Context. `NOTICE` says `kof-project.ts check`.
- `AGENTS.md`: the "Support tooling" section from Decisions.

Validation: `npm run docs:sensor` exits 0. For each of the three `kof-project.ts#L` anchors, `sed -n '<line>p' scripts/kof-project.ts` prints the first line of the quoted snippet. And this prints nothing:

```bash
git grep -niE 'python|\.py\b|pip install|requirements-browser|kof_project|journey_pixels|tests/browser|tests/journey_browser|pillow|unittest' -- . ':!.agent/specifications/'
```

### Milestone 5: final validation and delivery

Run the Validation section, then commit the work in one commit with the `commit-the-changes` skill. Then remove this ExecPlan in a second commit, `docs: remove the Python removal ExecPlan`, as earlier pull requests did. The pull request description has:

- the tested SHA, the commands and the results;
- the Milestone 1 build comparison;
- the before and after contract logs, and the planted build failure;
- the `yq` version and checksum;
- the no-Python run;
- the acceptance map;
- a note that the Pages build after merge is still to be checked by the maintainer.

## Progress

- [x] Milestone 1: baseline before removal. `yq` v4.54.3, SHA-256 `129534601871538efe0ba4c5e62a34fb1d5f469bcb975c4fddeb467d82974973`, matches the release checksum. The contract needs `rg`, which this machine lacked on `PATH` (first run: exit 127); with an already installed ripgrep 15.2.0 linked into `.agent/tmp/bin`, it exits 0 with 29 `PASS` lines. Both builds exit 0 and are `IDENTICAL` (113 files).
- [x] Milestone 2: `serve-build` command. Five red/green cycles. Beyond the plan: `GET /%` and `GET /%00` crashed the server, in the journeys too, and now answer 404. `/../` itself normalizes to `/` and serves the index; `/../secret`, `/%2e%2e/secret` and `/..%2fsecret` answer 404. `served-build.ts` imports `buildServer`; `served-build.test.ts` is unchanged and green. Manual `curl -sI`: `200`, `Content-Type: text/html`.
- [x] Milestone 3: remove Python from code, CI and tests. Red: `CHECK: FAIL at python tests`, and the doctor still listed `python3`. The `check` test that fixtures are checked after `types:js` changed with the same contract: its slice now ends at the tooling tests. The doctor test compares the exact tool list. Contract after: exit 0, the same 29 `PASS` lines plus a new one that requires pinned Node 24 before the Pages build. Planted in temporary copies: `--no-such-option` fails at the build step, and removing `setup-node` fails the new assertion.
- [x] Milestone 4: documentation and instructions. Also changed, missing from Context: `SENSORS.md`, and the requirements and gate sentences of `docs/desenvolvimento*.md`. `AGENTS.md` states the rule without naming the removed language, because the final search must print nothing. The `reportPath=` decoder exits 0 for one valid line and 1 for zero, two, number, empty, null and invalid JSON.
- [x] Milestone 5: final validation, with both shims failing every call: `npm ci`, Playwright install, types, 55 tooling tests, 150 sensor tests, `docs:sensor`, `check:task` (seven journeys PASS, no removed step) and the contract exit 0; `NO_PYTHON_CALLS`; no tracked file and no mention left; `src/` unchanged. A planted type error fails `types:tooling` at `scripts/serve-build.ts(109,7)`. Every acceptance item is satisfied locally except two that are still unverified: the pull request's CI on JS and JVM, and the Pages run after the merge.

## Validation

Final validation, in order, on the commit to be pushed, with `src/` unchanged (`git diff --quiet main -- src` exits 0). First, make every Python call fail and record it:

```bash
mkdir -p .agent/tmp/nopython
for name in python3 python; do
  printf '#!/bin/sh\necho "$0 $*" >> "%s/.agent/tmp/nopython/calls.log"\nexit 127\n' "$PWD" > ".agent/tmp/nopython/$name"
  chmod +x ".agent/tmp/nopython/$name"
done
rm -f .agent/tmp/nopython/calls.log
export PATH="$PWD/.agent/tmp/nopython:$PATH"
command -v python3
```

Then, in the same shell:

```bash
npm ci
npx playwright install chromium
npm run types:tooling
npm run test:tooling
npm run test:sensors
npm run docs:sensor
npm run check:task
PATH="$PWD/.agent/tmp/bin:$PATH" bash tests/ci-contract.sh
git ls-files '*.py' 'tests/requirements-browser.txt'
test ! -e .agent/tmp/nopython/calls.log && echo NO_PYTHON_CALLS
```

Expected:

- `command -v python3` prints the shim path, and every command exits 0.
- `check:task` has no `python tests` line, lists the seven `browser:*` journeys as PASS, and ends with `CHECK: PASS`.
- `git ls-files` prints nothing.
- The last line prints `NO_PYTHON_CALLS`.
- The Milestone 4 `git grep` prints nothing.

Also check that the type check still catches a broken type (spec acceptance 8): temporarily add `const broken: number = 'x';` to `scripts/serve-build.ts`. `npm run types:tooling` must fail naming that line. Then revert it.

Acceptance map. Before delivery, check each expectation against the spec, separately from checking that the evidence proves it. Record the observed result next to each item, and any gap as unverified rather than satisfied.

| Expectation | Source | Evidence |
| --- | --- | --- |
| No `.py` file and no `requirements-browser.txt` | Spec acceptance 10 | `git ls-files` above. |
| No Python call or mention outside historical records | Spec acceptance 10 | The Milestone 4 `git grep`, and `NO_PYTHON_CALLS`. |
| `check:task` passes with Python unavailable | Spec acceptance 10, Purpose | The shimmed `check:task` run. |
| CI build step uses Node 24 and runs | Spec Delivery 3 | Workflow diff; contract after log; planted build failure caught. |
| Pages publishes the same content | Spec Purpose | Milestone 1 `IDENTICAL`; after merge, the Pages run (maintainer). |
| `sensors-doctor` no longer requires `python3` | Spec Delivery 3 | `test/sensors/sensors-doctor.test.mjs`. |
| Docs updated in both languages, links to `kof-project.ts` lines | Spec Delivery 3 | `docs:sensor`; the three anchor checks. |
| `AGENTS.md` and `.agent/README.md` updated | Spec Delivery 3 | Diff. |
| Documented serve command works | Decision | `test/tooling/serve-build.test.ts`; manual `curl` check. |
| Journeys' server unchanged | Spec, served build on `127.0.0.1` | `test/tooling/served-build.test.ts` green and unchanged. |
| Types | Spec acceptance 8 | `types:tooling` passing, and failing on the planted error. |
| CI passes on JS and JVM | Spec acceptance 9 | The pull request's checks. |
