# Quality sensors

The cheap sensors of this project report in one format,
`SENSOR <name>: PASS|FAIL|SKIP|UNAVAILABLE`, followed by each finding as
`file:line[:column] ERROR <rule>` and a guide for the rule. They are adapted
from Katacombs (see [NOTICE](NOTICE)). Kof is read with the official lexer and
parser of the installed distribution through
[scripts/kof-sensors](scripts/kof-sensors/README.md); no second grammar exists.

Requirements: Linux, Node 24, Java 25, Maven 3.9, Gitleaks 8.30.1, and `kof` and `kof-mut` on `PATH`. Run
`npm install` once after cloning: it installs the development dependencies,
husky, which sets up the [pre-commit hook](#pre-commit), and TypeScript with
the Node types, which check the support code written in TypeScript. Run
`npm ci --prefix ranking-worker` once too, for the Worker steps of `check`. `npm run sensors:doctor` shows the versions and
paths it finds, and whether the hook is installed; it does not certify quality.

## Commands

```bash
npm run lint:sensor      # structural, test and comment rules on .kf files changed against main (or --since <ref>)
npm run dup:sensor       # PMD CPD 7.17.0 on the same files, except test code (50 tokens, 5 lines)
npm run secret:sensor    # Gitleaks on the files Git would publish
npm run docs:sensor      # npm scripts named in Markdown exist; links resolve inside the repository
npm run sensors:debt     # all rules on every .kf file, report only (exit 0)
npm run sensors:doctor   # tools, versions, command files and hooks
npm run check            # the full gate, in order, stopping at the first failure
npm run check -- --since HEAD  # the same gate on what is not committed yet, with size limits
npm run check:task       # check, then the eleven browser journeys at the same time
npm run design:scope     # the brief for a design review: changed source and prose
npm run design:review -- -   # record a design review given as JSON on stdin
npm run design:report    # the last recorded design review
npm run test:sensors     # behaviour tests of these commands
npm run types:tooling    # tsc --noEmit in strict mode over every .ts file
npm run test:tooling     # behaviour tests of the TypeScript tooling (project command, build server, sensor launchers)
```

The heavy commands start in a CPU group of their own, made by
[scripts/cpu-share.sh](scripts/cpu-share.sh) with the weight of every other
group. A free machine is used in full; a busy one is divided by group, not by
number of processes, so two heavy projects get about half each. The rule lives
in the heavy script, so callers such as npm, the pre-commit hook and the agent
hooks need nothing: `check`, `check:task`, the Stop hook and the browser
journeys call `enterOwnCpuGroup` from
[scripts/cpu-group.ts](scripts/cpu-group.ts) first. A command of another tool,
as in `test:sensors` and `test:tooling`, is given to `cpu-share.sh` in
`package.json`. A heavy script started by another one stays in its group.
Without a systemd user session everything runs normally and prints
`running without its own CPU group`. The group shares CPU only, not memory or
disk.

`lint:sensor` and `dup:sensor` accept explicit paths, for example
`npm run lint:sensor -- src/main/kof/sifuture/game/Meteor.kf`. Without paths
they analyse whole files changed against `main`, new ones included, or against
the commit given with `--since <ref>`; with none they print SKIP. A file that cannot be read or tokenized makes the sensor
UNAVAILABLE, never PASS. No suppression comments or baselines exist.

When `check` passes, `check:task` runs the browser journeys at the same time.
The output of each one is shown whole when it ends, and all of them finish, so
one run names every journey that failed. Before the summary, `check` and
`check:task` list the time of each step of a second or more, slowest first.

`check` runs `secret:sensor`, the TypeScript type check (`types:tooling`), the
JVM and JS type checks, the JS type check of each browser fixture `tests/*.kf`
as its own entry (`types:fixtures`), the TypeScript tooling
tests (`tooling tests`), the type check and tests of the Ranking Worker
(`worker:types`, `worker:tests`), the Kof tests on JVM and JS, `lint:sensor`, `dup:sensor`,
`docs:sensor`, the simulated CI run (`ci contract`), the tests of these commands (`sensor tests`), mutation and then the Worker's
mutation (`worker:mutation`). The tests of the commands take about 50 s, so they run only when
a file of the sensors changed against the base: `scripts/` except `scripts/art/`,
`test/sensors/`, the agent and Git hooks, `package.json` or `kof-mut.json`. A new
version of a tool can break them without such a change; `npm run test:sensors`
runs them at any time. `ci contract` runs `tests/ci-contract.sh`, about 8 s without network, only when
something that CI runs may have changed: `.github/workflows/`, `scripts/` except `scripts/art/`, the
script itself, `tests/support/`, `tests/fixtures/` or `package.json`. CI does not run it. The fixture check exists because the other type
checks use an entry that imports every production directory, which puts the
files of one directory in the same unit and hides a missing `import` between
them, while the browser journeys build from each fixture; it stops at the first failing fixture
and names it, and prints SKIP when `tests` has no fixture. Mutation runs KofMut with `kof-mut.json` on the production `.kf` files
changed against `main`; without such a file it prints SKIP and claims nothing.
KofMut exit 1 (a survivor) or 2 fails the check. On exit 3 the check reads the
report announced on the `reportPath=` line, which counts only when it is from
this run: the path is absolute, `runId` is the one the check passed and `scope`
is the requested scope, deduplicated and sorted. `no_mutants` without
limitations prints SKIP, which, like the case without changed files, approves
nothing; when KofMut discarded candidates that the compiler rejected, the SKIP
shows how many (`, N discarded`). `no_scope`, a report that contradicts exit 3,
one from another run, or one that cannot be read fails the check.

`incomplete` fails the check too, with one exception: syntax that KofMut does
not traverse yet, such as `spawn` or a `record` declaration. The exception
applies only when every entry of `limitations` is
`<path>: Unsupported AST node: <kind>`, `baseline.status` is `passed` and no
mutant is `Timeout`, `TestError` or `Pending`. A survivor then fails the check
as a survivor. Otherwise mutation prints PASS, or SKIP when no mutant was
evaluated, and names each limitation, in the check and in the Stop:

```text
mutation  PASS (limited: src/main/kof/sifuture/RankingView.kf: Unsupported AST node: dev.kof.compiler.SpawnStmt)
```

The cost is that the code inside that syntax is not mutated and only its tests
guard it. For `spawn`, measured with a comparison before it, another inside its
block and an addition after it, KofMut skipped the whole block and mutated the
rest of the file. A file made only of untraversed syntax does not fail the check,
even though nothing in it was mutated.
The notice goes away by itself when KofMut learns the syntax.

Mutation also says when KofMut turned its faster path, [mutant
schemata](docs/desenvolvimento.md#check-and-mutate-a-source-file-manually), off
for the run, or left some files out of it. The check adds the line KofMut
printed, with the reason or the files, to the state, after a `limited` detail
when there is one; the Stop prints it on its own line:

```text
mutation  PASS (mutantSchemata=disabled: <reason>)
mutation  PASS (mutantSchemata=partial (excluded 1 file: <file>))
```

The run, or only the mutants of the files left out, was slower, and the results
are as valid as with schemata on. The notice appears on PASS and FAIL, adds no
finding and never changes the verdict. SKIP does not show it, because nothing
was evaluated there. Its absence does not prove that the whole run was fast:
KofMut does not announce worker processes that stop working during the run.

The [Ranking Worker](docs/desenvolvimento.md#ranking-worker) has its own
dependencies in `ranking-worker/node_modules`. The gate never installs them;
without them `worker:types` fails and says what to run:
`ranking-worker dependencies missing: run npm ci --prefix ranking-worker`.
`worker:types` and `worker:tests` always run. `worker:mutation` runs StrykerJS on
all of `ranking-worker/src/` when any file under `ranking-worker/` changed
against the base, because a weaker or deleted test, a shared validation case or a
migration can let a mutant survive too. Files ignored by Git do not count.
Without a change there it prints `SKIP (no Worker file changed against main)`. A
surviving mutant, or one that no test reaches, fails the check.

`--since <ref>` changes the base of `lint:sensor`, `dup:sensor` and both mutations
from `main` to that commit; the type checks and the tests still cover the whole
project. `npm run check -- --since HEAD` looks only at what is not committed
yet, and its SKIP lines name that base (`against HEAD`). With a base other
than `main` the check also limits the size of the change, as the
[pre-commit hook](#pre-commit) needs:

- more than 25 production `.kf` files fail mutation without running KofMut:
  `scope-too-large: 26 production Kof files changed since HEAD, more than 25; split this commit`;
- KofMut gets a copy of `kof-mut.json` with `budgetMs` 595000 (preserving
  `commandTimeoutMs` 120000) and is stopped after 600 s. A report `incomplete`
  whose `durationMs` reached the budget, or a stopped KofMut, fails with
  `scope-too-large: mutation did not finish within 600 s; split this commit`.
  An `incomplete` for another reason, such as a single command timing out,
  follows the rule above.

The pre-commit hook gets 600 s while the Stop keeps 90 s (`budgetMs` 85000) and
lowers `commandTimeoutMs` to 30000 in its temporary copy so a single hanging
mutant does not consume the whole Stop budget (accepting higher sensitivity to
timeouts on a busy machine). It had 180 s until
2026-12-29: the screens of the redesign had to be split into commits that only
served the limit, and 413 candidates took about 150 s of KofMut on an idle
machine. The numbers below were measured before `kof-mut.json` had `warmTestCompiler` and
`mutantSchemata`, which make killed mutants cheaper, and the limits did not
change with them. A mutant that the faster path does not kill still compiles and
runs the whole Kof suite. At the time of the measurement every mutant did, and
took about 3 to 5 s here. Under 90 s, `ControlKeys.kf` without five of its
methods stopped `incomplete` at 67 candidates, so no commit touching it could
pass; under the earlier 180 s the whole file's 74 candidates were all killed in 163 s while
the load average was falling from 6.4 to 2.3, a thin margin. The Notion task
"KofMut: propor ao Kof recursos que reduzem o custo dos testes por mutante"
would reduce the cost further.

`npm run check` without the option has neither limit: it is the closing check
of a branch before its pull request.

`--merge-head <ref>`, used with `--since`, narrows lint, duplication and
mutation to the files that differ from both the base and that commit, plus new
files not yet added. The pre-commit hook passes `--merge-head MERGE_HEAD` when a
commit closes a merge (see [Pre-commit](#pre-commit)); its SKIP lines then say
`against HEAD and MERGE_HEAD`. `--root`, `--since` and `--merge-head` need a
value: `npm run check -- --since` prints `--since needs a value` and exits 2
before running any step, so a usage error is not mistaken for a failed check
(exit 1).

## Pre-commit

After `npm install`, every `git commit` runs
[scripts/pre-commit.mjs](scripts/pre-commit.mjs) through husky. The type checks,
the tests and KofMut read the files on disk, so the working tree must be what
the commit will contain. When a file is changed without `git add`, part of a
file was left out with `git add -p`, or a new file is not added, the hook
refuses the commit before running anything and lists them:

```text
pre-commit: the working tree has changes outside this commit, and check would test them too:
  src/main/kof/Other.kf (changes not staged)
  notes.txt (new file not added)
Add them to the commit, or set them aside with `git stash --include-untracked` and commit again.
```

Files ignored by Git do not count. When the tree matches the commit, the hook
runs `npm run check -- --since HEAD`, and a failure refuses the commit. To
commit only part of the work, set the rest aside with
`git stash --include-untracked`, commit, and bring it back with
`git stash pop`. A `scope-too-large` refusal asks for smaller commits.

A commit that closes a merge with conflicts runs the hook while `HEAD` is still
the branch tip, so everything that came from the other branch looks
uncommitted. The hook then runs
`npm run check -- --since HEAD --merge-head MERGE_HEAD`: lint, duplication and
mutation look only at files that differ from both parents, which are the
conflict resolutions and the files changed on both sides. A file identical to
one parent was already checked where it came from. For example, when `main`
brings 30 changed production `.kf` files and one of them conflicts with the
branch, mutation receives only that resolved file, instead of refusing the
commit with `scope-too-large`.

If Git cannot answer what is staged, what is not, or whether a merge is in
progress, the hook refuses the commit without running the check, with the
first line of Git's error:

```text
pre-commit: cannot inspect the working tree: warning: Not a git repository. Use --no-index to compare two paths outside a working tree
```

The hook does not run on `git commit --no-verify`, on rebases, or on merges
without conflicts. `npm run check` against `main` before the pull request
covers what passed that way.

The agent hooks run the same sensors during a session of the Codex CLI
([.codex/hooks.json](.codex/hooks.json)), Claude Code
([.claude/settings.json](.claude/settings.json)) or Antigravity
([.agents/hooks.json](.agents/hooks.json)). After each shell command or
file edit, they run `lint`, `dup` and Gitleaks on the files that changed. At the
end of a turn, they run the cheap sensors, then the JVM and JS type checks, then
the Kof tests, then mutation of the production Kof files that the session
changed and that are still uncommitted, at most 25 files, 90 s overall and
30 s per command. A passing
verdict is reused while HEAD and every changed file stay the same. When all of
that passes and the session changed source that no recorded design review
covers, the Stop hands the turn back with `SENSOR design: DUE`, also right after
a push back, at most twice until a review is recorded. The agent answers the
twelve questions of
[.agents/skills/design-sensor/SKILL.md](.agents/skills/design-sensor/SKILL.md)
and records them with `npm run design:review -- -`. This is a nudge, not a
guarantee: the recorder checks the shape of the review, not the quality of the
judgment, and the Stop does not check that the findings were fixed, although
`AGENTS.md` tells the agent to fix them. `npm run check`, the pre-commit hook
and CI run no design review. The Stop does not see files committed before the
turn ends, so `AGENTS.md` asks for the review before each commit. `SENSORS=git`
turns the hooks off.
[docs/desenvolvimento.md](docs/desenvolvimento.md#agent-hooks) explains the
events, how to trust and approve them, and their limits.

## Rules and limits

| Rule | Finding |
| --- | --- |
| `long-file` | more than 300 non-blank lines; more than 1000 in test code (`src/test/kof/` and `tests/`) |
| `long-function` | more than 25 lines (not in `src/test/kof/`) |
| `high-complexity` | complexity above 10 |
| `too-many-parameters` | more than 4 parameters |
| `deep-nesting` | nesting deeper than 2 |
| `too-many-statements` | more than 17 statements (not in `src/test/kof/`) |
| `duplicated-code` | a CPD clone of at least 50 tokens and 5 lines (test code and lists of imports are not analysed) |
| `assertion-free-test` | a `test` block with no `assert` or assertion call |
| `branching-test` | `if`, if-expression or `switch` inside a test |
| `looping-test` | a loop inside a test; use `testRows` for case tables |
| `unnamed-arrange` | more than 8 statements before the first assertion |
| `mystery-guest` | `setup`, `beforeEach` or `beforeAll` assigning shared state |
| `long-comment` | a comment longer than one line |
| `stale-comment` | a backticked name or path that is not there |
| `commented-out-code` | a comment the Kof parser accepts as code |
| `deferred-work` | `todo`, `fixme`, `xxx` or `hack` in a comment |
| `wildcard-import` | `import <package>.*` of a package of the project; `import kof.ui.*` is allowed |
| `leaked-secret` | any Gitleaks rule |
| `stale-doc` | `missing-script` or `broken-link` in tracked Markdown |
| `machine-bound-link` | `outside-repo`: an absolute link, or a relative link that leaves the repository |

The limits and their calibration are recorded in
[sensor-calibration.md](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/sensor-calibration.md). The test code
limits were decided on 07/11/2026: tests favour readable repetition, so CPD
skips them and their file limit only warns about giant files. The game file
limit went from 150 to 300 on 01/01/2027: 150 came from a TypeScript project,
and here it kept `ControlKeys.kf` and `KeyRouting.kf`, one responsibility,
in two files. Kof also spends one line per imported file. The comment
rules do not relax [AGENTS.md](AGENTS.md), which allows no explanatory comments
in source code at all.
