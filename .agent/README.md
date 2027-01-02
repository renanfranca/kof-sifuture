# SiFuture maintainer notes

Current state for maintainers and agents. Product documentation starts at [README](../README.md) ([Português](../README.pt_BR.md)). Rewrite this file when the state changes; do not append a log.

## Validate

`npm run check` is the local gate: secrets, the pinned Kof version in [`.kof-version`](../.kof-version), the TypeScript type check, JVM and JS type checks, TypeScript tooling tests, the Ranking Worker's type check and tests, Kof tests on JVM and JS, the cheap Kof sensors, documentation links, `tests/ci-contract.sh` when a file that CI runs changed, the tests of the sensors when a sensor file changed, mutation of the production `.kf` files changed against `main`, and StrykerJS mutation of the Worker when any file under `ranking-worker/` changed. Every checkout needs `npm install` and `npm ci --prefix ranking-worker` once. `npm run check:task` adds the eleven browser journeys, all at the same time. Each `git commit` runs `npm run check -- --since HEAD` through husky: the same gate on what is not committed yet, refused when the working tree has anything outside the commit or the change is too large; the manual `npm run check` still compares with `main` and closes the work before the pull request. [SENSORS.md](../SENSORS.md) lists every command and rule; the [development guide](../docs/desenvolvimento.md) has the recipes.

Check the active tools with `kof version` and `command -v kof-mut`. Do not copy their versions into notes.

## Things that are easy to get wrong

- **Only match rules go in `src/main/kof/sifuture/game/`.** `rulesVersion` is a hash of every file there, and the Worker refuses, with `outdated_version`, the score of a match started on another version. Screens go in `screens/`, drawing and controls in `sifuture/`.
- **The installed `kof-mut` is a separate copy.** It changes only when `./install.sh` runs again in an updated KofMut checkout, and it ignores configuration keys it does not know. `fastJvmCommands` needs a KofMut installed from merge `1234290` or later, and `warmTestCompiler` needs merge `33ba8b5` or later; `kof-mut --version` does not show whether that merge is installed. `mutantSchemata` needs 0.5.0 or later, and 0.5.1 to run with `WorldScene.kf` in the scope; 0.5.1 still turns it off when `EffectScene.kf` is in the scope (the report says `mutantSchemata=disabled`), so commit that file apart from a large change; `kof-mut --version` shows both.
- **Mutation is sensitive to machine load.** `kof-mut.json` gives each command 120 s (the Stop hook lowers it to 30 s in its temporary copy) and evaluates four mutants at a time. Heavy work in parallel can turn a mutant into `Timeout`. On the 27 files of `game/`, the slowest mutant took 7.1 s with `fastJvmCommands` and 17 s without it; see [mutation-performance.md](mutation-performance.md).
- **`kof test <dir>` is not used.** It compiles each file as its own program and was about three times slower. `scripts/kof-tests.mjs` groups the suites into one program on JS and into batches on the JVM (64 KB method limit, Kof4j #1276), so state left by one suite can reach another; the `mystery-guest` rule guards that.
- **Build and type check go through a prepared tree.** `scripts/kof-project.ts`, the command the gate, the Stop hook and KofMut use, copies the sources to a temporary tree outside any Kof project. Set `TMPDIR` outside the checkout if it complains. The CI Pages build runs the same command, and only on `main`: `tests/ci-contract.sh` executes the text of that step, and `npm run check` runs it when the workflow or a script changed.
- **`SENSOR design: PASS` proves only the shape of the review.** Over a planted design problem, Luna recorded 0 findings in four of four measured runs and Sol missed it in one of four; see [design-review-luna.md](design-review-luna.md). Handing Sol's review to Luna fixed the problem in four of four runs, but Sol also reported findings in both control runs with nothing planted, so the split is not automated; see [design-review-split.md](design-review-split.md). Measure with Engram off, because it injects the maintainer's recent prompts into every Codex session.
- **Luna on real tasks: three of three measured.** Under sensor pressure Luna changes the design or the sensor: on ranking delivery 2 she excluded a file from mutation, and on delivery 3 the 90 s mutation limit made her move the held Enter rule out of `ControlKeys` without recording it. Delivery 3 killed 85 of 85 mutants and still shipped two visible defects. On delivery 4 she respected every stop, but the design came out of the plan and of the `long-file` and mutation limits, and her own design review found one of the seven items of the external blind review. The Stop does not see files committed within the turn, so it asked for a design review only once, on delivery 4; she then reviewed every changed file, but superficially. The review now comes before each commit, by `AGENTS.md`, and the Stop is unchanged. Keep the external review of each handoff. See [luna-real-tasks.md](luna-real-tasks.md).
- **Journey captures are not a test.** Two runs are not promised identical pixels (see [issue #42](https://github.com/renanfranca/kof-sifuture/issues/42)); the journeys' assertions are what count.
- **Local evidence stays out of Git.** Logs, captures and KofMut reports go to `.agent/tmp/`, which `.gitignore` hides, so they never keep the pre-commit hook from running.

- **Measure the story on a phone before adding pieces.** The galaxy, with 1,300 points, already runs at the limit of 60 pictures per second; see [story-pictures.md](story-pictures.md).

## Open work

Pending work is tracked in the maintainer's Notion page "Pendências de desenvolvimento", not here and not in GitHub issues. The open v1 goals and the Android APK blocker moved there from issues #50 and #15, which stay closed as history.

## Records and history

- An ExecPlan lives in `.agent/execplans/` only while its branch is open; the pull request that completes the work removes it.
- Older plans, specifications, validation records and the root `EXECPLAN.md` are preserved in the tag `agent-records-2026-12`. List them with `git ls-tree -r --name-only agent-records-2026-12 .agent` and read one with `git show agent-records-2026-12:<path>`, or browse them on [GitHub](https://github.com/renanfranca/kof-sifuture/tree/agent-records-2026-12/.agent).
