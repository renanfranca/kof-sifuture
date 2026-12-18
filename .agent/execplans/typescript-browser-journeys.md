# Move the browser journeys and pixel tool to TypeScript

## Purpose and success

This is pull request 2 of `.agent/specifications/remove-python-tooling.md`. It moves the seven browser journeys, the browser they share, the pixel capture tool and their tests from Python to TypeScript on Node 24, and makes `npm run check:task` run the TypeScript journeys. Python keeps working until pull request 3, which deletes it, so the Python journeys stay in the repository and are used here as the reference that the new ones must match.

The spec's "Preserved contracts: Browser journeys", "Pixel comparison" and "Parity evidence" sections are the source of truth for this work. Re-read them before starting.

Success means:

1. Each of the seven TypeScript journeys passes, and so does its Python version, on the same commit.
2. The same planted defect makes both versions of a journey fail, for 14 defects: one per journey function of `tests/browser.py` and one per other journey file. The evidence is recorded for the pull request description.
3. `npm run check:task` runs the TypeScript journeys, and no longer the Python ones, and passes.
4. `node scripts/journey-pixels.ts capture` and `compare` behave like `scripts/journey_pixels.py`. Captures of the Python and TypeScript journeys match pixel for pixel, except for captures that already differ between two Python runs.
5. The behavior of `tests/test_journey_browser.py` and `tests/test_journey_pixels.py` is covered by `node --test` tests.

## Context and limits

Repository root: `/home/renanfranca/projects/kof-sifuture`. Pull request 1 (#62, merged as `0abf2c7`) already did the following:

- It added `scripts/kof-project.ts`, which exports `build`, `check` and `PreparationError`.
- It added the tooling tests in `test/tooling/*.test.ts`, which run with `npm run test:tooling`, and their harness `test/tooling/kof-project-harness.ts`.
- It set up `tsconfig.json` (strict, erasable syntax only), which includes `scripts/**/*.ts` and `test/**/*.ts`.
- It added the `types:tooling` step to `scripts/check.mjs`.

Read those files first. They show the TypeScript style this repository uses: no explanatory comments, `import.meta.main` guarding command entry points, and `node:util` `parseArgs`.

The Python files being ported are in `tests/`, about 3,300 lines in all:

- The journeys: `browser.py` (967 lines), `browser_boss.py`, `browser_controls.py`, `browser_meteor.py`, `browser_stage.py`, `browser_subchief.py` and `browser_weapons.py`.
- The shared browser: `journey_browser.py`.
- The tests: `test_journey_browser.py` and `test_journey_pixels.py`.
- The pixel tool: `scripts/journey_pixels.py`.

The journeys also call `served_build` in `scripts/kof_project.py`. It builds the game, or a fixture `tests/*.kf`, into a temporary directory and serves it on `127.0.0.1` at a free port. It has two options that the TypeScript `build` does not have yet:

- `model_only=True` copies only `src/main/kof/sifuture/game` into the prepared tree.
- `assets=[...]` copies only the listed files into `assets/` instead of the whole `assets/` directory.

Only `browser_meteor.py` uses those two options.

The journeys import from each other:

- `browser.py` imports `sprite` from `browser_stage.py`.
- `browser_controls.py` and `browser_weapons.py` import `record_keyboard` and `tab_to` from `browser.py`.
- `browser_weapons.py` imports `TouchContacts` from `browser_controls.py`.
- `browser_boss.py` and `browser_subchief.py` import `bitmap` and `sprite` from `browser_stage.py`.

Each journey accepts different arguments today:

- `browser.py` accepts an optional URL of an already served app and `--kof`.
- `browser_controls.py`, `browser_meteor.py` and `browser_weapons.py` accept `--kof`.
- `browser_boss.py`, `browser_stage.py` and `browser_subchief.py` accept no argument.

The spec says "each journey MUST still accept an already served URL and `--kof`". The word "still" means the existing arguments are kept; see Decisions.

Facts checked while planning, with the command that checks each:

- Python Playwright 1.65.2 runs Chromium revision 1255 (159.0.8154.6), checked in `~/.local/lib/python3.14/site-packages/playwright/driver/package/browsers.json`. npm `playwright-core@1.65.2` also lists revision 1255, checked with `npm pack playwright-core@1.65.2` and its `browsers.json`. Both use the same `~/.cache/ms-playwright` directory, so `npx playwright install chromium` should find the browser already installed.
- Python Playwright converts the naive `datetime(2026, 1, 1)` passed to `page.clock.install` and `pause_at` with `time.timestamp()`, which uses local time (`playwright/_impl/clock.py`). The Node equivalent is `new Date(2026, 0, 1)`, not `new Date('2026-01-01')`, which would be UTC.
- `assets/` holds 108 PNG files. Many are palette ("colormap") PNGs, and one is RGB without alpha, checked with `file assets/*.png`. The PNG decoder must expand palettes and transparency (`tRNS`) to the same RGBA values Pillow gives.
- `browser_boss.py` compares assets with `/home/renanfranca/projects/sifuture/res`, a path on the maintainer's machine that exists. It is kept as it is.

Limits:

- The game's Kof code MUST NOT change, except for the temporary planted defects in Milestone 6, which are always restored.
- The Python files, `tests/requirements-browser.txt`, the CI workflow, `sensors-doctor` and the docs stay as they are. They belong to pull request 3. The existing `.mjs` scripts change only where `check-task` runs the journeys and in the sensor test that asserts it.
- The screens, viewports, interactions, waits, assertions, printed `PASS` lines and evidence file paths under `.agent/tmp/` MUST stay the same. If an exact pixel assertion passes in Python and fails in TypeScript, stop and report to the maintainer before changing any assertion. The spec requires this.
- Follow `AGENTS.md`: TDD with `tdd-behavior-autonomous-quiet` for the new shared modules, no explanatory code comments, and evidence files in `.agent/tmp/`.

## Definitions

- **Journey:** a script that opens the built game in headless Chromium through Playwright, drives it the way a player would, and asserts what appears on screen. It exits non-zero on the first failed assertion.
- **Journey function:** in `tests/browser.py`, one of the eight functions that `main` calls, each checking one area: `credits_animation`, `menu_presentation`, `controls_guide`, `retained_options`, `confirmation_journeys`, `repeated_entrances`, `density_presentation` and `menu_navigation`.
- **Planted defect:** a temporary change to the game, such as a text, a position or a color, that a journey is meant to catch. It is reverted right after the probe.
- **Capture:** a PNG screenshot that a journey writes under `.agent/tmp/` as evidence. Captures are not assertions; see "Compare captures between runs" in `docs/desenvolvimento.md` and issue #42.

## Decisions

- **Location and names.** The journeys go in `test/journeys/` with kebab-case names: `browser.ts`, `browser-boss.ts`, `browser-controls.ts`, `browser-meteor.ts`, `browser-stage.ts`, `browser-subchief.ts` and `browser-weapons.ts`. The shared browser goes in `test/journeys/journey-browser.ts`. The pixel tool is `scripts/journey-pixels.ts`. Every other TypeScript file in the repository is kebab-case, and `test/` is where the TypeScript tests live. As a consequence, `check-task` step names change from `browser:browser_meteor` to `browser:browser-meteor`, and capture summaries name `test/journeys/<file>.ts`. Nothing else reads those names. `test/sensors/check.test.mjs` asserts them and is updated.
- **Build options and the served build.** `build` in `scripts/kof-project.ts` gains `modelOnly?: boolean` and `assets?: string[]` as options of the exported function only, with no command line flags, the same as `kof_project.py`. A new `test/journeys/served-build.ts` exports `servedBuild(options, use)`. It builds into a temporary directory and fails with `PreparationError` `Kof build failed with exit status N` when the build fails. It serves the directory with `node:http` on `127.0.0.1` at port 0, calls `await use(url)`, then closes the server and removes the directory, also when `use` throws. The project command keeps its contract, and only test code needs the server.
- **PNG decoder.** Use `pngjs` 7.0.0, the current release (published in 2023), with `@types/pngjs` 6.0.5, both pinned exactly. It is plain JavaScript with no native build, decodes palette, `tRNS` and RGB PNGs to RGBA, and can also write the PNG files that the pixel tool's tests need. Milestone 1 checks that it decodes exactly as Pillow does before anything depends on it.
- **Journey arguments.** Each TypeScript journey accepts exactly the arguments its Python version accepts today (see Context). The spec's wording about URL and `--kof` describes keeping what exists, and adding options would be new behavior.
- **Shared fixture helpers.** The quality sensors only read Kof, so nothing checks duplication in TypeScript. The maintainer chose to merge the helpers that are identical today into `test/journeys/fixture-page.ts`, rather than copy the duplication line by line. The merged helpers are:
  - `advance(page, steps = 1)` (`page.clock.runFor(steps * 30)`), which is identical in `browser_boss.py`, `browser_subchief.py`, `browser_stage.py` and `browser_weapons.py`.
  - `button(page, name)`, an exact role click, identical in boss and subchief.
  - `redraws(page, state)` and `freeze(page, state)`, identical in boss and subchief except for the status element they read, which becomes the `state` function parameter.
  - `statusOf(page, selector, pattern)`, which reads `key:value` integers from a status element. Each journey keeps its own selector and regular expression: boss and subchief `(\w+):(-?\d+)`, stage `(\w+):(\d+)`, weapons `(lives|level|charges|x|y|steps):(\d+)`.

  Only helpers whose bodies are the same today are merged. Nothing changes in the steps, waits or assertions, and the planted defects in Milestone 6 show that the protection stays the same. Helpers that differ in substance, such as `sprite_matches` in meteor and in weapons, stay in their journeys. A quality sensor for TypeScript is out of scope; it needs its own specification.
- **Page functions written as JavaScript source.** Python Playwright sends `isFunction` undefined, so the driver calls an expression that evaluates to a function, such as `page.evaluate("n => ...")`. Node Playwright sends `isFunction: typeof pageFunction === "function"` (`node_modules/playwright-core/lib/coreBundle.js`), so the same string returns the function itself, serialized as `undefined`. `test/journeys/journey-browser.ts` exports `pageFunction(source)`, a function whose `toString` returns the same source, so the journeys keep every JavaScript string as it is and the driver calls it as in Python. Plain expressions such as `"canvasTexts"` stay strings. The alternative, rewriting every string as a typed TypeScript function, would change the browser code under test. `test/tooling/journey-browser.test.ts` covers the helper on a page and a locator, so a Playwright upgrade that breaks it fails there.
- **Docs.** No documentation changes in this pull request. The spec assigns the docs, `AGENTS.md` and `.agent/README.md` to pull request 3, and the Python commands they describe keep working until then.

## Risks

- **Timing.** Node's async API adds a step to each call compared with Python's synchronous API. Assertions such as "after `wait_for_timeout(90)` the button is still `Pausar`" depend on timing. Keep every wait and timeout value and the order of the calls. If a journey is flaky in TypeScript but not in Python, rerun it three times, then stop and report rather than loosen it.
- **Pixel arithmetic.** Port Pillow's integer arithmetic exactly where the journeys use it:
  - `convert("RGB")` drops alpha.
  - `convert("RGBA")` expands palettes.
  - `ImageChops.difference` takes the absolute difference per channel.
  - `getextrema` gives the minimum and maximum per channel.
  - `Image.alpha_composite` must follow `Pillow/src/libImaging/AlphaComposite.c`.
  - `ImageColor.getrgb` must accept the `rgb(...)` and `rgba(...)` strings returned by `getComputedStyle`.

  Milestone 1 checks the decoder and `alpha_composite` against Pillow.
- **Disk.** Pull request 1 found that `/tmp` is a 16 GB tmpfs and filled up (ENOSPC) with temporary projects left behind by `test/sensors`. If it fills, remove the leftover `/tmp/sifuture-*` directories that no running process uses, and report it.
- **Planted defects in `src/main/kof`.** Any hook that runs sensors on changed Kof files would react to them. Plant one defect at a time, revert it with `git checkout -- <file>` right after the two runs, and confirm with `git status --porcelain` that `src/` is clean before the next defect and before ending a turn.

## Milestones

### Milestone 1: dependencies and decoder parity

Behavior: the Node toolchain can launch the same Chromium as Python and decode PNGs exactly as Pillow does.

Edits:

1. Add `playwright` `1.65.2`, `pngjs` `7.0.0` and `@types/pngjs` `6.0.5` to `devDependencies` in `package.json`, as exact versions, and run `npm install` to update `package-lock.json`.
2. Run `npx playwright install chromium`. Expect it to download nothing, or only to confirm revision 1255.
3. Write a throwaway probe in `$CLAUDE_JOB_DIR/tmp/`, not in the repository. It must:
   - decode every `assets/*.png` with `pngjs` and with Pillow (`python3 -I` reading the files) and compare the RGBA bytes and sizes;
   - compare `alpha_composite` and `getrgb` results between a TypeScript implementation and Pillow on about 1,000 random RGBA pixel pairs and a few `rgb(...)` and `rgba(...)` strings;
   - launch Chromium through Node `playwright` and through Python with the same arguments and compare `browser.version()`.

Expected result: 108 of 108 assets identical, all composite pixels identical, and the same browser version string. If any differs, stop and report. Do not choose another decoder without the maintainer.

Record the probe command and its summary in Progress. The probe is not committed.

### Milestone 2: shared browser and served build (TDD)

Behavior: a journey can open a seeded browser and a served build of the game or of a fixture, exactly as the Python helpers do.

Work test first through public entry points, adding to the existing files where they fit.

**`test/tooling/journey-browser.test.ts`** covers `test_journey_browser.py`:

- A page from `launch().newPage()` and a page from `launch().newContext().newPage()`, both on `about:blank`, draw the same 16 bytes from `crypto.getRandomValues`.
- Those bytes are not all zero.

Implement `test/journeys/journey-browser.ts`:

- `SEEDED_RANDOM` has the same script text as the Python one.
- `launch()` calls `chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--disable-partial-raster'] })`.
- It returns an object whose `newContext` and `newPage` add `SEEDED_RANDOM` as an init script and which otherwise exposes the browser (`version`, `close`, `newBrowserCDPSession` if needed).

**`test/tooling/kof-project-build.test.ts`** gets new cases using the existing fake Kof harness:

- With `modelOnly: true`, the source tree handed to Kof contains only the files under `sifuture/game/` plus `Main.kf`. Make the fake Kof record the tree.
- With `assets: [a, b]`, the output `assets/` holds exactly `a` and `b`. Without the option it still holds every project asset, which is the existing behavior and must stay covered.

Then implement the options in `build`.

**`test/tooling/served-build.test.ts`**, using the fake Kof, which writes `index.html`, `Default.mjs` and a PNG asset:

- `servedBuild` gives `use` a URL `http://127.0.0.1:<port>/`.
- `/` returns `index.html`.
- `/Default.mjs` returns a JavaScript content type, so the browser accepts it as a module.
- A PNG returns `image/png`.
- A missing file returns 404.
- After `use` returns, and also after `use` throws, the port refuses connections and the temporary directory no longer exists.
- When the fake Kof exits 3, the call fails with `Kof build failed with exit status 3` and serves nothing.

Implement `test/journeys/served-build.ts`. Map content types from the extensions found in a real build output: run `node scripts/kof-project.ts build --output "$CLAUDE_JOB_DIR/tmp/web"` and list them. Fall back to `application/octet-stream`. Resolve each path inside the served directory only.

Validation:

```bash
npm run types:tooling
npm run test:tooling
```

Expected: both exit 0, and the new tests were each seen red for the behavior they name, as `AGENTS.md` requires.

### Milestone 3: the seven journeys

Behavior: each TypeScript journey checks the same things as its Python version and passes on the current game.

Port in this order, so that the helpers come before the journeys that import them:

1. `browser-meteor.ts`, the smallest, which also exercises `modelOnly` and `assets`.
2. `browser-stage.ts`, for `bitmap` and `sprite`.
3. `browser.ts`.
4. `browser-controls.ts`.
5. `browser-weapons.ts`.
6. `browser-subchief.ts`.
7. `browser-boss.ts`.

Put image helpers used by more than one journey in `test/journeys/image.ts`: decoding a screenshot or data URL buffer, `pixel(x, y)`, `rgb`/`rgba` conversion, crop and compare, `alpha_composite` and `getrgb`.

Create `test/journeys/fixture-page.ts` with `statusOf`, `advance`, `button`, `redraws` and `freeze`, as described in Decisions, when porting `browser-stage.ts`. Use it in stage, weapons, subchief and boss instead of local copies. After the milestone, search `test/journeys/` for identical function bodies. Any that remain must be merged or justified in Progress.

Rules for every journey:

- Translate one to one, in the same order: each Playwright call, argument, wait, viewport, `has_touch`, clock call (`new Date(2026, 0, 1)`), keyboard and mouse action, CDP touch command, assertion and `print`.
- Use `node:assert/strict`, and keep the context that the Python asserts print.
- Python `assert a == b` comparing lists or dicts becomes `assert.deepEqual`.
- Screenshot equality (`==`/`!=` on bytes) becomes `Buffer.equals`.
- Keep every evidence path and file name under `.agent/tmp/`, and the JSON evidence with two-space indentation.
- Export the helpers that other journeys import, and run `main` only under `if (import.meta.main)`.
- On an unexpected error, exit non-zero and print the stack, as Python does.
- Each `main` closes the browser and the served builds in `finally`, as the Python `with` blocks do.
- Keep the arguments of each journey listed in Context, parsed with `parseArgs`; an unknown option exits 2 with a usage message.

After each journey, run both versions on the same tree:

```bash
python3 tests/browser_meteor.py
node test/journeys/browser-meteor.ts
```

Use the matching names for each journey. Expected: both exit 0 and print the same `PASS` lines. Record the two exit codes in Progress. A failure only in TypeScript is a translation error to fix, except for an exact pixel assertion, which follows the stop rule in Context and limits.

Validation after the milestone: `npm run types:tooling` exits 0.

### Milestone 4: `check-task` runs the TypeScript journeys

Behavior: `npm run check:task` discovers `test/journeys/browser*.ts` in sorted order and runs each with `node test/journeys/<name>` after the check steps. It skips them when an earlier step fails, as it does today.

Edits:

- In `scripts/check-task.mjs`, the directory becomes `test/journeys`, the pattern `/^browser.*\.ts$/`, the program `node`, the printed command `> node test/journeys/<name>`, and the step name `browser:<name without .ts>`.
- In `test/sensors/check.test.mjs`, the test "check task adds every browser journey after check, and skips them when check fails" writes the stubs as `test/journeys/browser.ts` and `test/journeys/browser-meteor.ts`. The stubs are Node scripts that append to `calls.log`. The test expects the calls `['lint', 'dup', 'docs', 'browser', 'browser-meteor']` and the line `browser:browser-meteor NOT RUN (an earlier step failed)`.

Run that test first. It must fail against the old `check-task.mjs` because no TypeScript journey is called; record the failure. Then change `check-task.mjs`.

Validation:

```bash
npm run test:sensors
```

Expected: exit 0.

### Milestone 5: pixel tool

Behavior: `node scripts/journey-pixels.ts` behaves like `python3 scripts/journey_pixels.py`. The source contract is the Python file as of `0abf2c7`.

Work test first in `test/tooling/journey-pixels.test.ts`. Port the four cases of `test_journey_pixels.py` with PNGs written by `pngjs`, with the same expected lines:

- `runs=2 common=2 only_some=0 unstable=0` and exit 0;
- one pixel changed gives `unstable app.png` and a non-zero exit;
- a capture missing in the third run gives `only_some app.png`;
- the same pixels in another size gives `unstable`.

Add two command line cases that the Python tool has and its tests do not cover:

- `capture` onto an existing directory exits 1, prints `capture: <absolute path> already exists` on standard error and creates nothing;
- `compare` with one run exits 2 with an error that it needs at least two runs.

Implement `scripts/journey-pixels.ts`:

- `capture <dir>` records `browser=<version>` from `launch()`.
- It runs every `test/journeys/browser*.ts` in sorted order with `node`, writes each log to `<dir>/<name without .ts>.log`, and adds the summary line `test/journeys/<file> exit=<code>`.
- It copies the `.agent/tmp/**/*.png` files written since the start into `<dir>/png/`, keeping their relative paths, then writes `png=<n>`.
- It writes `summary.txt`, prints it, and exits 1 if any journey failed.
- `compare <runs...>` compares size and RGB bytes by relative name and prints the same lines in the same order.

Validation: `npm run test:tooling` exits 0.

### Milestone 6: parity evidence

Behavior: the spec's parity evidence exists and can be read in the pull request description.

**Planted defects.** Plant 14 defects, one at a time:

- one for each of the eight journey functions of `tests/browser.py`;
- one for each of `browser_boss.py`, `browser_controls.py`, `browser_meteor.py`, `browser_stage.py`, `browser_subchief.py` and `browser_weapons.py`.

Each defect is a small change in `src/main/kof`, such as a text, position, color or sprite, that the targeted journey asserts.

For each defect:

1. Run the Python journey. It MUST fail with its first failing assertion inside the targeted function or file, which shows the defect is a valid probe. If an earlier function catches it first, choose another defect. If that is impossible, temporarily skip the earlier calls the same way in both versions' `main`, record that, and restore them.
2. Run the TypeScript journey. It MUST fail in the same function, at the matching assertion.
3. Restore the file and confirm `git status --porcelain src/` is empty.

Record each defect in a table in `.agent/tmp/pr-description.md`, with these columns:

| Column | Content |
| --- | --- |
| # | number |
| Journey and function | the targeted journey and function |
| Defect | the file, the line and the change |
| Python result | exit code and the failing assertion's location |
| TypeScript result | exit code and the failing assertion's location |

**Captures.** Make four captures of a clean tree:

```bash
python3 scripts/journey_pixels.py capture .agent/tmp/rodadas/py-a
python3 scripts/journey_pixels.py capture .agent/tmp/rodadas/py-b
node scripts/journey-pixels.ts capture .agent/tmp/rodadas/ts-a
node scripts/journey-pixels.ts capture .agent/tmp/rodadas/ts-b
```

If those folders already exist, remove only these four first. Then compare them:

```bash
node scripts/journey-pixels.ts compare .agent/tmp/rodadas/py-a .agent/tmp/rodadas/py-b
python3 scripts/journey_pixels.py compare .agent/tmp/rodadas/py-a .agent/tmp/rodadas/py-b
node scripts/journey-pixels.ts compare .agent/tmp/rodadas/ts-a .agent/tmp/rodadas/ts-b
node scripts/journey-pixels.ts compare .agent/tmp/rodadas/py-a .agent/tmp/rodadas/ts-a
```

Expected results:

- Every journey exits 0 in every capture.
- The same `png=` count in all four captures.
- Byte-identical output from the two tools comparing `py-a` and `py-b`.
- `only_some=0` when comparing Python with TypeScript.
- Every name the Python-to-TypeScript comparison marks `unstable` is also unstable between `py-a` and `py-b`, or between `ts-a` and `ts-b`.

A capture that is stable within each language but differs between them is a rendering difference. Stop and report it.

Record the four summary lines and any unstable names in the description.

### Milestone 7: final validation and delivery

Run the commands under Validation. Then prepare `.agent/tmp/pr-description.md` following `AGENTS.md`:

- what changed and why;
- the tested commit SHA;
- each command and its result;
- the defect table and the capture comparison;
- the Chromium version;
- remaining gaps, such as docs left for pull request 3.

Commit the work in one commit, because husky's pre-commit check refuses a commit while other files are pending. Then remove this ExecPlan in a second commit (`docs: remove the browser journeys ExecPlan`), as `AGENTS.md` requires.

## Progress

- [x] Milestone 1: dependencies installed, decoder, composite and browser parity probe passed. `npx playwright install chromium` downloaded nothing. Probe: `python3 -P $CLAUDE_JOB_DIR/tmp/probe.py . > probe.json`, then `node probe.ts < probe.json` (copied into the repository root only while running, so it resolves `playwright`), with the decoder in `test/journeys/image.ts`. Result: assets 108/108 identical (size, RGBA and RGB bytes), composite 1000/1000 identical, colors 5/5, `Image.new("RGBA", (r, g, b))` alpha 255 matches, browser `159.0.8154.6` on both. `python3 -I` cannot import the user site Playwright, so the probe used `-P`.
- [x] Milestone 2: journey browser, build options and served build, test first. Reds observed, each for its behavior: seeded random `deepStrictEqual` with two different arrays before `addInitScript`; `pageFunction` `undefined !== 42` while it returned the bare string; `modelOnly` tree also held `sifuture/Main.kf`; `assets` output held every project asset (seen by ignoring the option for one run, because it was written in the same step as `modelOnly`); served build cleanup left `sifuture-browser-*` behind (and the open server kept the test process alive until killed); failing build `Missing expected rejection`. The first draft of the seeded test passed without the seed because it evaluated a string, which revealed the `pageFunction` decision. `npm run test:tooling` 41 pass, `npm run types:tooling` exit 0.
- [x] Milestone 3: seven journeys ported, each passing beside its Python version, with identical helpers merged in `fixture-page.ts`. Both versions exit 0 on the same tree, run one after the other, with identical `PASS` lines (and the boss `Chrome` line): meteor, stage, browser (29 PASS lines), controls, weapons, subchief, boss. `fixture-page.ts` also holds `bitmap`, because `redraws` and `freeze` need it and leaving it in `browser-stage.ts` would make an import cycle; `browser-weapons.ts` used an identical `canvas_image`, and `browser-controls.ts` and `browser.ts` decoded the same data URL, so all three use `bitmap`. `pausedClock` merges the identical two-line clock install that every journey repeated. Left local on purpose: `canvasShot` in stage, subchief and boss (each binds its own evidence directory), `withScene` in weapons and `withControlPage` in controls (different contexts and entry assertions), `spriteMatches` in weapons and `spriteMatches` in meteor (different sampling). `test/journeys/journey-arguments.ts` parses the arguments of every journey, and `test/tooling/journey-command-line.test.ts` checks that each journey refuses an unknown option with exit 2 and its usage and prints it for `-h` (red first: no journey existed). `image.ts` has `roundHalfEven`, which matches Python's `round()` on ties, used where the journeys round blended colors. JSON evidence keeps the keys and two-space indentation; Python writes `ensure_ascii` escapes such as `\u2191` and floats such as `160.0`, Node writes `↑` and `160`.
- [x] Milestone 4: `check-task` runs the TypeScript journeys. The updated test failed against the old `check-task.mjs` because the calls ended in `kof-tests` instead of `browser`, `browser-meteor`. A plain `.sort()` of the file names then ran `browser-meteor` before `browser`, because `-` sorts before `.`; Python's `browser.py` sorts before `browser_meteor.py`. `check-task` now sorts the names without `.ts`, which keeps today's order (`browser` first). `npm run test:sensors` 150 pass.
- [x] Milestone 5: `journey-pixels.ts` with tests. Each of the six cases in `test/tooling/journey-pixels.test.ts` was seen red for its behavior (the size case by dropping the size from the comparison key for one run). `compare` sorts names by path parts, as Python's `PurePath` does (`stage/hud.png` before `stage-x.png`), and `capture` runs the journeys in the same order as `check-task`, preserving the modification time of copied PNGs as `shutil.copy2` does. `npm run test:tooling` 49 pass.
- [x] Milestone 6: 14 planted defects and the capture comparison recorded. Each defect made both versions exit 1 inside the targeted function, at the matching assertion, with no earlier call skipped; `src/` was restored and clean after each. The table is in `.agent/tmp/pr-description.md`. Captures: every journey exit 0 in `py-a`, `py-b`, `ts-a` and `ts-b`, `png=186` in all four, browser `159.0.8154.6`; `py-a`/`py-b` compare gave byte-identical output from both tools, and `py-a`/`py-b`, `ts-a`/`ts-b` and `py-a`/`ts-a` each gave `runs=2 common=186 only_some=0 unstable=0`. Adding `const broken: number = 'x';` to `test/journeys/served-build.ts` made `npm run types:tooling` exit 1 with `served-build.ts(56,7): error TS2322`; restored, it exits 0.
- [x] Milestone 7: final validation passed: `npm ci`, `npx playwright install chromium`, `npm run types:tooling`, `npm run test:tooling` (49 pass), `npm run test:sensors` (150 pass), `npm run docs:sensor` (0 findings) and `npm run check:task` (`CHECK:TASK: PASS`, seven `browser:` TypeScript steps PASS, `python tests` PASS, no Python journey) all exit 0. The description is in `.agent/tmp/pr-description.md`; this ExecPlan is removed in the next commit.

## Validation

Final validation, in order, on the commit to be pushed, with `src/` clean:

```bash
npm ci
npx playwright install chromium
npm run types:tooling
npm run test:tooling
npm run test:sensors
npm run docs:sensor
npm run check:task
```

Expected:

- Every command exits 0.
- `check:task` lists `browser:browser`, `browser:browser-boss`, `browser:browser-controls`, `browser:browser-meteor`, `browser:browser-stage`, `browser:browser-subchief` and `browser:browser-weapons` as PASS, and no Python journey.
- Its `python tests` step still passes, because the Python files remain until pull request 3.

Also check that the type check still fails on a broken type (spec acceptance 8): temporarily add `const broken: number = 'x';` to `test/journeys/served-build.ts`. `npm run types:tooling` must fail naming that line. Then revert it.

Acceptance map. Before delivery, check each expectation against its source, separately from checking that the evidence proves it. Record the observed result next to each item, and any gap as unverified rather than satisfied.

| Spec acceptance | Evidence |
| --- | --- |
| 4, journeys | Milestone 3 exit codes for both versions, and `check:task` PASS lines. |
| 4, `test_journey_browser` | `test/tooling/journey-browser.test.ts`. |
| 5, planted defects | The 14-row table from Milestone 6. |
| 6, pixels | The four-capture comparison from Milestone 6, and `test/tooling/journey-pixels.test.ts`. |
| 8, types | `types:tooling` passing, and failing on the planted type error. |
| `check-task` discovers and runs the journeys | `test/sensors/check.test.mjs` and the real `check:task` output. |

Spec acceptances 1, 2, 3 and 7 were delivered by pull request 1. 9 (CI) and 10 (no Python) belong to pull request 3.
