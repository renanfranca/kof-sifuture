# Run the Kof analyser from a jar replaced atomically

## Purpose and success

`scripts/kof-sensors/run` is the entry point of the Kof analyser. `scripts/kof-analysis.mjs` calls it for `npm run lint:sensor`, `npm run dup:sensor`, `npm run sensors:debt`, the edit hook and `npm run check`. Today every call runs `mvn compile` into the shared `scripts/kof-sensors/target/classes` and then starts `java` with that directory on the classpath.

This work removes two problems:

1. **Intermittent failure.** When the analyser's Java sources change (an edit, `git checkout`, `git pull`), the next call recompiles. Maven deletes and recreates every class file in `target/classes`. Measured during planning: 26 of 26 class files got a new inode after a one-line change. Java loads each class lazily by path, so an analysis already running fails if it looks for a class in that window. `npm run test:sensors` runs test files in parallel, about 27 analyses per run, so it hits this. The PR #54 executor saw `ClassNotFoundException: sifuture.sensors.Analyzer$FunctionMetrics`. Reproduced during planning: one run analyses the 27 files of `src/main/kof/sifuture/game/` while a second run starts after the analyser source changed. Over 25 rounds, 4 of 50 analyses failed with the current runner.
2. **Fixed cost per call.** The `mvn` call costs 1.23 s on every analysis even when nothing needs compiling. That is more than the analysis itself (0.67 s to 0.82 s).

Success has four parts:

- An analysis never reads classes that another call can be rewriting.
- An analysis with an unchanged analyser starts `java` without starting Maven.
- A change to the analyser reaches the next analysis.
- Simultaneous analyses after a change compile once.

The JSON on stdout, the messages on stderr and the exit codes stay as they are.

## Context and limits

Read these before starting:

- `scripts/kof-sensors/run` (Python, 22 lines) does the following, in order:
  1. Resolves `KOF`, or `kof` on `PATH`.
  2. Resolves the jar: `KOF_JAR`, or `lib/kof.jar` beside the real launcher.
  3. Gets the version from `kof version`.
  4. Runs `mvn -q -f <module>/pom.xml -Dkof.jar=<jar> compile dependency:build-classpath -Dmdep.outputFile=target/classpath.txt`, with stdout sent to stderr.
  5. Runs `java -Dkof.version=<version> -cp <module>/target/classes:<classpath.txt content>:<jar> sifuture.sensors.Main <args>`.

  The module is the directory that holds `run`. A copy of `run`, `pom.xml` and `src/main/` in another directory is therefore a working, isolated analyser, and the tests rely on that. `mvn` and `java` are found on `PATH`.
- `scripts/kof-analysis.mjs` calls `python3 <runner> --findings <root> <files>` and parses stdout as JSON. It does not change.
- `scripts/kof-sensors/README.md` (Portuguese) documents `run`, `test` and `verify-kofmut`, and says `target/` is disposable and ignored by Git (`scripts/kof-sensors/.gitignore` has `/target/`).
- `scripts/kof-sensors/test` runs `mvn test` in the module and writes `target/classes` and `target/test-classes`. It is not changed. `scripts/kof-sensors/pom.xml` has no `<directory>` in `<build>`, so every Maven call shares `target/`.
- `test/sensors/project.mjs` holds the shared helpers: `aProject`, `writeInto`, `git`, `assertKofChecks`. The sensor tests are Node tests run by `npm run test:sensors` (`node --test test/sensors/*.test.mjs`). `test/sensors/lint-sensor.test.mjs` shows how a small valid project is built.

Facts observed during planning on this machine (32 cores, kof 0.7.0). They are reference values, not thresholds.

| Observation | Result |
| --- | --- |
| `mvn` step with nothing to compile | 1.23 s on every call |
| `java` analysis of 1 file / 27 files | 0.67 s / 0.82 s |
| Running JVM, jar replaced with `os.replace` while the JVM sleeps before loading a class | old class loaded, exit 0 |
| Same, with the jar overwritten in place (`cp` onto it) | `NoClassDefFoundError` |
| Prototype of this design: analysis with an unchanged analyser | 0.84 s |
| Prototype: 25 race rounds (50 analyses) | 0 failures (current runner: 4) |
| Prototype: 4 simultaneous runs after a change | 1 Maven call |
| Prototype in place: `npm run test:sensors` | 91/91 four times, about 17.5 s (current: 28.6 s) |
| Copy of the module with property `sensors.build` (default `${project.basedir}/target`) and `<build><directory>${sensors.build}</directory>`: `mvn compile` with `-Dsensors.build=<module>/target/runner`, then plain `mvn test` | runner output only in `target/runner/`; `mvn test` used `target/classes` and changed no file under `target/runner/` |

The prototype was 63 lines. It lived only in a scratch directory; the repository runner was restored.

Out of scope: the Java analysis, the JSON schema, `scripts/kof-sensors/test`, `verify-kofmut` and the Node callers.

## Decisions

**One jar, replaced atomically, chosen over two alternatives.**

- A directory per analyser version needs copies of the sources and pruning of old versions.
- A read/write lock keeps the 1.23 s Maven call on every analysis and makes analyses wait for each other.

The jar design relies on a fact observed in planning: a JVM keeps reading the jar file it opened even after `os.replace` puts a new file at that path.

The runner works like this:

- **Fingerprint.** SHA-256 over, in order: the resolved Kof jar path, then for each file of `pom.xml` and `src/main/**`, sorted by path, its path relative to the module, a zero byte and its bytes. It takes under 1 ms.
- **Fast path.** If `target/analyser.stamp` holds that fingerprint and `target/analyser.jar` and `target/analyser.classpath` exist, the runner starts `java` at once. There is no Maven and no lock.
- **Build path.**
  1. Create `target/` if needed and take `fcntl.flock(LOCK_EX)` on `target/analyser.lock`.
  2. Check again; another run may have built it while this one waited.
  3. Run the same Maven command as today, plus `-Dsensors.build=<module>/target/runner`, with `-Dmdep.outputFile=<module>/target/runner/classpath.txt` as an absolute path, stdout sent to stderr and a non-zero status propagated as today.
  4. Zip the files of `target/runner/classes` (relative paths, sorted) into `target/analyser.jar.<pid>` and `os.replace` it onto `target/analyser.jar`.
  5. Do the same for `target/runner/classpath.txt` into `target/analyser.classpath`.
  6. Write the stamp last, the same way.
  7. Release the lock.

  A failed Maven run publishes nothing: no new stamp, so the next run tries again.
- **Classpath for `java`:** `target/analyser.jar`, then the content of `target/analyser.classpath`, then the Kof jar. No class directory is on the runtime classpath.

Consequences:

- Disk holds one jar (about 130 KB) and never grows.
- Going back to an earlier analyser version recompiles once, about 2.7 s.
- `touch` alone does not trigger a rebuild, because the fingerprint uses content.

**The runner compiles in its own Maven build directory.** `pom.xml` gains the property `<sensors.build>${project.basedir}/target</sensors.build>` and `<directory>${sensors.build}</directory>` inside `<build>`. Without `-Dsensors.build`, every existing Maven use (`scripts/kof-sensors/test`, a manual `mvn test`) keeps `target/` exactly as today. The runner passes `-Dsensors.build=<module>/target/runner`, so `mvn test` never writes the classes the runner zips, and no lock is needed in `scripts/kof-sensors/test`. The alternative, making `scripts/kof-sensors/test` take the runner's lock, would not cover a manual `mvn test` and would make analyses wait for the whole Java suite. `mvn clean` still removes all of `target/`; a JVM already running keeps its open jar, and the next run rebuilds.

**The four runner tests run concurrently inside their file.** They sit in `describe('Kof analyser runner', { concurrency: true })`. `node --test` runs files in parallel but the tests of one file in sequence, so in sequence this file took 24 s and became the slowest of the suite (full suite 43 s to 44 s against 26 s without it). Concurrently it took 10 s to 13 s and the full suite 33 s to 35 s. Each test already uses its own copy of the module, project and synchronisation directory, so running them together shares no state.

**Maven dependency jars are not in the fingerprint.** `analyser.classpath` points into `~/.m2`. If those jars disappear, `java` fails with a missing dependency class. Recovery: remove `scripts/kof-sensors/target/`.

## Milestones

### M1. Behavioral tests, red where the current runner is wrong

Add `test/sensors/kof-analyser-runner.test.mjs`. Each test does the following:

- Copies `scripts/kof-sensors/run`, `pom.xml` and `src/main/` into a fresh temporary directory, excluding `target/` and `src/test/`.
- Runs that copy as `python3 <copy>/run --findings <root> src/main/kof/Probe.kf` on a project made with `aProject` whose `Probe.kf` passes `kof check` (for example `Int probe() { return 1 }\n`).

The real module and its `target/` stay untouched. Success of a run means exit 0 and stdout that parses as JSON with `success === true`.

Observation happens through stubs in a temporary `bin` placed first on `PATH`. Resolve the real `mvn` and `java` with `command -v` before placing the stubs.

- **`mvn` stub (shell).** Appends one line to `<tmp>/mvn.log`. When the environment variable `EMPTY_BUILD_THEN` names a directory, it also:
  1. deletes every `.class` file under `<module>/target` (module taken from the `-f <pom>` argument), modelling both the deletion a Maven rebuild performs and a concurrent `mvn test` rewriting class files;
  2. creates `<that directory>/release`;
  3. waits (timeout 60 s) until `<that directory>/done` exists;
  4. then `exec`s the real `mvn`.

  Otherwise it `exec`s the real `mvn` at once.
- **`java` stub (shell).** When its arguments contain `sifuture.sensors.Main` and `HOLD_JAVA` names a directory, it creates `<dir>/started`, waits (timeout 60 s) until `<dir>/release` exists, then `exec`s the real `java`. Any other call goes straight to the real `java`, because Maven itself may start `java` from `PATH`.

The tests, each with its expectation and its state today:

1. **An unchanged analyser does not start Maven.** Run the copy twice. Expect two successes and exactly one line in `mvn.log`. Today there are two lines, so the test is red.
2. **An analysing run is not broken by a rebuild.**
   1. Run once to build.
   2. Start run A asynchronously with `HOLD_JAVA=<sync dir>` and wait for `started`.
   3. Prepend a blank line to the copied `src/main/java/sifuture/sensors/Analyzer.java`.
   4. Start run B asynchronously with `EMPTY_BUILD_THEN=<sync dir>`. B's stub empties the build output and releases A.
   5. Wait for A, then create `done`, then wait for B.
   6. Expect A and B to succeed.

   Today A runs from the emptied `target/classes` and fails with `NoClassDefFoundError` or `ClassNotFoundException`, so the test is red. After the change A runs from `target/analyser.jar`, which holds no loose `.class` files to delete.

   A's fingerprint was computed before the change, so A takes the fast path and needs no lock. B holds the lock while it waits for A. There is no deadlock.
3. **A change to the analyser reaches the next analysis.**
   1. After one successful run, append `class Broken {` to the copied `src/main/java/sifuture/sensors/Main.java` and run.
   2. Expect a non-zero exit, stdout that is not JSON, and a compiler error on stderr (match `/ERROR/`).
   3. Run again without restoring and expect the same failure. A failed build must not be marked as current.
   4. Restore the original bytes and run.
   5. Expect success.

   This test is green today. It guards the new cache against reusing a stale jar.
4. **Simultaneous runs after a change compile once.** After one successful run, append `// changed` to the copied `Analyzer.java`. Reset `mvn.log`, start four runs at the same time and wait for all of them. Expect four successes and exactly one line in `mvn.log`. Today there are four lines, so the test is red.

Validation: `node --test test/sensors/kof-analyser-runner.test.mjs`. Expect tests 1, 2 and 4 to fail on their assertions (a count, or A's exit with a missing class) and test 3 to pass. Record the summary in Progress.

### M2. Runner from a single jar

Edit `scripts/kof-sensors/run` and `scripts/kof-sensors/pom.xml` (the property and `<directory>` only), as described in Decisions.

Keep these unchanged:

- the resolution of `KOF` and `KOF_JAR`, and both error messages;
- the `kof version` call and `-Dkof.version`;
- the Maven goals and their output on stderr (only `-Dsensors.build` and the absolute `-Dmdep.outputFile` are added);
- the order of the `java` arguments.

Use only the Python standard library: `hashlib`, `fcntl`, `zipfile`, `os`, `shutil`, `pathlib`. Temporary file names carry the process id. Never write in place to `analyser.jar`, `analyser.classpath` or `analyser.stamp`.

Validation: `node --test test/sensors/kof-analyser-runner.test.mjs` passes all four tests, and `npm run test:sensors` passes every test.

### M3. Documentation

Update `scripts/kof-sensors/README.md` (Portuguese, in its current style, without unnecessary hyphens). In the paragraph about `run` and `target/`, say:

- `run` compiles the analyser only when `src/main`, `pom.xml` or the Kof jar change;
- it publishes `target/analyser.jar` by atomic replacement and reuses it without Maven, so analyses can run at the same time;
- the runner builds in `target/runner/`, apart from `target/classes` used by `test`, so running the Java tests never disturbs an analysis;
- if a Maven dependency disappears from `~/.m2`, remove `scripts/kof-sensors/target/`.

Search `SENSORS.md`, `AGENTS.md`, `.agent/README.md`, `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md` for `target/classes`, `mvn compile` and `kof-sensors/run`. Change a statement only if it became false, and record the search result in Progress.

## Progress

- [x] M1 tests written; 1, 2 and 4 red for the stated reasons, 3 green. `node --test test/sensors/kof-analyser-runner.test.mjs` with the old runner: tests 4, pass 1, fail 3 (28.7 s). Test 1: `actual: 2, expected: 1` Maven calls. Test 2: run A exit 1 with `Error: Could not find or load main class sifuture.sensors.Main` / `Caused by: java.lang.ClassNotFoundException: sifuture.sensors.Main`. Test 3 passed. Test 4: `actual: 4, expected: 1` Maven calls.
- [x] M2 runner changed; M1 tests green; `npm run test:sensors` green. `node --test test/sensors/kof-analyser-runner.test.mjs`: tests 4, pass 4, fail 0 (23.9 s). `npm run test:sensors`: tests 95, pass 95, fail 0 (27.8 s, including the first rebuild of the real module).
- [x] M3 README updated; documentation search recorded. `grep -nE 'target/classes|mvn compile|kof-sensors/run'` over `SENSORS.md`, `AGENTS.md`, `.agent/README.md`, `docs/desenvolvimento.md` and `docs/desenvolvimento.pt_BR.md`: no match. A wider search for `maven|mvn|kof-sensors` found only the requirement of Maven 3.9 (`SENSORS.md:10`) and the `mvn` link in `~/.local/bin` (`docs/desenvolvimento.md:198`, `docs/desenvolvimento.pt_BR.md:187`); both stay true, so nothing changed there.
- [x] Final validation and evidence recorded (tested on the working tree of branch `fix/kof-analyser-single-jar`; logs in `.agent/tmp/`, not versioned)
  1. `node --test test/sensors/kof-analyser-runner.test.mjs`: red summary in M1 (pass 1, fail 3), green summary in M2 (pass 4, fail 0).
  2. `npm run test:sensors`: tests 95, pass 95, fail 0 (91 before this work plus 4).
  3. Original symptom: three rounds of `// suite r` appended to the real `Analyzer.java`, then `npm run test:sensors`: 95/95 in each round (28.1 s, 28.5 s, 29.1 s). The file was restored with `git checkout --` and `git status --short` showed only the intended changes.
  4. Race on a scratch copy outside the repository, 25 rounds as described: `analyses=50 failures=0`.
  5. Performance (information, measured on a machine that slowed down during the session, so compare numbers taken side by side): one analysis with the jar current took 0.82 s, 0.80 s and 0.84 s; with the old runner, 2.18 s and 2.29 s. The 91 earlier tests with the old `run` and `pom.xml` restored from `main` took 47.2 s and 48.0 s, and the first of those runs failed once with `ClassNotFoundException: sifuture.sensors.Analyzer$FunctionMetrics`, the PR #54 symptom. With the new runner the same 91 tests took 24.7 s to 26.3 s, and the full suite of 95 took 33.3 s and 35.2 s.
  6. `scripts/kof-sensors/test`: `Tests run: 42, Failures: 0`, `BUILD SUCCESS`. Afterwards `target/` held `classes` and `test-classes` beside `runner/`, `analyser.jar`, `analyser.classpath` and `analyser.stamp`; `analyser.jar` kept its inode and modification time. The next analysis took 0.82 s with no Maven output; its stderr holds only the SLF4J notice, which the old classpath prints too (same dependency list in `target/classpath.txt` and `target/analyser.classpath`).
  7. `npm run check`: `CHECK: PASS`.

## Validation

Before delivery, check each expectation in Purpose and Decisions against these sources. Do that separately from checking whether its test demonstrates it. For every item below, record the command, the observed result and the relevant output.

1. `node --test test/sensors/kof-analyser-runner.test.mjs`: 4 pass. Evidence: the M1 red summary and the green summary.
2. `npm run test:sensors`: every test passes (91 before this work, plus 4).
3. The original symptom, three times. For `r` in 1..3, append `// suite r` to `scripts/kof-sensors/src/main/java/sifuture/sensors/Analyzer.java`, then run `npm run test:sensors`. Expect three green runs. Afterwards restore the file with `git checkout -- scripts/kof-sensors/src/main/java/sifuture/sensors/Analyzer.java` and confirm `git status --short` shows only the intended changes.
4. Race comparison, 25 rounds, on a scratch copy of the module made with the new runner, outside the repository. In each round:
   1. start an analysis of `src/main/kof/sifuture/game/*.kf` in the background;
   2. sleep 0.1 s to 0.9 s (`0.$(( (i % 9) + 1 ))`);
   3. append `// r i` to the copy's `Analyzer.java`;
   4. run an analysis of `src/main/kof/sifuture/game/Game.kf`;
   5. wait.

   Count analyses whose stdout lacks `"success" : true`. Expect 0 of 50. Planning measured 4 of 50 with the current runner.
5. Performance, recorded as information. With the jar current, time `python3 scripts/kof-sensors/run --findings . src/main/kof/sifuture/game/Game.kf` three times; expect about 0.8 s instead of about 2 s. Also time `npm run test:sensors` and compare with 28.6 s.
6. `scripts/kof-sensors/test`: the Java tests still pass, and afterwards `ls scripts/kof-sensors/target` shows `classes` and `test-classes` from the tests beside `runner/` and `analyser.jar` from the runner. Then run one analysis and confirm it takes the fast path (no Maven output, about 0.8 s): the Java tests did not invalidate the runner's jar.
7. `npm run check`: ends with `CHECK: PASS`.

If any criterion cannot be verified, say so in the delivery. Do not present it as satisfied.

## Risks

- **Stale lock or temporary files.** A run killed during a build leaves `target/analyser.lock` or `target/analyser.*.<pid>`. `flock` locks are released by the kernel when the process dies. The leftovers are never read, and removing `target/` cleans them.
- **Test duration.** The new tests compile the analyser from scratch in temporary copies, about 2 s to 3 s per build. Keep the four tests above and nothing more. Even running concurrently, this file adds about 7 s to 9 s to the wall time of `npm run test:sensors` (measured 33 s to 35 s against 26 s without it).
- **Platform.** `fcntl` and `os.replace` keeping a running JVM safe are POSIX behaviour. The project runs on Linux, and Windows is out of scope.
