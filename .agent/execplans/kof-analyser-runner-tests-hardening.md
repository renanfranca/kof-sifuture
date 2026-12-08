# Make the analyser runner tests catch a stale jar

## Purpose and success

PR #55 (branch `fix/kof-analyser-single-jar`) made `scripts/kof-sensors/run` compile the Kof analyser only when its sources change and run it from `target/analyser.jar`. A review found that the tests that came with it would miss a stale jar.

The review edited `build_analyser` in `scripts/kof-sensors/run` so it published the jar only when none existed (`if not analyser_jar.is_file():` before `publish(analyser_jar, archive_classes)`). Every test in `test/sensors/kof-analyser-runner.test.mjs` still passed (pass 4, fail 0). With that defect, a change to the Java analyser would never take effect, because the stamp is updated and the runner stops rebuilding. The tests miss it because their edits (a blank line, a comment) never change what an analysis prints. The test named "uses a changed analyser on the next analysis" does not check that either.

Success:

- the runner tests fail against the stale-jar defect above and pass against the current runner;
- runtime code does not change, apart from the defect reintroduced and reverted for evidence only.

Temporary directories that the tests leave in `/tmp` are out of scope, by the user's decision. The systemd rule `q /tmp 1777 root root 10d` and reboots already limit them.

## Context and limits

- Work on the existing branch `fix/kof-analyser-single-jar` so the commits join PR #55. Do not create another branch.
- The tests run the runner with `--findings`. `Main.java` line 76 hands that mode to `scripts/kof-sensors/src/main/java/sifuture/sensors/Findings.java`, whose line 86 is `report.put("schemaVersion", 1);`. The tests already parse that JSON with `report(run)`. (`Main.java` line 113, `report.put("schemaVersion", 2);`, belongs to the calibration report, which these tests never produce.)
- The test helper `anAnalyserCopy()` copies `run`, `pom.xml` and `src/main` to a scratch module. `analyser.sources` points at the copy's `src/main/java/sifuture/sensors`, so editing it never touches the real module.
- Measured during the review, on a normal machine:

  | Run | Time |
  | --- | --- |
  | The runner test file alone | 9.7 s |
  | The suite without that file | 17.3 s |
  | The full suite | 19.2 s |

  The change below must not add a test that compiles the analyser again.

## Decisions

- **Prove the jar refresh inside the existing concurrency test.** The test "compiles once when simultaneous analyses find a changed analyser" changes `report.put("schemaVersion", 1);` to `report.put("schemaVersion", 2);` in the copy's `Findings.java`, instead of appending a comment. It asserts that all four runs report `schemaVersion` 2. The alternative, a fifth test, would cost another compile of about 2 s to 3 s for the same evidence.
- **Edit `Findings.java`, not `Main.java`.** The first draft of this plan targeted `Main.java` (2 to 3). The first green run showed the analysis reports `schemaVersion` 1, because `--findings` output comes from `Findings.java`. Editing `Main.java` would still force a rebuild, but would not change anything the test observes, so it would not catch the stale jar. The intent of the decision above is unchanged.
- **Rename the test that overclaims.** "uses a changed analyser on the next analysis and never reuses a failed build" becomes "Kof analyser fails while its sources are broken and recovers once they are restored". Its body stays as it is; it is a guard, and it does not prove the refresh.

## Milestones

### M1: the runner tests catch a stale jar

Edits, all in `test/sensors/kof-analyser-runner.test.mjs`:

- In the concurrency test:
  - replace the appended `// changed` line with an edit of `Findings.java` in the copy (`analyser.sources`), changing `report.put("schemaVersion", 1);` to `report.put("schemaVersion", 2);`;
  - assert that the edited text really changed, so a future rewrite of `Main.java` fails loudly instead of silently testing nothing;
  - keep the Maven count assertion of 1;
  - assert `report(run).schemaVersion === 2` for all four runs;
  - before the edit, assert that the first analysis reports 1, so the test shows the transition.
- Rename the test as stated in Decisions.

Example: a copy built once reports `schemaVersion` 1. After `Findings.java` says 2, four simultaneous analyses call Maven once and all report 2. With the stale-jar defect, all four still report 1.

Validation:

1. `node --test test/sensors/kof-analyser-runner.test.mjs` on the current runner: tests 4, pass 4, fail 0.
2. Red evidence with the defect. Apply the same edit the review used: in `scripts/kof-sensors/run`, turn `    publish(analyser_jar, archive_classes)` into `    if not analyser_jar.is_file():` followed by that line indented once more. Run the same command. Expect the concurrency test to fail on `schemaVersion` (1 instead of 2), while the other three pass. Then `git checkout -- scripts/kof-sensors/run`, and confirm with `git diff --stat scripts/kof-sensors/run` that it shows nothing.

## Progress

- [x] M1 tests changed; green on the current runner; red against the stale-jar defect, with the failure message recorded; `run` restored.
- [x] Final validation recorded.

## Validation

Before delivery, check each expectation in Purpose and Decisions against its source, separately from whether the test demonstrates it. For each item, record the command, the observed result and the relevant output lines.

1. `node --test test/sensors/kof-analyser-runner.test.mjs`: tests 4, pass 4, fail 0.
2. The red evidence from M1 against the stale-jar defect, and `git status --short` afterwards showing no change in `scripts/kof-sensors/run`.
3. `npm run test:sensors`: every test passes (95 expected, the same count as before this work). Record the wall time for information, compared with the 19.2 s measured in the review.
4. `npm run check`: ends with `CHECK: PASS`.
5. Search `SENSORS.md`, `scripts/kof-sensors/README.md` and `AGENTS.md` for the old test names. Update a mention only if it became false, and record the search command and its result.

If any criterion cannot be verified, say so in the delivery. Do not present it as satisfied.

## Evidence (2026-12-08)

1. `node --test test/sensors/kof-analyser-runner.test.mjs` on the current runner: `tests 4`, `pass 4`, `fail 0`, `duration_ms 9562`.
2. With the stale-jar defect applied to `scripts/kof-sensors/run` (`if not analyser_jar.is_file():` before `publish(analyser_jar, archive_classes)`), the same command exited 1: `tests 4`, `pass 3`, `fail 1`. The failing test was "Kof analyser compiles once when simultaneous analyses find a changed analyser", at `kof-analyser-runner.test.mjs:175` (the `schemaVersion` assertion), with `actual: 1`, `expected: 2`. The other three passed. After `git checkout -- scripts/kof-sensors/run`, `git diff --stat scripts/kof-sensors/run` printed nothing, and `git status --short` listed only the test file and `.agent/execplans/`.
3. `npm run test:sensors`: exit 0, `tests 95`, `pass 95`, `fail 0`, wall time 19.21 s (review: 19.2 s).
4. `npm run check`: exit 0, ends with `CHECK: PASS`.
5. `grep -rnE "uses a changed analyser|never reuses a failed build|compiles once when simultaneous|fails while its sources are broken" SENSORS.md scripts/kof-sensors/README.md AGENTS.md`: no match (exit 1), so no documentation mentions the test names.

Checked against sources: runtime code is unchanged (`git diff --stat` shows only `test/sensors/kof-analyser-runner.test.mjs`); the plan asked to stay on `fix/kof-analyser-single-jar`, and the work stays there.
