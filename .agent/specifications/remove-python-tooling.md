# Remove Python from the support tooling

- **Status:** Approved by the maintainer.
- **Source:** Maintainer request in conversation, 2026-12-17.

## Purpose

The project's support tooling MUST run on Node 24 and TypeScript only. Python stops being a requirement to develop, check, test or publish the game.

Success: on a machine without `python3`, `npm ci`, `npx playwright install chromium` and `npm run check:task` pass; CI passes on JS and JVM; and GitHub Pages publishes exactly the same content as before.

This work comes before the online ranking. `.agent/specifications/online-ranking-local-phase.md` will be revised afterwards to assume Node and TypeScript tooling.

## Scope

In scope:

- `scripts/kof_project.py` and its tests `tests/test_kof_project.py` and `tests/test_kof_check.py`;
- the browser journeys `tests/browser.py`, `tests/browser_boss.py`, `tests/browser_controls.py`, `tests/browser_meteor.py`, `tests/browser_stage.py`, `tests/browser_subchief.py`, `tests/browser_weapons.py`, their shared browser `tests/journey_browser.py`, and `tests/test_journey_browser.py`;
- `scripts/journey_pixels.py` and `tests/test_journey_pixels.py`;
- the sensor launchers `scripts/kof-sensors/run`, `scripts/kof-sensors/test` and `scripts/kof-sensors/verify-kofmut`;
- `tests/requirements-browser.txt`;
- every caller or mention of Python: `scripts/check.mjs`, `scripts/check-task.mjs`, `scripts/stop-verdict.mjs`, `scripts/kof-analysis.mjs`, `scripts/sensors-doctor.mjs` and the tests in `test/sensors/` that assert them, `kof-mut.json`, `.github/workflows/kof-ci-and-pages.yml`, `docs/desenvolvimento.md`, `docs/desenvolvimento.pt_BR.md`, `docs/ci-e-publicacao.md`, `docs/ci-e-publicacao.pt_BR.md`, `fonts/README.md`, `fonts/README.pt_BR.md`, `AGENTS.md`, `.agent/README.md`, `.agent/mutation-performance.md`, `NOTICE` and `.gitignore`.

Out of scope:

- the existing `.mjs` scripts, which stay as they are;
- the game's Kof code, which MUST NOT change;
- the Java analyser under `scripts/kof-sensors/src`;
- external tools such as Kof and KofMut, and whatever they require.

From this work on, new support code MUST be written in TypeScript.

## TypeScript

- `.ts` files MUST run directly with Node 24, without a build step. They MUST use only syntax that Node can erase, so no `enum`, `namespace` or parameter properties; the TypeScript configuration MUST enforce this.
- `npm run check` MUST include a step that runs `tsc --noEmit` in strict mode over every `.ts` file and fails on a type error.
- New npm development dependencies MUST be pinned to exact versions. They include `typescript`, `@types/node`, `playwright` at 1.65.2, the version the Python journeys use, and a PNG decoder for pixel checks.
- Tests of the tooling MUST run with `node --test`.

## Preserved contracts

### Project command

`node scripts/kof-project.ts` replaces `python3 scripts/kof_project.py` with the same subcommands, options, exit codes and messages:

- `build --output <dir>`;
- `check` with `--target jvm|js`, `--json` and `--fixture <file>`;
- `--kof <executable>` accepted before or after the subcommand;
- `error: <message>` on standard error and exit 1 when preparation fails;
- every source is copied into a fresh temporary tree, and the root entry imports every production package for `check`, as today.

For the real project and for a fixture, the TypeScript `build` MUST produce a directory byte-identical to the Python one, and `check` MUST produce the same standard output, JSON and exit code on both targets.

The code that serves a build for the journeys MUST keep listening only on `127.0.0.1`, on a free port.

### Browser journeys

- They MUST use the same Playwright version and Chromium channel, the same launch arguments, and the same seeded replacement of `crypto.getRandomValues`.
- They MUST keep the same screens, viewports, interactions and assertions, including exact pixel checks.
- Each journey MUST still accept an already served URL and `--kof`.
- `check-task` MUST discover and run them as it does today.

### Pixel comparison

`capture <dir>` and `compare <a> <b>` MUST keep their behavior and output format, including refusing an existing capture directory.

### Sensor launchers

`scripts/kof-sensors/run`, `test` and `verify-kofmut` MUST keep their arguments, outputs and exit codes. `verify-kofmut` MUST keep every assertion it makes today.

## Parity evidence

Passing tests alone are not proof that a migrated check protects as much as the old one.

- Each migrated journey MUST pass on the same build as its Python version.
- Planted defects: one for each journey function in `tests/browser.py`, and one for each of the other six journey files. A planted defect is a temporary change to the game, such as a text, a position or a color, that the journey is meant to catch.
- For each defect, the Python journey MUST fail first, which shows that the defect is a valid probe, and then the TypeScript journey MUST fail. The game is restored afterwards.
- The evidence MUST be recorded in the pull request that migrates the journeys: the defect, the journey, and the result of both versions.

If an exact pixel check differs between the Python and Node versions, the work MUST stop and be reported to the maintainer before any assertion changes.

## Delivery

Three pull requests. Python keeps working until the third.

1. **Project command and sensor launchers.** Covers `kof-project.ts`, the three sensor launchers, their tests in `node --test`, and the `tsc` step. Every caller of the project command switches to TypeScript, except the CI workflow.
2. **Browser journeys and pixels.** Covers the journeys, the shared browser, `journey_pixels`, their tests, and the parity evidence. `check-task` runs the TypeScript journeys.
3. **Removal.** Deletes every Python file and `tests/requirements-browser.txt`, switches the CI build step to Node, removes `python3` from `sensors-doctor`, and updates the docs in both languages, `AGENTS.md` and `.agent/README.md`. Links to specific lines of `kof_project.py` in the docs MUST point to the matching lines of `kof-project.ts`.

## Acceptance

1. **Build:** the TypeScript `build` output is byte-identical to the Python one.
2. **Check:** `check` gives the same output, JSON and exit code on JVM and JS, for the project and for a fixture, including a failing fixture.
3. **Command tests:** every behavior that `test_kof_project.py` and `test_kof_check.py` cover has a `node --test` test.
4. **Journeys:** the seven TypeScript journeys pass, and `test_journey_browser` behavior is covered.
5. **Planted defects:** about fourteen defects, as defined above, are caught by both versions, with the evidence recorded.
6. **Pixels:** `capture` twice and `compare` gives the same result as the Python version.
7. **KofMut:** `scripts/kof-sensors/verify-kofmut` exits 0.
8. **Types:** the `tsc` step passes, and fails on a type broken on purpose.
9. **CI:** the workflow passes on JS and JVM, and the Pages build after the merge publishes.
10. **No Python:** after the third pull request, `git ls-files` lists no `.py` file and no `python` call or mention remains outside historical records, and `npm run check:task` passes with `python3` removed from `PATH`.

Validation for each pull request: `npm run docs:sensor` and `npm run check:task` pass.

## Rejected alternatives

- **Converting the existing `.mjs` scripts to TypeScript:** it would at least double the migration and touch working sensors and hooks.
- **One pull request:** the review would be too large, and a failure in the middle would block everything.
- **Checking only that the new journeys pass:** that does not show they catch the same failures.
- **TypeScript without `tsc`:** the types would be comments that nothing checks.
