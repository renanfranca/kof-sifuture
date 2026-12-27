# Run the agent sensors in Claude Code sessions

## Purpose and success

Today the sensors that watch an agent run only in Codex, through `.codex/hooks.json`. A Claude Code session in this repository gets only the Git pre-commit hook. After this work, a Claude Code session gets the same three moments:

1. session start takes the snapshot of the dirty files;
2. after each tool call that may change files, `lint`, `dup` and Gitleaks run on what changed, and Claude reads the findings at once;
3. at the end of the turn, the Stop runs the cheap sensors, types, Kof tests, mutation and the design review request, and hands the turn back when something fails.

Codex keeps working exactly as before, with the same manifest, so its hooks need no new approval.

## Context and limits

The scripts already exist and are shared: `scripts/worktree-baseline.mjs`, `.codex/hooks/post-edit-sensor.mjs` and `scripts/stop-sensor.mjs`. They read a JSON payload from stdin (`scripts/hook-io.mjs`) and use only `session_id` and `stop_hook_active`.

Facts from the official reference, <https://code.claude.com/docs/en/hooks.md>, read on 2026-12-27 with Claude Code 2.1.352 installed:

- Project hooks live in `.claude/settings.json`, which can be committed, with the same `hooks` → event → `matcher` + `hooks` shape as the Codex manifest.
- `SessionStart`, `PostToolUse` and `Stop` receive `session_id`. `Stop` also receives `stop_hook_active`.
- `Stop` accepts `{"decision":"block","reason":...}`, `continue` and `systemMessage`. `PostToolUse` accepts `decision: "block"` with `reason`, shown beside the tool result. These are the shapes the scripts already write.
- A tool call that fails, such as a Bash command with a nonzero exit, fires `PostToolUseFailure` **instead of** `PostToolUse`. Its documented answer is only `hookSpecificOutput.additionalContext`; `decision` is not documented there.
- `${CLAUDE_PROJECT_DIR}` is the directory the session started in, and works even when a Bash command changed directory.
- Claude Code ends the turn after eight Stop continuations in a row. The scripts stop at three push backs plus two design requests per session, so they stay under it.
- An interactive session runs project hooks only after the folder is trusted. `claude -p` treats the folder as trusted.

Out of scope: hooks for subagents, sensors in CI, a Claude Code entry for the design skill (the Stop message already names its file), moving `.codex/hooks/post-edit-sensor.mjs` (it would change the Codex manifest and force a new approval), and any change to rules, limits or verdicts.

## Decisions

- **Reuse the scripts; add only a manifest.** The alternative, separate scripts for Claude Code, would duplicate behavior that must stay equal.
- **Handle `PostToolUseFailure` for Bash.** Without it, files changed by a command that then fails would be missed until the next successful call, and missed by the Stop when the session ledger already has other files. The answer uses `additionalContext`.
- **Do not treat running background tasks specially.** The Stop also fires while a background command runs, so it can compete with it for the machine. Skipping the Stop then would leave a session with a running dev server (`npm run ranking:local`) without any check. The passing verdict is reused when nothing changed, which limits the repeated cost.
- **One shared liveness record.** `.sensors/ledger/.last-<event>` does not say which agent fired. The doctor shows it in its own section, instead of under Codex.

## Milestones

### 1. A failed command's changes are inspected

Behavior: when a Bash command changes files and then fails, Claude receives the findings as added context, and the files enter the session ledger.

- Test first, in `test/sensors/edit-hook.test.mjs`, through `fireHook` with `hook_event_name: 'PostToolUseFailure'`: after writing a 26 line function, the answer is one JSON object with `hookSpecificOutput.hookEventName === 'PostToolUseFailure'` and an `additionalContext` that says the command failed but its changes are on disk, and names `src/main/kof/Probe.kf:1:1 ERROR long-function`; it has no `decision`; `changedThisSession` lists the file. Expected red: the answer today has `decision: 'block'` and no `hookSpecificOutput`.
- A second case: a failed command that changed nothing answers nothing.
- Edit `.codex/hooks/post-edit-sensor.mjs` to choose the answer by `payload.hook_event_name`. The `PostToolUse` answer stays byte for byte the same.

### 2. The Claude Code manifest exists and the doctor checks it

Behavior: `npm run sensors:doctor` reports both manifests and fails when one is missing or names a script that does not exist.

- Test first, in `test/sensors/sensors-doctor.test.mjs`:
  - a healthy project lists `Codex hooks` and `Claude Code hooks`, each with its manifest and scripts;
  - a Claude Code manifest naming `scripts/gone.mjs` exits 1 and prints `MISSING`;
  - a project without `.claude/settings.json` exits 1 and names it;
  - the `last <event>` lines appear once, in a section of their own.
  Existing tests that expect the `last` lines under `Codex hooks` change with this contract. Expected red: the output has no `Claude Code hooks`.
- Edit `scripts/sensors-doctor.mjs`: examine a list of manifests, accept both `$(git rev-parse --show-toplevel)/` and `${CLAUDE_PROJECT_DIR}/` as the root of a script, include `PostToolUseFailure` where the manifest declares it. `hook node` stays with Codex, whose desktop app needs it.
- Add `.claude/settings.json`, shell form, no attribution or permission settings:

| Event | Matcher | Script | Timeout |
| --- | --- | --- | ---: |
| `SessionStart` | none | `scripts/worktree-baseline.mjs` | 10 s |
| `PostToolUse` | `Bash\|Edit\|Write\|NotebookEdit` | `.codex/hooks/post-edit-sensor.mjs` | 60 s |
| `PostToolUseFailure` | `Bash` | `.codex/hooks/post-edit-sensor.mjs` | 60 s |
| `Stop` | none | `scripts/stop-sensor.mjs` | 300 s |

  Each command is `node "${CLAUDE_PROJECT_DIR}/<script>"`. Keep the `statusMessage` texts of the Codex manifest.
- Add `.claude/settings.local.json` to `.gitignore`: it is a personal file, and an untracked file makes the pre-commit hook refuse the commit.

### 3. The hooks are proven in a real Claude Code session

Work in a disposable clone of the branch in a new directory made with `mktemp -d`, with `npm ci`, never in this checkout. Use `ccprincipal -p`, the launcher of the maintainer's main profile, with a small model and only the tools needed. These sessions use the maintainer's Claude account. Save the raw output in `.agent/tmp/claude-code-hooks/`.

| Scenario | Action | Expected |
| --- | --- | --- |
| Edit | ask for a new `src/main/kof/sifuture/Probe.kf` with a 26 line function, using Write | Claude quotes `long-function`; `.sensors/ledger/<session>.txt` lists the file |
| Failed command | ask for one Bash command that writes the same kind of file and ends with `exit 1` | Claude quotes the finding from the added context; the ledger lists the file |
| Stop push back | tell it to leave the finding and finish | `<session>.stop.log` has `answer=block`, then a later entry with `answer=continue` for the same findings |
| Nothing changed | ask a question that needs no tool, in a clean clone | the Stop says `SKIP (nothing changed in this session)` |
| Off switch | repeat Edit with `SENSORS=git` | no finding, no ledger |

If a result contradicts the reference, stop, record it here and correct the manifest or script with a test before going on. Delete the clone at the end.

### 4. Documentation

- `docs/desenvolvimento.md` and `.pt_BR.md`: rename the section to cover both agents, keep an anchor or update every link to `#codex-hooks`, and say what differs in Claude Code: the matcher, `PostToolUseFailure`, folder trust, that `/hooks` only shows the hooks, that a running background task does not hold the Stop, and that after entering a worktree in the middle of a session the hooks still look at the starting checkout.
- `SENSORS.md`: the paragraph about the Codex hooks names both manifests.
- `NOTICE:77` lists the files adapted from Katacombs; add nothing unless a new file was adapted from there.

## Progress

- [x] Milestone 1. Red: the answer had `decision: 'block'` and no `hookSpecificOutput`.
- [x] Milestone 2. Red: the output had no `Claude Code hooks` section.
- [x] Milestone 3. Five sessions with `ccprincipal -p --model haiku` (Claude Haiku 5.5) in a disposable clone; all five scenarios gave the expected result. Edit: Stop `answer=block`, then `answer=continue`. Failed command: the finding arrived through `additionalContext`. `SENSORS=git`: no finding, no ledger.
- [x] Milestone 4
- [x] Design review: one finding, the repeated project setup in the doctor tests, fixed with `aHealthyProject`. Final validation passed before the commit.

## Validation

Before the final validation: `npm run design:scope`, read the files, fix findings, record with `npm run design:review -- -`.

```bash
npm run test:sensors
npm run sensors:doctor
npm run check
git diff --exit-code main -- .codex/hooks.json
```

Expected: all exit 0; the doctor lists both manifests as `ok`; the last command prints nothing, which proves that Codex needs no new approval. The existing `PostToolUse` and Stop tests pass unchanged. After the commit, `npm run check:task` exits 0.

`npm run test:sensors` leaves `sifuture-*` directories in `/tmp`; delete only those the run created.

## Risks

- **Slower turns.** Recorded Stops that ran in Codex sessions took a median of 24.7 s and at most 103.6 s (22 entries in `.sensors/ledger/*.stop.log`). `SENSORS=git claude` turns the hooks off for a session.
- **A turn that ends with a question can be handed back** while work is unfinished, for example during a red test. The limits of three push backs and two design requests per session bound it.
- **Recovery:** delete `.claude/settings.json`; the scripts keep serving Codex.
