<a id="desenvolvimento"></a>

# Development

[English](desenvolvimento.md) | [Português (Brasil) — pt-BR](desenvolvimento.pt_BR.md)

[Back to the project overview](../README.md) ·
[How to play](jogar.md) ·
[Expected behavior](regras-do-jogo.md) ·
[CI and publishing](ci-e-publicacao.md)

This guide covers requirements, local commands, and how temporary source
preparation works. Run the recipes from the SiFuture checkout root.

<a id="requisitos"></a>

## Requirements

Use Node 24 and a Kof installation available on `PATH`. Check them with:

```bash
node --version
kof version
```

The [installation training](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/distribution/install.md#L13)
describes the package:

> The official package contains: compiler, CLI, runtime, stdlib, tooling, editor
> support, embedded OpenJDK and documentation.

The official package includes the JVM required by its launcher. A Kof source
checkout is useful for consulting implementation and documentation; it is not
required to compile this game. To obtain and verify the same distribution used
by a CI run, follow the [reproduction recipe](ci-e-publicacao.md#reproduce-a-distribution).

<a id="compilador-escolhido"></a>

## Choosing a compiler

`--kof CAMINHO` takes precedence over the `KOF` environment variable, followed
by `kof` from `PATH`. The [canonical script](../scripts/kof-project.ts#L216)
expresses that order; the bare name `kof` is resolved from `PATH` when the
command runs:

```ts
const kofExecutable = (override?: string): string => override || process.env.KOF || 'kof';
```

The first available value wins. Pass `--kof /path/to/kof` to `build` or
`test` to select it explicitly. If `KOF` is still set from an earlier
procedure, run `unset KOF` to return to the `PATH` version.

<a id="compilar-e-abrir-a-aplicação"></a>

## Build and open the app

`build --output` takes the directory for the completed site:

```bash
node scripts/kof-project.ts build --output /tmp/sifuture-game
node scripts/serve-build.ts /tmp/sifuture-game
```

After a successful build, visit `http://127.0.0.1:8766/`. An HTTP server is
needed because the page loads JS modules and sprites from `assets/`. Stop it
with `Ctrl+C`. `serve-build.ts` listens only on `127.0.0.1`; `--port PORT`
selects another port. Use the [gameplay journey](jogar.md#start-a-game) to check the
opening, movement, pause, and return flow.

[Learn Kof JS](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/37-kofjs.md#L54)
describes the output:

> `kof build --target=js` generates `index.html` + modules: serve the
> folder as a static web application (any HTTP server).

The wrapper produces that set and copies the game's assets. A successful
compile does not prove graphical presentation or browser controls; those are
separate checks.

<a id="executar-os-testes-de-regras"></a>

## Run the rules tests

A **suite** is a file containing test cases that exercise behavior. Canonical
Kof suites live in `src/test/kof/sifuture/game/`, one file per subject
(controls, meteors, weapons, items, stage, result, subchief and boss), and use
the real implementation in `src/main/kof`. `JourneyScenarios.kf` holds shared
preparation functions and has no tests. The suites of the menu, the opening, the
hangar, and the pause live in `src/test/kof/sifuture/screens/`, with
`ScreenScenarios.kf`.

```bash
node scripts/kof-tests.mjs --target jvm
node scripts/kof-tests.mjs --target js
kof test src/test/kof/sifuture/game/BossJourney.kf --module-root src/test/kof --target jvm
```

[kof.toml](../kof.toml) declares both roots in `[sources]`, so a suite reaches
the app. [scripts/kof-tests.mjs](../scripts/kof-tests.mjs) finds every `.kf`
under `src/test/kof`, with no list to maintain, writes a temporary entry
`src/test/kof/KofTestsEntry*.kf` that imports all of them (ignored by Git and
by the discovery), runs `kof test` on it and deletes it, also on failure.
Placed at the test root, the entry needs no `--module-root`, so the script
does not depend on that option. On JS, everything runs at once. On the JVM, a
suite with more than 20 files runs in batches, each in a temporary copy of the
project: Kof puts every test of a run in one method, and the JVM limits a
method to 64 KB ([issue #1276](https://github.com/KofLang/Kof4j/issues/1276)).
A failing test fails the run, and so does a run
in which no test executed. The last
command runs one file alone (`--module-root` needs Kof 0.7.0 or later).

**Temporary bridge:** `kof test <dir>` compiles each file as its own program.
Measured on 07/11/2026, that was about three times slower and made KofMut
time out ([acceptance record](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/sensor-debt-payoff.md)).
The script groups the suites into one program on JS and into batches on the
JVM until Kof offers this natively; then the script gives way to the Kof
option. Because several suites share a program, state left by one suite could reach another; the `mystery-guest`
rule guards hooks that fill shared state.

The run uses the official runner. [Learn Kof: Testing](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/23-testing.md#L42)
teaches:

> Each test runs **in isolation** (one failing does not interrupt the others).

## Ranking Worker

The server of the online ranking is a Cloudflare Worker in
[ranking-worker](../ranking-worker/package.json), written in TypeScript, with its
own dependencies and a D1 database, Cloudflare's SQLite. The
published game and the local one each use their own Worker and database. The game
can send a completed match score and display
the updated top ten on the result screen or on the Ranking screen from the main
menu. Install the Worker dependencies once
per checkout. To run both game and Worker together:

```bash
npm ci --prefix ranking-worker
npm run ranking:local
```

This builds and serves the game at `http://127.0.0.1:8766/`, starts the Worker
with its migrations at `http://127.0.0.1:8787/`, and prints both addresses.
Press `Ctrl+C` to stop both. The ranking is off in the source, in
`RankingSetting.kf`; the build options turn it on. `--ranking` alone uses the
local address, and the [GitHub Pages build](ci-e-publicacao.md#ranking-publication)
adds `--ranking-address` with the online one:

```bash
node scripts/kof-project.ts build --output .agent/tmp/ranking-web --ranking
```

To run only the Worker, use `npm run ranking:worker`. To send an entry and read
the ten best while it is running:

```bash
curl -X POST --data '{"name":"ANA","score":3300}' http://127.0.0.1:8787/ranking
curl http://127.0.0.1:8787/ranking
```

Both answer `[{"name":"ANA","score":3300}]` on an empty database.

An entry has one field: a name or an [Énóis](https://enois.ia.br) username that
starts with `@`, never both. A name that starts with `@` becomes a link to the
profile, and nothing else is shown beside it, so nobody can put an offensive
name on a link to someone else's profile. Both have at most 80 characters, the
size of the column Énóis stores the username in, without counting the `@`; a
line longer than the screen ends in "…". Spaces around the entry are removed,
and capital letters after the `@` become small. The server stores the username,
never an address, so an entry cannot link to another site. **Nobody checks that
the profile exists or belongs to the player.**

An invalid
entry, such as a score of 0, answers 400 and is not stored. The rules, with their
expected outcomes, are in
[validation-cases.json](../ranking-worker/validation-cases.json), which the Kof
tests also read to check the game's entry rule.

A connection may send ten entries in any 60 seconds, invalid ones included; the
next one answers 429 and is not stored. Reading has no limit. Each internet
address has its own counter in memory
([send-counter.ts](../ranking-worker/src/send-counter.ts)), and the address is
never written to the database. People who share an address share the limit, and
someone who changes address escapes it. Cloudflare's ready made `ratelimits`
binding was tried first: online, it let 101 of 117 entries through in one minute.

To see or remove entries:

```bash
npm run ranking:entries -- list
npm run ranking:entries -- remove 12
npm run ranking:entries -- list --online
```

Each line shows the id, the score and the name. The command changes the local
database; only `--online` reaches the published one, and it needs
`npx wrangler login` in `ranking-worker/`. A removal cannot be undone.

The local data lives in `.agent/tmp/ranking-d1/`, outside Git, and survives a restart.
To start over, stop the Worker and delete that directory. The tests use their own
storage and never touch it.

To run only the Worker's tests, inside `workerd` (the runtime Cloudflare uses),
or only its mutation with StrykerJS:

```bash
npm --prefix ranking-worker test
npm --prefix ranking-worker run mutation
```

### Replay verifier and local audit

The local verifier polls `GET /ranking/pending` with `VERIFIER_TOKEN`,
replays each match using the Kof JS replay module, posts the verdict to
`POST /ranking/verdict`, and archives compressed `.json.gz` records outside
Git (by default under `~/.local/state/kof-sifuture-ranking/`, with no IP
addresses): `rejected/` rotates past 200 files or 50 MB, `verified/` rotates
past 200 MB, and `audit.jsonl` keeps the compact summary line for every
verdict.

Run a single verification pass or inspect the audit archive with:

```bash
npm run ranking:verify -- --ranking-url https://WORKER_HOST --token "$VERIFIER_TOKEN"
npm run ranking:audit -- list
npm run ranking:audit -- list --all
npm run ranking:audit -- show 12
```

For continuous 60-second verification on an always-on machine, keep a
dedicated clone separate from your working checkout (for example
`~/projects/kof-sifuture-verifier`) so automatic `git pull --ff-only origin
main` on a `rulesVersion` mismatch never touches your work. Store
`RANKING_URL`, `VERIFIER_TOKEN`, and `RANKING_VERIFIER_REPO` in a `0600` file
such as `~/.config/sifuture-ranking-verifier.env`, then enable user units:

- `~/.config/systemd/user/sifuture-ranking-verifier.service`: `Type=oneshot`,
  `EnvironmentFile=%h/.config/sifuture-ranking-verifier.env`,
  `WorkingDirectory=%h/projects/kof-sifuture-verifier`,
  `ExecStart=/usr/bin/env npm run ranking:verify`
- `~/.config/systemd/user/sifuture-ranking-verifier.timer`:
  `OnBootSec=30s`, `OnUnitActiveSec=60s`, `Unit=sifuture-ranking-verifier.service`

Enable with `systemctl --user enable --now sifuture-ranking-verifier.timer`.
By default, `systemd --user` timers only run while your account is logged in
(a locked screen keeps them running, a reboot or logout stops them). To keep
enabled user units running after boot without logging in, run
`sudo loginctl enable-linger "$USER"` (check what is enabled first with
`systemctl --user list-unit-files --state=enabled`, and revert with
`sudo loginctl disable-linger "$USER"`).
When the pull brings new commits, the run ends there and the next one judges
the remaining entries, so the replay engine is always built by the same
version of the scripts and the game. The engine is saved under
`engine/<rulesVersion>/` in the state directory; a saved engine that does not
load is discarded and rebuilt in the same run.
When `rulesVersion` still differs with nothing new to pull (or the update fails),
the verifier leaves the entry pending and sends a desktop notification via
`notify-send`.

<a id="sensores-de-qualidade"></a>

## Quality sensors

Run `npm install` once after cloning. It installs the development
dependencies, including husky, which sets up the pre-commit hook; `npm run sensors:doctor` shows
whether it is installed. Run `npm ci --prefix ranking-worker` once too: the gate
checks the [Ranking Worker](#ranking-worker) and fails without its dependencies. `npm run check` is the local gate: secrets, the TypeScript type
check, JVM and JS type checks, TypeScript tooling tests, the Worker's type check and tests, Kof tests on JVM and JS, the cheap Kof sensors, documentation links, the [simulated CI run](ci-e-publicacao.md#verificações-locais-de-infraestrutura) when a file it depends on changed, the tests of the sensors when a sensor file changed, mutation of the
production `.kf` files changed against `main`, and mutation of the Worker when any file under `ranking-worker/` changed, tests included. It stops at the first failure,
so mutation never runs on a red baseline. `npm run check:task` adds the ten
browser journeys, all at the same time. Both list the time of the slow steps.

Each `git commit` runs `npm run check -- --since HEAD`: the same gate, with
lint, duplication and mutation on what is not committed yet, at most 25
production `.kf` files and 600 s of mutation. It refuses the commit when the
working tree has anything outside it, a change without `git add` or a new file
not added, and lists those files. Add them to the commit, or set them aside
with `git stash --include-untracked`, commit, and run `git stash pop`. A
`scope-too-large` refusal asks for smaller commits. When the commit closes a
merge with conflicts, lint, duplication and mutation look only at the files
that differ from both parents, so what came from `main` unchanged is not
checked again. Run `npm run check`
against `main` before opening a pull request; `--no-verify`, rebases and
merges without conflicts skip the hook.

```bash
npm run check
npm run lint:sensor
npm run sensors:debt
```

Limits: file 300 lines (1000 in test code), function 25, complexity 10,
parameters 4, depth 2, statements 17; CPD 50 tokens and 5 lines, not applied
to test code. [SENSORS.md](../SENSORS.md) lists
every command and rule.

## Agent hooks

The sensors are tied to the events of an agent session, sharing the core
scripts across three agents: [`.codex/hooks.json`](../.codex/hooks.json) serves
the Codex CLI (`codex` in a terminal, the desktop app, and `codex exec`, which
`luna`, `lc` and `lp` use),
[`.claude/settings.json`](../.claude/settings.json) serves Claude Code, and
[`.agents/hooks.json`](../.agents/hooks.json) serves Antigravity. Their
state lives in `.sensors/ledger/`, which Git ignores. The events below use the
Codex names and messages; [In Claude Code](#in-claude-code) and
[In Antigravity](#in-antigravity) list what differs.

- **SessionStart** takes a snapshot of the dirty files in the worktree. A
  resumed session keeps its earlier snapshot, so a change made while the
  session was closed shows up at the next command.
- **PostToolUse**, after each `Bash` or `apply_patch`, compares the worktree
  with the last look and runs `lint`, `dup` and `gitleaks` on the files that
  changed. A file that is not `.kf` only goes through Gitleaks. With a
  finding, Codex shows the agent a tool error that starts with "The command
  ran", because the command already ran. The changed files go into the
  session ledger.
- **Stop**, at the end of the turn, looks at the ledger files that are still
  dirty. With an empty ledger it looks at the whole dirty worktree. It runs
  the cheap sensors, then JVM and JS type checks, then the Kof tests on JVM
  and JS, then mutation, and stops at the first group that fails. The tests
  have a 120 s budget. The type check is the normal project check, which
  already imports every production directory, so a new file that nothing
  imports yet is still checked.
  Mutation runs only when the tests passed, on the whole production `.kf`
  files (under `src/main/kof/`) in that scope, so a change to tests alone does
  not mutate anything. It takes at most 25 files, and KofMut gets an 85 s
  budget inside a 90 s limit. A surviving mutant hands the turn back with
  `file:line:column ERROR mutant-survived` and the replacement that survived.
  A survivor is known by its location and its replacement, so another
  mutant that survives at the same place is a new finding.
  More than 25 files, a run out of time and a run with no usable result
  (`scope-too-large` or `mutation-unavailable`) also hand it back once and
  then only report; they never pass. When the budget runs out and KofMut
  published a report for this run, the Stop lists the survivors already
  known and how many mutants were still pending.
  When something fails, the Stop hands the turn back to the agent with the
  findings, at most once per set of findings and three times per session.
  A new set is handed back even right after a push back, when Codex sets
  `stop_hook_active`, because a `codex exec` session has a single turn. A
  repeated set, or a fourth one in the session, is only reported. Each
  verdict is kept in `.sensors/ledger/<session>.stop.log`, because Codex does
  not always show the Stop message, with `verdict=ran` or `verdict=reused`
  and the time the Stop took (`took=`). A passing verdict is reused while
  HEAD, the scope and the content of every changed file stay the same, so
  the Stop after a recorded design review, which only writes under
  `.sensors/`, answers at once. A failing verdict always runs again. Known
  limit: the key leaves out tool versions, so a KofMut, Kof or Node upgrade
  between two Stops of one session, with no file change, reuses the verdict
  of the old tool.
- **Design review**, at the end of the same Stop. When every sensor passed
  and the scope has source files (under `src/`, `test/`, `tests/` or
  `scripts/`) that no recorded review of this session covers, the Stop hands
  the turn back with `SENSOR design: DUE` and lists those files. It asks even
  when Codex sets `stop_hook_active`, right after a push back, because a
  `codex exec` session has a single turn. The agent runs
  `npm run design:scope`, answers the twelve questions of
  [`.agents/skills/design-sensor/SKILL.md`](../.agents/skills/design-sensor/SKILL.md)
  and records the answer with `npm run design:review -- -`. The recorder
  refuses a review that skips a listed file, has more than five findings,
  cites a question outside 1 to 12, points at a path that does not exist, or
  leaves `what`, `why` or `instead` too short. The Stop does not check that
  the findings were fixed, although `AGENTS.md` tells the agent to fix them:
  the next Stop lets the turn end with `design: reviewed at <time>`, and
  `npm run design:report` shows the report kept in `.sensors/design/`.
  Source that appears after a review is asked for again, alone. Without a
  recorded review the Stop asks at most twice, then ends the turn with a note
  that the review was not recorded, until a review is recorded. Codex lists
  the skill from `.agents/skills/` without being told, and the Stop message
  names the file anyway.

Turning them on in Codex takes two steps, both yours:

1. Trust the project, by accepting the prompt when Codex opens it or with
   `codex exec --trust`. Trust is recorded for the main checkout path. A
   worktree of the same repository reads that checkout's manifest.
2. In interactive Codex, open `/hooks` and approve the three hooks. When a
   hook declaration in `.codex/hooks.json` changes, it comes back as
   `modified` and needs approval again. Changing the scripts themselves does
   not.

### In Claude Code

- The sensors run after each `Bash`, `Edit`, `Write` or `NotebookEdit`. A
  finding appears next to the result of the tool.
- A `Bash` command that fails fires another event, **PostToolUseFailure**. The
  same sensors run, and the finding arrives as added context that starts with
  "The command failed, but its changes are on disk."
- They need no approval of their own: an interactive session runs them once
  you trust the folder, and `claude -p` runs them without asking. `/hooks`
  only lists them.
- The Stop also runs while a background command is still running, so it can
  compete with that command for the machine.
- When a session enters a worktree after it started, the hooks still look at
  the checkout where it started.
- `.claude/settings.local.json` is for personal settings, and Git ignores it.

### In Antigravity

- **SessionStart** shares `scripts/worktree-baseline.mjs` using
  `conversationId` and emits `{}` on stdout to satisfy Antigravity's strict
  protojson contract.
- **PostToolUse** runs after `edit_file`, `write_file` or `run_command`. It
  combines `toolCall.args.Path` (normalized to repository-relative paths) with
  `worktree-watch` so edits are checked even when `SessionStart` did not run
  first. For `edit_file` and `write_file`, findings come back in
  `overwriteResult`. For `run_command`, the hook emits `{}` to preserve the
  command output and stores the report in `.pending-sensor.txt`.
- **PreInvocation** delivers any pending `run_command` report once through
  `injectSteps` (`systemMessage`) and deletes the pending file.
- **Stop** runs only when `terminationReason` is absent or `NO_TOOL_CALL` and
  `fullyIdle` is not `false`, avoiding heavy checks on cancellations, errors,
  and pauses waiting for background commands. It keeps the full `kof-sifuture`
  policy (pushback limits, `SENSOR design: DUE` even when
  `continuationActive` is `true`, and passing verdict reuse), logs
  `terminationReason`, `fullyIdle` and `continuationActive` in `.stop.log`,
  and translates the verdict to `{ "decision": "continue", "reason": ... }`
  or `{ "decision": "allow" }`.
- To remove the Antigravity hooks, delete `.agents/hooks.json`.

### Check them and turn them off

`npm run sensors:doctor` shows, under `Codex hooks`, `Claude Code hooks` and
`Antigravity hooks`, the manifest, the scripts of each event, and each agent's
own `last fired` timestamp (fed by `--agent` in each manifest). Under
`Last fired, by any agent`, it keeps the last time `SessionStart`,
`PostToolUse` and `Stop` completed. The `node` in `~/.local/bin` appears under
`Codex hooks`.

`SENSORS=git` turns the hooks off for a session. To remove them for good,
delete `.codex/hooks.json`, `.agents/hooks.json`, or the `hooks` of
`.claude/settings.json`. The Codex
desktop app may inherit a `PATH` with only
`~/.local/bin`, so `node`, `mvn` and `java` need links there. The `node` link
points at a fixed nvm version and has to be redone when the default changes.

Known limits:
- The watcher credits the session with any change to the worktree while it
  is open, even one made by another editor.
- When the same test stays red after a hand back, the Stop only reports and
  the agent can end its turn.
- The design review is a nudge, not a guarantee. The recorder checks the
  shape of the review, not the quality of the judgment, so an agent can
  record `"findings": []` without reading anything. A file already reviewed
  and edited again later is not asked for again. `npm run check`, the
  pre-commit hook and CI run no design review. The Stop does not see files
  committed before the turn ends, so `AGENTS.md` asks for the review before
  each commit.

## Check and mutate a source file manually

Run the JSON check and complete test suite on both supported project targets:

```bash
node scripts/kof-project.ts check --target jvm --json --kof kof
node scripts/kof-project.ts check --target js --json --kof kof
node scripts/kof-tests.mjs --target jvm
node scripts/kof-tests.mjs --target js
```

`kof-mut.json` configures KofMut to use the JVM versions: the type check
through the wrapper and the tests through `scripts/kof-tests.mjs`, with the
`kof` executable resolved from `PATH`. Each complete check or
test command has a timeout of 120 seconds in `kof-mut.json` (used by `check`
and pre-commit); the Stop hook lowers `commandTimeoutMs` to 30 seconds in its
temporary copy so a hanging mutant does not exhaust its 90 s limit; `budgetMs: 0`
removes only the overall evaluation budget. `maxParallelMutants: 4`, the KofMut maximum,
evaluates up to four mutants at a time; avoid other heavy work during a run,
because an overloaded machine can push a command past the timeout.
`fastJvmCommands: true` makes KofMut add `-XX:TieredStopAtLevel=1` to
`JAVA_TOOL_OPTIONS` of every check and test command, so these short JVM
processes stay on the fast first compiler tier. Mutant states do not change.
In the [acceptance record](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/fast-jvm-commands.md), runs
with the key took 44% to 74% of the default time on a busy machine; the
KofMut measurement on a quiet machine found about 62%. On the 27 files of
`src/main/kof/sifuture/game/` ([measurement note](../.agent/mutation-performance.md)),
all 630 mutants were `Killed` with and without the key, no mutant hit
`Timeout` only with the key, and the slowest mutant with the key took 7.1 s
against the 30 s timeout used then (17 s without it). Each command
stderr log gains the notice `Picked up JAVA_TOOL_OPTIONS`. The key needs a
KofMut installed from merge `1234290` (renanfranca/kof-mut#8) or later: an
older KofMut ignores it without an error.

`warmTestCompiler: true` makes KofMut try each mutant on a faster path before
the two configured commands. With `mutantSchemata` also on, as here, it runs only
when schemata is disabled. After the baseline, KofMut starts one long lived
Kof compiler process per parallel slot, up to four here, and makes a trial.
stdout shows exactly one line: `warmTestCompiler=ready`, or
`warmTestCompiler=disabled: <reason>`, and a disabled run uses the configured
commands for every mutant. The faster path can only record `Killed`, with
`warm test compiler` in the mutant's `evidence`; every other outcome goes
through `checkCommand` and then `testCommand` as before. A mutant killed on this
path uses neither command, so one that only the type check would reject can be
`Killed` instead of discarded. The suites share one JVM on this path, as they
already do in `scripts/kof-tests.mjs`. Mutants that are not killed pay for the
attempt too, so a run with many survivors, discarded candidates or timeouts can
be slower with the key. The compiler processes stay alive during the run and use
about 2.5 to 3 GiB of memory in total. In one indicative run of each
configuration on `BossShot.kf` and `ControlKeys.kf`, the key took 40% of the
time without it and all 86 mutants were `Killed` in both
([measurement note](../.agent/mutation-performance.md#warmtestcompiler)). The
key needs a KofMut installed from merge `33ba8b5` (renanfranca/kof-mut#20) or
later, which limits the heap of each compiler process to 768 MiB unless
`JAVA_TOOL_OPTIONS` already sets a limit. KofMut before 0.4.0 ignores the key
without an error, and `kof-mut --version` does not show whether a 0.4.0 has the
heap limit.

`mutantSchemata: true` makes KofMut compile the project once with every mutant
inside and activate one at a time (mutant schemata). After the baseline, stdout
shows exactly one line: `mutantSchemata=ready`,
`mutantSchemata=partial (excluded N file(s): <files>)` or
`mutantSchemata=disabled: <reason>`. When it is `ready` or `partial`,
`warmTestCompiler` does not start and prints no line; in a `partial` run, the
mutants of the files left out, which KofMut could not compile this way, go
through the configured commands. When it is `disabled`, the run falls back to
`warmTestCompiler` and then to the configured commands. `check` and the Stop
[show the reason or the files](../SENSORS.md#commands). Each mutant runs only
the tests that reach it and stops at the first failure. Before recording
`Killed`, KofMut checks that the tests it ran pass without the mutation. This path can only record
`Killed`, with `mutant schemata` in the mutant's `evidence`; every other outcome
goes through `checkCommand` and then `testCommand` as before. A mutant killed on
this path uses neither command, so one that only the type check would reject can
be `Killed` instead of discarded. KofMut refuses this path when a test file
declares hooks (`beforeAll`, `afterAll`, `setup`, `beforeEach`, `teardown` or
`afterEach`), which this project does not use. The numbers are in the
[measurement note](../.agent/mutation-performance.md#mutantschemata). The key
needs KofMut 0.5.0 or later, which `kof-mut --version` shows; an older one
ignores it without an error. Use 0.5.1 or later: 0.5.0 has neither `partial` nor
that check, and turns schemata off for any run that includes `WorldScene.kf`.

The current explicit scope in
[`kof-mut-scope.json`](../kof-mut-scope.json) selects the whole `Background.kf` and `Meteor.kf` files. Edit this JSON array to select other
production `.kf` paths; entries are explicit paths, not globs. KofMut copies
the configured inputs and evaluates this scope in isolated project copies.

Run these Bash recipes from the **SiFuture checkout root**, invoking the
`kof-mut` executable resolved from `PATH`. The installed KofMut changes only
when `./install.sh` is run again from an updated KofMut checkout; selecting
another compatible `kof` on `PATH` does not update KofMut itself. The first recipe captures
stdout, stderr and the native process exit in `<run_id>.exit` under
`.agent/tmp/kof-mut-runs/`, and places the report beneath
`.agent/tmp/kof-mut-reports/`. Each invocation gets a new UUID. Keep
`run_id` in the interactive shell for the later inspection:

```bash
if run_id=$(node -e 'console.log(crypto.randomUUID())'); then
  (
    mkdir -p .agent/tmp/kof-mut-runs .agent/tmp/kof-mut-reports || exit 2
    exec 3> ".agent/tmp/kof-mut-runs/$run_id.stdout" || exit 2
    exec 4> ".agent/tmp/kof-mut-runs/$run_id.stderr" || exit 2
    if kof-mut run \
      --project "$PWD" \
      --files "$PWD/kof-mut-scope.json" \
      --config kof-mut.json \
      --report-dir "$PWD/.agent/tmp/kof-mut-reports" \
      --run-id "$run_id" >&3 2>&4; then
      exit_code=0
    else
      exit_code=$?
    fi
    exec 3>&- 4>&- || exit 2
    printf '%s\n' "$exit_code" > ".agent/tmp/kof-mut-runs/$run_id.exit" || exit 2
    cat ".agent/tmp/kof-mut-runs/$run_id.stdout" || exit 2
    cat ".agent/tmp/kof-mut-runs/$run_id.stderr" >&2 || exit 2
    printf 'exit=%s run_id=%s\n' "$exit_code" "$run_id" || exit 2
    exit "$exit_code"
  )
else
  (exit 2)
fi
```

The parentheses run `exit` in a subshell: the interactive terminal remains
available. After presenting the evidence, the recipe returns the native
code saved in `.exit`, including a rejection. Its own failure to prepare,
save, read or present necessary evidence returns 2 instead. `.exit` records
the KofMut result; it does not replace checking the recipe's final `$?`.

Read only the report path announced by this invocation's `reportPath=` line.
Decode the value as JSON (it is a JSON string, so do not strip quotes by
hand), then inspect that file. For example, with Node and `jq` installed:

```bash
(
  [ -n "${run_id:-}" ] || exit 2
  exit_code=$(cat ".agent/tmp/kof-mut-runs/$run_id.exit") || exit 2
  case "$exit_code" in ''|*[!0-9]*) exit 2 ;; esac
  [ "$exit_code" -le 255 ] || exit 2
  report_path=$(node -e 'const lines=require("node:fs").readFileSync(0,"utf8").split("\n").filter((line)=>line.startsWith("reportPath=")); if(lines.length!==1) process.exit(1); const report=JSON.parse(lines[0].slice("reportPath=".length)); if(typeof report!=="string"||!report) process.exit(1); console.log(report)' \
    < ".agent/tmp/kof-mut-runs/$run_id.stdout") || exit 2
  jq -e -s --arg run_id "$run_id" \
    'select(length == 1) | .[0] | select(.runId == $run_id) | {runId, scope, baseline, counts, status}' "$report_path" || exit 2
  exit "$exit_code"
)
```

Inspection also returns the recorded native code after displaying the
report; a missing/invalid exit record, failed report discovery, mismatched
`runId`, or failed reading/presentation returns 2. In the same terminal,
`printf '%s\n' "$?"` immediately after either recipe shows that recipe's
result. Preserve previous files; neither recipe searches for or deletes them.

Do not use a fixed `report.json` path or search for the newest report. The
announced path identifies this invocation; its final JSON and exit code must
agree. A `complete` result with exit 0 means all applicable mutations were
detected for this scope. `complete` with exit 1 means at least one survived
and fails quality acceptance. `baseline_failed` or `error` with exit 2 is
unavailable/rejected; `incomplete`, `no_scope` or `no_mutants` with exit 3
does not approve quality. Only the check and the Stop accept an `incomplete`
caused by syntax that KofMut does not traverse, and they show it; the exact rule
is in [SENSORS.md](../SENSORS.md#commands). Inspect survivors on their merits; do
not invent a requirement or add an artificial test just to eliminate one.

Earlier survivors in `Meteor.kf` were equivalent mutants. Refactoring removed
the constructions that produced them instead of annotating them, and in the
[last recorded run](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/fast-jvm-commands.md)
of the current scope every mutant was `Killed`, with `complete` and exit 0.

`scripts/kof-tests.mjs` runs every suite under `src/test/kof`, in one Kof
invocation on JS and in batches on the JVM, and a failed case does not stop the other cases. Incomplete or
contradictory output cannot approve the baseline or detect a mutation. The
[CLI training](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/tooling/cli.md)
documents `kof test` and `--target`; the wrapper prepares sources before
calling that tool.

**Preserved teaching experiment:** temporarily change `SHIP_SPEED` from `5`
to `4` in a validation copy of `Rules.kf`, observe the movement test fail,
then restore `5`. This guide does not claim that the experiment was rerun. A controlled change
that makes the test fail demonstrates that the test observes the expected
speed, beyond merely accepting a process that exits without error.

<a id="raiz-de-fontes-e-workaround"></a>

## Source root and workaround

A **workaround** is a temporary detour around a tool limitation. A **source
root** is the directory from which packages and imports locate files. This
project keeps the app in `src/main/kof`, tests in `src/test/kof`, and
[kof.toml](../kof.toml) at the root with `name = "sifuture"`.

[Learn Kof: Packages and Modules](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/19-packages-and-modules.md#L25)
shows file and directory imports. The [module reference](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/docs/language-reference/modules.md#L18)
defines:

> Kof's "module" is the **root directory** passed to the compiler (module root),
> used to expand directory imports.

So `import sifuture.*` finds the app relative to the prepared root of the
build and type check. Because expansion is per directory, `import sifuture.*`
does not pull the files of `sifuture/game/`; the build gets them because files
in `sifuture/` import them. Tests do not use that tree: with `[sources]`, each suite
declares `package sifuture.game` and imports each rules module by name, such
as `import sifuture.game.Game`; `import sifuture.game.*` would import its own
package (`PKG007`).

**Build/source-root WORKAROUND:** the build and type check prepare a disposable tree outside the checkout and without
an ancestor `kof.toml`. They copy canonical source bytes, generate a small
import entry, and invoke the official CLI. The build includes only the app,
with entry `import sifuture.*`. The type check, without `--fixture`, writes one
`import <package>.*` line for each `src/main/kof` directory that has `.kf`
files, in alphabetical order (today `import sifuture.*` and
`import sifuture.game.*`), so a production module that nothing imports is also
checked. With `--fixture`, the fixture is the whole entry and
`sifuture/Main.kf` stays out of the tree: importing one file also brings the
other files of its package, and two `main()` do not compile (`SEM047`). The tree
is removed
after the command,
including on failure. There is no need to prepare sources or assets by hand.

The wrapper checks for `index.html` and `Default.mjs` before copying output
and assets to `--output`. In [build](../scripts/kof-project.ts#L294):

```ts
const missing = REQUIRED_ARTIFACTS.filter((name) => !statSync(path.join(web, name), { throwIfNoEntry: false })?.isFile());
if (missing.length > 0) throw new PreparationError(`Kof build returned success without required artifacts: ${missing.join(', ')}`);
publish(web, path.resolve(output));
```

This catches a zero exit status without compiled output. The [workaround
training](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/anti-patterns/runtime-workarounds.md#L9)
explains why this preparation is not a language rule:

> The detour is legitimate — but it is **not an idiom**.

The [source investigation](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/specifications/reorganizar-fontes-e-testes-kof.md)
preserves reproducers run on JVM/JS. In that snapshot's distribution, a direct
build could report `no .kf/.kof files found`, return zero, and produce no
module. Tests with an unsuitable root failed with `PKG004`; an unresolved
import showed `PKG006`. These are tool results from that revision, not syntax
restrictions on packages.

<a id="diagnosticar-tmpdir"></a>

### Diagnose TMPDIR

If an error mentions `TMPDIR` or an ancestor `kof.toml`, choose a temporary
directory outside any Kof project and retry. The [script](../scripts/kof-project.ts#L49)
refuses preparation inside the project or beneath an ancestor manifest:

```ts
if (ancestors(directory).includes(realpathSync(root))) {
  throw new PreparationError('temporary source is inside the project; set TMPDIR outside the project');
}
if (ancestors(directory).some((ancestor) => existsSync(path.join(ancestor, 'kof.toml')))) {
  throw new PreparationError('temporary source has an ancestral kof.toml; set TMPDIR outside a Kof project');
}
```

A manifest above the prepared tree can change which root resolves imports.
Preparing in a checkout subdirectory does not provide the same conditions as
an external tree.

<a id="evolução-da-issue-kof-708"></a>

### Kof issue #708 status

[Kof issue #708](https://github.com/KofLang/Kof4j/issues/708) is closed. Its
history records `moduleRoot`, test-root, and explicit no-source-failure fixes
in `lab`, followed by a two-root interface. Decision
[D-CLI-SOURCE-ROOTS](https://github.com/KofLang/Kof4j/blob/0e6a02f23d295d89e2ce4975b6d8b177240f5222/docs/development/DECISIONS.md#L4528)
in commit `0e6a02f23d295d89e2ce4975b6d8b177240f5222` says:

> **State:** DECIDED (maintainer) + IMPLEMENTED (30/09) — tracker `#708` (case `renanfranca`/SiFuture #2).

[kof.toml](../kof.toml) now declares `[sources]` with the `app` and `test`
roots, and the Kof tests use it. The build and type check still go through
the prepared tree described above. Removing the wrapper requires checking a
distribution with two-root support and validating builds, tests, and browser
entry points; checking produced artifacts remains necessary after any compiler
update.

<a id="modelo-desenho-e-controles"></a>

## Model, drawing, and controls

The **model** is the state and rules that change on each logical step.
**Drawing** reads that state to present the scene. **Controls** translate
player input into model commands. In [Playback.kf](../src/main/kof/sifuture/Playback.kf#L30):

```kof
private drawHalfway() {
    game.step()
    var scene = sceneOf(game)
    drawing.show(halfwayScene(lastStep, scene))
    lastStep = scene
    controls.update()
}
```

A logical step lasts 30 ms and the page shows a picture every 15 ms:
`halfwayScene` places each drawing between its last two positions, and the next
picture shows the exact step. Only the drawing has the intermediate position; the
rules never see it. Redrawing without `step()` does not advance the game. `Event.key()` and `Event.target()` distinguish the key and
its source in the control tree; styles and widgets are created once and
reused. Current geometry and focus rules are in the [gameplay guide](jogar.md);
[typography](../fonts/README.md) has its own owner.

The [UI training](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/language/ui.md#L73)
and [Learn Kof: UI](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/35-kof-ui.md#L5)
define the drawing target:

> On the other targets the
> handles are no-ops — the program runs without rendering.

In JS, [kofUiCanvasNew](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/kof-compiler/src/main/java/dev/kof/compiler/js/JsRuntimeUiWidgets.java#L384)
creates the surface:

```javascript
export function kofUiCanvasNew(w, h) {
    if (typeof document === "undefined") return -1;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
```

This JavaScript excerpt is Kof runtime code, not hand-written application
code. It requires a browser document. The [JVM implementation](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/kof-compiler/src/main/java/dev/kof/compiler/jvm/JvmRuntimeUi.java#L472)
returns only an identifier from the same constructor:

```java
public static int kof_ui_canvas_new(int width, int height) {
    return 1;
}
```

The [Native implementation](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/kof-compiler/src/main/java/dev/kof/compiler/runtime/RuntimeUi.java#L536)
also returns a handle without creating a surface. Decision
[D-UI-SCOPE](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/docs/development/DECISIONS.md#L1675)
defines this scope. Compiling or testing rules on JVM/JS does not demonstrate
a graphical window on the other targets.

<a id="organização-do-código"></a>

## Code organization

| Path | Responsibility |
| --- | --- |
| [Main.kf](../src/main/kof/sifuture/Main.kf) | Creates the window and schedules the clock. |
| [Game.kf](../src/main/kof/sifuture/game/Game.kf) | Coordinates each logical step of a match: its phase, collisions, stage, and score. |
| [Ship.kf](../src/main/kof/sifuture/game/Ship.kf) | Movement, explosion, restart, and ship frame. |
| [Weapons.kf](../src/main/kof/sifuture/game/Weapons.kf) | Level, charges, rate, and projectiles; Lasers, Shot, and other classes own their states. |
| [Meteor.kf](../src/main/kof/sifuture/game/Meteor.kf) | Meteor positions, counters, movement, and frames. |
| [Rules.kf](../src/main/kof/sifuture/game/Rules.kf) | Limits, durations, intervals, and initial random range. |
| [State.kf](../src/main/kof/sifuture/game/State.kf) | Match phases, ship states, and directions. |
| [ScreenFlow.kf](../src/main/kof/sifuture/screens/ScreenFlow.kf) and the rest of `screens/` | The open screen, the selections, and the passages between the Kof opening, the story, the menu, the hangar, and a match. |
| [Match.kf](../src/main/kof/sifuture/game/Match.kf) and [Encounters.kf](../src/main/kof/sifuture/game/Encounters.kf) | A step of a match and of its result, and the order of the contacts. |
| [Effects.kf](../src/main/kof/sifuture/game/Effects.kf) | Explosions, sparks, shake and flash of a match. They never touch a rule nor the random sequence of the match. |
| [Scenes.kf](../src/main/kof/sifuture/Scenes.kf) and the `*Scene.kf` files | Decide which pictures each screen shows and where, as plain lists of [sprites](../src/main/kof/sifuture/Scene.kf) that tests can read. |
| [StoryScene.kf](../src/main/kof/sifuture/StoryScene.kf) and the `Story*.kf` files | The scenes of the story, drawn from their own clock and never from a match. [Story.kf](../src/main/kof/sifuture/screens/Story.kf) counts their steps. |
| [GameView.kf](../src/main/kof/sifuture/GameView.kf) | Draws a scene on the canvas. The fractional part of a position goes through `transform` because `drawImage` with `Double` coordinates crashes the Kof compiler on the JVM target. |
| [GameControls.kf](../src/main/kof/sifuture/GameControls.kf) and [ControlsGuide.kf](../src/main/kof/sifuture/ControlsGuide.kf) | Build controls, focus, and the in-game guide. |
| [DragArea.kf](../src/main/kof/sifuture/DragArea.kf) | Listens to drags and shows the hint. Its fixed backdrop extends the drag area to the footer without adding page height; a minimum height in `vh` caused scrolling because Android ignores the visible address bar in that unit. |
| [UprightNotice.kf](../src/main/kof/sifuture/UprightNotice.kf) | Covers the page when the phone is sideways. Kof has no rotation event, so the notice changes size by CSS and `transitionrun`, fired by that change, pauses the match. The size goes in `flex` because the Kof compiler rejects calculated values with spaces in `height`. |

`game/` holds only what decides a match. `rulesVersion` is a hash of every file there,
and the ranking refuses the score of a match started on another version, so a screen
or a text kept in `game/` would cost players their scores without changing any rule.

<a id="entrada-no-menu-e-apresentação-do-guia"></a>

### Menu entry and guide presentation

Each real arrival at the menu creates a new animated ship entrance. It starts
at `x = -30`, moves forward ten units per logical step with thrust, then brakes
backward by three to `x = 18`. The normal sprite begins during braking.
Remaining in the menu or redrawing does not restart the sequence; selecting
and confirming remain possible during entry. Returning from Controls keeps the
selection; pause and results return with New Game selected. In
[MenuEntrance.advance](../src/main/kof/sifuture/screens/MenuEntrance.kf#L15):

```kof
if (phase == MenuEntrancePhase.Entry) {
    if (x < 80) { x = x + 10; return }
    x = x + 10
    phase = MenuEntrancePhase.Braking
}
x = x - 3
if (x <= 18) { finish() }
```

Only updates advance these values. The [typography guide](../fonts/README.md)
covers the fonts.

The [Controls panel](../src/main/kof/sifuture/ControlsGuide.kf#L19) replaces the
drawing area with a framed guide. [LessonScene.kf](../src/main/kof/sifuture/LessonScene.kf)
decides its animations with the same pictures as the match. The Special section precedes More details. The window follows
its content and has no fixed footer instruction. The [panel commands](jogar.md)
and [presentation evidence](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/controls-guide.md) follow the
same rules; this guide does not duplicate their recipes.

<a id="arte-e-efeitos"></a>

### Art and effects

Every picture in `assets/` comes from the generators in
[scripts/art](../scripts/art/sheet.ts). Each one draws by code in small units, and
a unit becomes 4 × 4 pixels in the PNG, so the picture stays sharp at any size. To
change the art, edit the generator and run:

```bash
node scripts/art/generate.ts
```

The generator writes the pictures but does not delete the ones that left the
sheet. A tooling test fails when `assets/` and the sheet differ, and another
one when a picture the game names does not exist.

The same command writes [StoryLetters.kf](../src/main/kof/sifuture/StoryLetters.kf),
the places of the pieces that form the credits, from
[credits.txt](../scripts/art/shapes/credits.txt). To change the text, font, or size
of the credits, change that file too: `browser-story.ts` fails when the pieces and
the real letters differ.

The build also writes every picture in one file, `pictures.pack`, with the opening
and the logo first ([picture-pack.ts](../scripts/picture-pack.ts)). A single request
replaces hundreds, and whoever skips the opening at once still finds the logo.

[web/page.mjs](../web/page.mjs) makes the page 352 pixels wide on a phone, unpacks
the pictures as they arrive, waits for the ones of the opening and starts the game.
Without the pack, it asks for each picture. It also renames the root that
Kof creates: while that id exists, the Kof runtime serializes the whole page at
every `drawImage`, and the game does not reach 60 pictures per second. This is a
detour, not an idiom; check it when Kof is updated.
[web/page.css](../web/page.css) moves the stars around the game and turns the ids chosen by
[ShakeScene.kf](../src/main/kof/sifuture/ShakeScene.kf) into the flash and the shake
of the whole page. The canvas is taller than the field: meteors, shots and blasts
continue below it, while the space ends at its edge.

<a id="classes-e-estados-em-kof"></a>

### Classes and states in Kof

A **mutable class** has fields that change during play. An **enum** represents
a closed set of states or directions, allowing values of the same type to be
compared. [State.kf](../src/main/kof/sifuture/game/State.kf#L3) uses, for example:

```kof
enum MatchPhase { Idle, Play, Pause, Result }
enum ShipPhase { Normal, Explosion, Restart, Hidden }
enum Direction { Left, Right, Up, Down }
```

`Ship.lastX` and `Ship.lastY` store the most recently pressed direction as a
`Direction`, choosing between opposing arrows. `ship.phase` is an explicit
class field. The [class idiom](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/idioms/classes.md#L45)
teaches fields and constructors for this state; [Learn Kof 07](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/07-classes-and-objects.md#L65)
explains the difference from immutable data.

There is a documentation discrepancy in the consulted snapshot. The [type
training](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/language/types.md#L106)
still says:

> Runtime representation: the constant name itself (String-backed).

The [class reference](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/docs/language-reference/classes.md#L149)
says:

> **An enum value is a real instance (D-ENUM207, issue #207)**

[EnumIdentityE2ETest](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/kof-compiler/src/test/java/dev/kof/compiler/EnumIdentityE2ETest.java#L69)
confirms comparisons between values of the same enum. The game's journeys
also exercise these comparisons on JVM and JS; this guide does not teach the
older string description as current behavior.

<a id="semente"></a>

### Seed

A **seed** initializes a pseudo-random number sequence. `Game.start(seed)`
calls `rng.seed(seed)` to repeat games in tests; normal play chooses a
variable seed with `random.int(...)`. **Preserved teaching experiment:**
change the seed passed to `Game.start()` in a test and compare starting
positions; repeating the same seed repeats the sequence. This is guidance,
not a new run claimed here.

<a id="verificar-o-navegador"></a>

## Check the browser

A **fixture** is a test entry that prepares a deterministic situation using
the real model, drawing, and controls.
Buttons that a fixture adds beside the game go in a
`position: relative` column. Without it, the match drag backdrop, which covers
the page down to the footer, receives their clicks.

Install the pinned npm dependencies, Playwright among them, and the Chromium that ships
with that Playwright version:

```bash
npm ci
npx playwright install chromium
```

Every journey opens the browser through the `launch` function in
`test/journeys/journey-browser.ts`: Playwright's Chromium, in headless mode, with no
graphical session and without the system Chrome. It also pins the seed: every
page gets the same `crypto.getRandomValues` sequence, which Kof's `random.int`
uses to seed the game, so the same game repeats in every run. Each Playwright
version ships
its own Chromium version, so pinning Playwright in `package.json` pins the
browser. Updating it can change how captures render.

```bash
node test/journeys/browser.ts
node test/journeys/browser-controls.ts
node test/journeys/browser-meteor.ts
node test/journeys/browser-weapons.ts
node test/journeys/browser-stage.ts
node test/journeys/browser-subchief.ts
node test/journeys/browser-boss.ts
node test/journeys/browser-opening.ts
node test/journeys/browser-story.ts
node test/journeys/browser-ranking.ts
node test/journeys/browser-rival.ts
```

Each script compiles, serves on an available port at `127.0.0.1`, then cleans
up the browser, server, and temporary files. The app and fixtures are Kof. Kof
generates the JavaScript and CSS output. Playwright sends interactions and
pngjs decodes the captures and assets that sprite checks compare.

`node test/journeys/browser.ts URL` accepts an already served app. The journeys
that accept `--kof CAMINHO` are `browser.ts`, `browser-controls.ts`,
`browser-meteor.ts`, `browser-weapons.ts`, and `browser-rival.ts`.

| Journey | Coverage |
| --- | --- |
| `browser.ts` | Normal app at 360/1200 px: credits inside the picture, story length, menu entry, text, closed/open guide, focus, keyboard, click/touch, and pause; captures at densities 1/2. Defeat, result, and new game use a fixture with three deterministic collisions. |
| `browser-controls.ts` | Fresh contexts with 30 ms cycles: position, sprites, touch and mouse drag, finger over keyboard, pause, second finger on Special, no text selection, layout at 360 × 640 and 1200, no scroll with the browser bar, sideways notice and automatic pause, focus, click/Tab, and release. |
| `browser-meteor.ts` | Real-model fixture with one step per click: position and frames of a hit meteor. |
| `browser-weapons.ts` | Pixels for items, effects, lasers, blaster, and all nine special frames; life 4, indicator, pause, held keys, rejected attempts, cancellation, and release order. Also opens the normal app. |
| `browser-stage.ts` | Route, indicators, sprites, full journey, result, and redraws without advancing. |
| `browser-subchief.ts` | Encounter, attacks, special, explosion, pause/resume, and repeat play. |
| `browser-boss.ts` | Entry, levels, attacks, contacts, explosion, results, and repeat play. |
| `browser-opening.ts` | Kof opening, links of the opening and the credits, a touch anywhere that skips, the pictures ready before the first one. |
| `browser-story.ts` | The eleven story scenes: steps, typed sentences, credits pieces that match the real letters, layout at 352 × 440, 360 × 640 and 1200, touches, held keys, skipping from every scene. |
| `browser-ranking.ts` | Ranking screen, form and list on the result, links, and answers of a real local Worker. |
| `browser-rival.ts` | Points rival: chase, colour, pass, loss, boss, first place, long names, and no ranking. |

Waiting for a spontaneous defeat is not deterministic: life pickups and
upgrades can extend a run. Three prepared collisions let the scripts check
ending and both result confirmations. Redraws without advancement check the
separation between model and presentation.

### Compare captures between runs

The journeys write PNG captures to `.agent/tmp/` as evidence for people to look
at. They are not a test: what matters on screen is checked by explicit
assertions in the journeys (sprites, positions, sizes, opacity, text). Two runs
are not promised to produce identical pixels. For example, a capture taken right
after a keyboard event can still show the previous frame, and a button tapped
earlier can keep its `:hover` look or lose it depending on timing (issue #42).

`scripts/journey-pixels.ts` is a manual diagnostic tool for when you want to look
for visual differences, for example around a Kof or Playwright update. Record one
**run** (the ten journeys, one after another) per new destination folder and
compare the runs:

```bash
node scripts/journey-pixels.ts capture .agent/tmp/rodadas/a
node scripts/journey-pixels.ts capture .agent/tmp/rodadas/b
node scripts/journey-pixels.ts compare .agent/tmp/rodadas/a .agent/tmp/rodadas/b
```

`capture` writes the browser version, each journey's exit code, and the capture
count to `summary.txt`, keeps each journey's log, and copies to `png/` only the
captures written during that run; it deletes nothing. `compare` checks each
capture's decoded RGB pixels and size, by name, and prints, for example,
`runs=2 common=186 only_some=0 unstable=0`, followed by the name of each
unstable capture (`unstable`) or capture missing from some run (`only_some`).
It exits with a nonzero code if there is any. A difference is a lead to
inspect, not a failure: compare it against runs of the unchanged code, because
some captures vary from run to run.

The TypeScript tooling tests check the project command, the build server, the
sensor launchers, and the support code of the journeys:

```bash
npm run test:tooling
```

The local publishing-infrastructure contract is in the [CI guide](ci-e-publicacao.md#local-infrastructure-checks).

<a id="o-que-as-verificações-demonstram"></a>

## What the checks demonstrate

Each check demonstrates something different. Kof tests on JVM and JS exercise
the model; they do not demonstrate graphical UI on JVM/Native. The browser
journeys exercise JS in Playwright's Chromium; touch through CDP does not
complete [Android acceptance](jogar.md#android-acceptance-limits). Comparison
with the historical video and human visual approval remain separate from agent
inspection and automation.

Acceptance records of earlier revisions are preserved in the tag
`agent-records-2026-12`: [controls](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/sifuture-controls.md),
[stage](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/stage-hud-result.md), [weapons](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/background-items-weapons.md),
[special-key release](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/special-key-release.md),
[sprite restart](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/ship-meteor-reset.md), and
[credits and guide](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/controls-guide.md). Each one belongs to its revision.
Publication evidence is in the [CI guide](ci-e-publicacao.md#published-revision-evidence).
