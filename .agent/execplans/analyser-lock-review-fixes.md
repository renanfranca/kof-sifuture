# Replace the analyser build lock and the handwritten jar writer

Follow-up commits on the branch `refactor/project-command-typescript` (pull request 62), from the review of its delivery. They keep every contract of `.agent/specifications/remove-python-tooling.md` and change only the analyser build in `scripts/kof-sensors/run.ts`.

Safety boundary: this task is limited to authorized, defensive maintenance of this repository's support tooling.

## Purpose and success

`scripts/kof-sensors/run` compiles the Java analyser under a lock, so that simultaneous analyses that find a changed analyser compile it once. Python used `fcntl.flock`, which the kernel releases when the holder dies. Node has no `flock`, and the lock directory that replaced it has measured races. After this work:

- the lock is a Linux abstract Unix socket: the kernel releases it when the holder exits or is killed, as `flock` did, so there is no PID file, no abandoned lock and no cleanup code;
- the analyser jar is written by the JDK's `jar` tool, and the handwritten ZIP writer is deleted;
- the pull request description states that `verify-kofmut` deliberately requires `[]` where Python accepted any empty value.

The maintainer chose to keep the lock: without it, `npm run test:sensors` was about 7 s slower (measurements below).

## Context and limits

### The current lock

`scripts/kof-sensors/run.ts` at commit `b6c1507`, lines 59 to 132: `acquired()` renames a directory holding a `pid` file to `target/analyser.lock.d`; `release()` removes it with `rmSync`; `removeIfAbandoned()` renames aside and deletes a lock whose owner PID is dead; `ensureAnalyser()` loops with a 100 ms pause.

### Facts measured while planning

All with scratch copies; the repository was not changed.

- **Races of the current lock.** On Linux, `renameSync` onto an existing empty directory replaces it, and `rmSync` of the lock leaves it empty for a moment. A standalone copy of the lock functions, with 8 processes × 1500 cycles, threw from `release()` in 9722 of 12000 cycles (in `run.ts` that exception escapes from `finally` and the analysis exits 1 after a successful build). With 12 processes, some killed while holding the lock, three runs gave 1, 0 and 2 cycles where two processes held the lock at once.
- **Removing the lock costs time.** A lock-free prototype (each process compiles in `target/runner.<pid>` and publishes by rename) never failed, but with real Maven and Java, after a change to the analyser:

  | Simultaneous analyses | With lock | Without lock |
  | --- | --- | --- |
  | 1 | 2.8 s | 2.8 s |
  | 4 | 2.9 s | 3.8 s |
  | 8 | 3.0 s | 5.9 s |
  | 27 | 4.9 s | 18.6 s |

  `npm run test:sensors` took 51.2, 56.1 and 54.5 s with the lock, 62.6, 63.2 and 58.2 s without it.
- **The socket lock.** A prototype of `run.ts` with `holdingBuildLock` (below), real Maven and Java, after a change to the analyser: 1, 8 and 27 simultaneous analyses took 2.7, 2.9 and 4.6 s with one Maven compilation each time, the same as the current lock (2.8, 3.0 and 4.6 to 5.3 s). Killing the compiling analysis's whole session with `SIGKILL` in the middle of Maven, three times: the next analysis exited 0 in about 2.8 s and compiled once; nothing was left in `target/` but the jar, classpath, stamp and `runner/`. A standalone stress with the same socket lock: 8 processes × 1500 cycles, 16 × 3000, and three runs of 12 processes killed with `SIGKILL` while holding it: 0 overlaps, 0 errors, every process finished.
- **The JDK jar.** `jar --create --file <tmp> -C target/runner/classes .` takes about 0.09 s, and the analyser loaded from that jar gives the same `--findings` JSON value for `src/main/kof/sifuture/game/Meteor.kf` as the jar written by `analyser-archive.ts`.

### The socket lock

```ts
async function holdingBuildLock(action: () => void): Promise<void> {
  const name = `\0sifuture-analyser-${createHash('sha256').update(target).digest('hex')}`;
  const server = createServer();
  for (;;) {
    const taken = await new Promise<boolean>((resolve, reject) => {
      server.once('error', (error: NodeJS.ErrnoException) => (error.code === 'EADDRINUSE' ? resolve(false) : reject(error)));
      server.listen(name, () => resolve(true));
    });
    if (taken) break;
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  }
  try {
    action();
  } finally {
    server.close();
  }
}
```

This is the prototype that was measured. A name starting with `\0` is in Linux's abstract socket namespace: it has no file, and the kernel frees it when the last process holding it exits, however it exits. The name is derived from the module's `target` path, so two checkouts do not share a lock. `createServer` comes from `node:net`. `ensureAnalyser` becomes:

```ts
async function ensureAnalyser({ jar }: KofInstallation): Promise<void> {
  const fingerprint = analyserFingerprint(jar);
  mkdirSync(target, { recursive: true });
  if (isCurrent(fingerprint)) return;
  await holdingBuildLock(() => {
    if (!isCurrent(fingerprint)) buildAnalyser(jar, fingerprint);
  });
}
```

### Limits

- The abstract namespace exists only on Linux. On another system `listen` fails with an error other than `EADDRINUSE`; `run` MUST then exit 1 with a message saying the analyser build lock needs Linux, never fall back to no lock. Python's `fcntl` also worked on macOS; this project's sensors run on Linux (check with `uname -s`).
- Do not change the contract of `run`, `test` or `verify-kofmut` (arguments, outputs, exit codes), `scripts/kof-project.ts`, `scripts/check.mjs`, the specification, or any Kof source.
- Follow `AGENTS.md`: behavior tests first with the `tdd-behavior-autonomous-quiet` skill, the red of each cycle recorded, no explanatory comments.

## Decisions

1. **The build lock is an abstract Unix socket held while compiling** (code above). Alternatives measured: the current lock directory (races), the same directory with an atomic release and a second lock for abandoned locks (correct in the stress test, but two locks, a PID file, and two cases it still could not handle: a process killed while breaking an abandoned lock, and a reused PID), and no lock (about 7 s more per `test:sensors`). The socket has `flock`'s semantics with the least code. Consequence: Linux only, stated in `scripts/kof-sensors/README.md` and `SENSORS.md`.
2. **`run.ts` awaits the lock before `launch`.** The `listen` call is asynchronous, so `ensureAnalyser` returns a promise and the launcher awaits it at the top level of the module; `launch` keeps turning a `Refusal` into a message and exit 1. Keep `kofInstallation()` and the analyser preparation inside the code `launch` guards, so a missing Kof is still the refusal message, not a stack trace.
3. **The analyser jar is written by `jar`:** `spawnSync('jar', ['--create', '--file', temporary, '-C', classes, '.'])`, keeping the publication by rename. A spawn error (`ENOENT`) or a non-zero exit is a `Refusal` naming `jar`. `scripts/kof-sensors/analyser-archive.ts` is deleted. The JDK is already required, since Maven compiles with it.
4. **`verify-kofmut` keeps `assert.deepEqual(report.discardedCandidates, [])` and the same for `limitations`.** Python accepted any falsy value. No code change; the pull request description states it as a deliberate difference.

## Milestones

### Milestone 1: the socket lock

Edits:

- `scripts/kof-sensors/run.ts`: remove `lock`, `acquired`, `ownerOf`, `isAlive`, `removeIfAbandoned`, `restore`, `release`, `pause` and the loop; add `holdingBuildLock` and the new `ensureAnalyser`; await it per decision 2. A `listen` error other than `EADDRINUSE` becomes a `Refusal` whose message says the analyser build lock needs Linux abstract sockets and includes the error code.
- `test/sensors/kof-analyser-runner.test.mjs`: keep every test. The test named "recovers from an analysis killed while it held the build lock" still describes the behavior; its assertions stay. Remove only what referred to `analyser.lock.d`, if anything does.
- `scripts/kof-sensors/README.md`: in the paragraph on simultaneous runs, replace the sentence about `target/analyser.lock.d` with one saying the lock is released by the system when the analysis ends or is killed, and that it needs Linux. `SENSORS.md`: add "Linux" to the requirements line.

Tests: the existing analyser runner tests are the behavior contract ("compiles once when simultaneous analyses find a changed analyser", "recovers from an analysis killed while it held the build lock", and the three others). They pass on the current code too, so this milestone is a change under green tests; record that, as `AGENTS.md` asks. Add one red-first test for the new refusal, in `test/tooling/kof-sensors-launchers.test.ts`, only if the failure can be triggered without changing production code for the test; otherwise check it by hand once and record the command and output.

Acceptance:

- `node --test test/sensors/kof-analyser-runner.test.mjs` passes three times in a row.
- Real kill, by hand, recorded with its output. After appending a blank line to `scripts/kof-sensors/src/main/java/sifuture/sensors/Analyzer.java`, start `setsid scripts/kof-sensors/run --findings . src/main/kof/sifuture/game/Meteor.kf`. As soon as a Maven process appears in its session, kill the whole session with `pkill -9 -s <session id>`, then run the same analysis again. Expected: exit 0, one Maven compilation, and nothing but `analyser.classpath`, `analyser.jar`, `analyser.stamp` and the Maven directories in `scripts/kof-sensors/target/`. Restore `Analyzer.java` with `git checkout`.

### Milestone 2: the jar from the JDK

Edits: `run.ts` per decision 3; delete `scripts/kof-sensors/analyser-archive.ts`. `anAnalyserCopy` in the analyser runner test copies every `.ts` file of the module, so the deleted file needs no test change; confirm by reading it.

Acceptance:

- Before the change, save the analysis of `src/main/kof/sifuture/game/Meteor.kf` to `.agent/tmp/review-fixes/findings-before.json`. After it, delete `scripts/kof-sensors/target/analyser.stamp` to force a rebuild, run the analysis again, and compare the two JSON values with `assert.deepStrictEqual` (the key order of `frontend` changes between runs, so compare values, not text).
- With `jar` missing from `PATH` and a changed analyser, `run` exits 1 with a message naming `jar`. Test it in `test/tooling/kof-sensors-launchers.test.ts` if the fake `PATH` there can provide `mvn` and `java` without `jar`; otherwise check it by hand and record it.
- `npm run test:sensors` passes.

### Milestone 3: validation, description, plan removed

Run the validation below. Update `.agent/tmp/pr-description.md` with a section "Review fixes": the measurements of Context (copied, with the note that they were taken during planning), the real kill check, the findings comparison, the time of `npm run test:sensors` before and after this work on the same machine, decision 4, and the new tested commit SHA. Remove this ExecPlan in the last commit, as `AGENTS.md` requires.

## Progress

- [x] Milestone 1: socket lock, analyser runner tests green three times, real kill checked, README and SENSORS updated.
  - Baseline before any change, analyser current: `npm run test:sensors` 150 pass in 33.5, 35.3 and 47.6 s (noisy machine).
  - Change under green tests, no red: the five analyser runner tests already describe the lock's behavior and passed before and after. `launch` in `launcher.ts` now awaits an async `main`, so `run.ts` keeps `kofInstallation()` and the lock inside the code that turns a `Refusal` into exit 1.
  - `node --test test/sensors/kof-analyser-runner.test.mjs`: 5 pass, 0 fail, three runs in a row.
  - Real kill: after a blank line appended to `Analyzer.java`, `setsid scripts/kof-sensors/run --findings . src/main/kof/sifuture/game/Meteor.kf`, `pkill -9 -s <session>` as soon as Maven appeared: killed exit 137; the rerun exited 0 in 2.8 s, `success: true`, one Maven call (counted by a logging `mvn` wrapper on `PATH`). `target/` held no lock residue; its only other file, `analyser.lock` (empty, dated 2026-12-11), is left by the old Python runner. `Analyzer.java` restored with `git checkout`.
  - Refusal: no test, because the error cannot be raised on Linux without changing production code. Checked by hand with a `--import` preload that makes `listen` on an abstract name emit `EAFNOSUPPORT`, the analyser stamp moved aside: exit 1, empty stdout, stderr `The analyser build lock needs Linux abstract sockets (EAFNOSUPPORT)`.
  - `npm run types:tooling` exit 0, `npm run test:tooling` 33 pass, `npm run docs:sensor` PASS.
- [x] Milestone 2: `jar` from the JDK, archive writer deleted, findings compared.
  - Red, `npm run test:tooling`, new test "run refuses to package a changed analyser without the JDK jar tool on PATH" in `test/tooling/kof-sensors-launchers.test.ts`: expected stderr `jar unavailable on PATH; install the JDK to package the Kof analyser`; observed a stack trace `ENOENT: no such file or directory, scandir '.../kof-sensors/target/runner/classes'` from the handwritten writer, 33 pass, 1 fail. Green: 34 pass.
  - The test runs a copy of the module (`run`, `pom.xml`, `*.ts`, `src/main`) with `PATH` holding only a `mvn` that exits 0. A first version ran the real module with a new `KOF_JAR` to change the fingerprint; on the old code it rebuilt with the fake `mvn` and rewrote the real `target/analyser.stamp`, so it was replaced by the copy before the green.
  - `anAnalyserCopy` copies every `.ts` file, so deleting `analyser-archive.ts` needed no change there.
  - Findings: `target/analyser.stamp` deleted, `scripts/kof-sensors/run --findings . src/main/kof/sifuture/game/Meteor.kf` exit 0, and `assert.deepStrictEqual` of its JSON with `.agent/tmp/review-fixes/findings-before.json` passed (`success: true`, `findings` empty, `expected` with one entry). The new jar holds 30 entries.
  - `npm run test:sensors` after, analyser current: 150 pass in 32.3, 32.7 and 54.5 s; before: 33.5, 35.3 and 47.6 s. Medians 35.3 s before, 32.7 s after; the third run was the slow one in both series.
- [ ] Milestone 3: validation, description updated, ExecPlan removed.
  - Final validation, every command exit 0: `npm ci`; `npm run types:tooling`; `npm run test:tooling` 34 pass; `npm run test:sensors` 150 pass; `npm run docs:sensor` PASS; `scripts/kof-sensors/test` 42 Java tests, BUILD SUCCESS; `scripts/kof-sensors/verify-kofmut ~/projects/kof-mut .agent/tmp/sensors-m1` wrote a summary; `npm run check:task` CHECK:TASK PASS with the seven browser journeys. No `ENOSPC`.
  - Audit against Context: no PID file, lock directory or cleanup code remains in `run.ts`; `analyser-archive.ts` is deleted and nothing refers to it; `scripts/kof-project.ts`, `scripts/check.mjs`, the specification and Kof sources are unchanged; `launch` still turns a `Refusal` into its message and exit 1.
  - `.agent/tmp/pr-description.md` lacked the "What and why" section of the live pull request body, which still named `analyser-archive.ts` and `target/analyser.lock.d`; the new description starts from the live body.

## Validation

Before delivery, recheck each expectation against this plan's Context, separately from whether the tests pass; record each command, its observed result, and any gap.

Final validation, from the repository root, every command exit 0:

```bash
npm ci
npm run types:tooling
npm run test:tooling
npm run test:sensors
npm run docs:sensor
scripts/kof-sensors/test
scripts/kof-sensors/verify-kofmut ~/projects/kof-mut .agent/tmp/sensors-m1
npm run check:task
```

Time `npm run test:sensors` on this branch before milestone 1 and after milestone 2, on the same machine and with the analyser current both times; the lock MUST NOT make it slower than the measurement before.

The `test/sensors` suites leave temporary projects in `/tmp`; if a run fails with `ENOSPC`, remove the `sifuture-*` directories under `/tmp` that no running process uses, say so in the description, and rerun.
