# Ranking Replay Verification

- **Status:** Approved specification (revised 2026-12-31 after JS determinism proof); implementation pending.
- **Approval:** Approved by the project owner in conversation on 2026-12-31.
- **Source:** Owner requirements in conversation and Notion *Pendências de desenvolvimento* (*SiFuture: gravar a partida para conferir a pontuação e mostrar ghosts na tela*).
- **Repository:** `renanfranca/kof-sifuture`.

## Purpose and observable success

Prevent players and scripts from submitting online ranking scores without playing a valid match, while keeping the Cloudflare Worker within the free tier (`< 1 ms` CPU per request), preserving `npm run ranking:entries` unchanged, and providing reliable local auditing on the maintainer's always-on machine.

This specification succeeds when:

- forged scores or fabricated submissions sent without playing are either rejected immediately by the Worker's lightweight checks or removed automatically from `entries` by the local verifier within approximately 60 seconds;
- every automatic removal preserves a local audit dossier so the maintainer can distinguish fraud from false positives;
- fair players keep immediate ranking feedback upon submission and zero-latency match starts and restarts under normal network conditions.

## Scope, exclusions, and unchanged behavior

### In scope

- Stateless HMAC-signed seed batch issuance via `POST /ranking/seeds`.
- Per-tab in-memory seed pool in the Kof client starting at `Screen.Opening`, plus silent background refill.
- Pre-match connection failure flow, with the screen approved in the prototype of 2026-12-31.
- Deterministic input recording per game step (keyboard direction changes, special activations, and raw `Double` drag targets with step deltas) and a replay runner written in Kof.
- Lightweight Worker validation on `POST /ranking` with zero bypass modes, and D1 schema updates (`used_sessions`, temporary queue `pending_replays`, unchanged `entries`).
- Automatic `rulesVersion` computation from `src/main/kof/sifuture/game/`.
- Private Worker endpoints authenticated by `VERIFIER_TOKEN` (`GET /ranking/pending` and `POST /ranking/verdict`).
- Automated local verifier service (`systemd --user` in an isolated clone) with fast-forward auto-update on `rulesVersion` mismatch, replay simulation, desktop notifications, and `npm run ranking:audit`.
- Acceptance scenarios and validation expectations, including the mandatory JS determinism proof.

### Out of scope

- Ownership or OAuth verification for Énóis `@` profile names (players remain able to submit without logging in).
- Cloudflare Turnstile integration (recorded separately in Notion as a contingency against distributed multi-IP bot spam).
- Visible game version number on the start screen (recorded separately in Notion).
- On-screen ghost playback.
- Changes to gameplay rules, physics, or scoring mechanics.

### Unchanged behavior

- When `RankingSetting.ON == false`, gameplay, local `random.int(...)` seeding, and zero network requests MUST remain unchanged.
- `GET /ranking` MUST keep its existing contract (`[{ name, score }, ...]`, up to 10 best entries from `entries`).
- `entries (id, name, score)` columns and [ranking-entries.ts](../../scripts/ranking-entries.ts) (`npm run ranking:entries -- list` and `remove ID [--online]`) MUST continue working unchanged.
- [ShipDrag.kf](../../src/main/kof/sifuture/game/ShipDrag.kf) MUST remain untouched with full IEEE 754 `Double` targets both in live play and in recorded replays (preserving drag fluidity and avoiding rounding-induced false positives).
- **Reiniciar** on `Screen.Pause` MUST continue restarting the match directly with the same selected fighter; it MUST NOT redirect to `Screen.Hangar`.
- Player IP addresses MUST NOT be written to D1 or to local audit dossiers (preserving the privacy guarantee documented in [desenvolvimento.md](../../docs/desenvolvimento.md)).

## Architecture and responsibility boundaries

The system uses an **optimistic asynchronous verification** model split across three boundaries:

1. **Game client (`src/main/kof/sifuture/`):** maintains the per-tab in-memory seed pool, ensures a remote seed is available before a ranked match begins (or offers an explicit unranked fallback on real network failure), records deterministic inputs per step, sends `{ name, score, token, replay }` on `Screen.Result`, and distinguishes temporary from permanent submission errors.
2. **Cloudflare Worker (`ranking-worker/`):** stays within the free tier (`< 1 ms` CPU per request), issues stateless HMAC-signed seed batches, enforces fast structural/temporal/plausibility filters on `POST /ranking` with no bypass flags, persists `used_sessions`, `entries`, and the temporary `pending_replays` queue atomically in D1, and serves authenticated verifier endpoints.
3. **Local verifier (maintainer's always-on machine):** polls the Worker over outbound HTTPS roughly every 60 seconds via `systemd --user` (requiring no open inbound ports), runs in a dedicated repository clone separate from the maintainer's working checkout, auto-updates from `origin/main` when `rulesVersion` changes, replays pending matches with the Kof replay runner compiled to JS, reports verdicts, archives `.json.gz` dossiers and verified replays locally, emits discreet desktop notifications, and provides `npm run ranking:audit`.

## Client contract

### In-memory seed pool (`RankingSetting.ON == true`)

- The client MUST keep cached seeds strictly in per-tab memory. It MUST NOT persist seeds in `localStorage` or any storage shared across tabs, avoiding duplicate consumption of the same `sessionId`.
- Upon entering `Screen.Opening`, the client MUST request an initial batch of **5** independent `{ seed, token }` pairs from `POST /ranking/seeds`.
- The client MUST silently trigger a background refill request whenever valid cached seeds drop to `<= 2` OR when the oldest cached seed reaches **2 hours** of age (half of the 4-hour TTL).
- Seeds that have expired (`>= 4 h`) or are otherwise stale MUST be discarded rather than consumed.
- Starting a match from `Screen.Hangar` and selecting **Reiniciar** from `Screen.Pause` MUST consume one cached seed immediately (`0 ms` delay when the pool is non-empty).
- Pausing and selecting **Continuar** MUST make zero requests to `/ranking/seeds` and MUST NOT replace or mutate the active match session.

### Pre-match connection failure flow

- When `RankingSetting.ON == true`, the client MUST NOT silently fall back to a local seed if the pool is empty at match start.
- If the pool is empty at match start, the client MUST wait for the seed request in flight, or start a new one when none is in flight, and proceed automatically when seeds arrive. A failure that happened earlier (for example on `Screen.Opening`) MUST NOT open the failure screen without a new attempt.
- The connecting state MUST NOT open another screen or freeze the browser. In `Screen.Hangar`, `Toque para decolar` on the selected card becomes `Conectando ao ranking...`; in `Screen.Pause`, `Reiniciar` becomes `Conectando...`. The sky and the turning fighter keep moving in the Hangar, and the player can still change the fighter; the one selected when the seeds arrive takes off.
- While connecting from `Screen.Pause`, choosing **Continuar** or **Menu principal** MUST cancel the wait. `Esc` MUST cancel the wait from either screen.
- An attempt without any answer MUST fail after **5 seconds**, counted from when the player confirms match start (reusing an in-flight seed request when present). The Kof JS HTTP runtime's global **10-second** timeout MUST remain unchanged so `POST /ranking` replay uploads up to `1 MB` are not cut short. A network error fails as soon as it is reported.
- If an in-flight seed request succeeds after the 5-second wait has already opened `Sem conexão` (between 5 and 10 seconds), the client MUST store those seeds silently in the in-memory pool without closing `Sem conexão` automatically, so choosing **Tentar de novo** proceeds immediately.
- Because the Kof JS HTTP runtime only throws on HTTP `>= 500` and returns `4xx` responses (such as `429`) as normal strings, the client MUST validate `/ranking/seeds` responses by structure and treat non-matching or `429` JSON error payloads as failures.
- If the attempt fails (offline, Worker unreachable, error answer or timeout), the client MUST inform the player **before** the match starts, on a screen with the heading `Sem conexão`, the message `Não foi possível conectar ao servidor do ranking.`, the support line `Sem ele, sua pontuação não entra na lista.` and three options, in this order: **Tentar de novo**, **Jogar sem ranking** and **Voltar**.
- **Tentar de novo** MUST keep the screen in place and show `Conectando...` on its own row, with the other options still available. When it fails again, the message becomes `Ainda não foi possível conectar ao servidor do ranking.` and the panel shakes lightly, so the player notices a new attempt happened.
- **Voltar** and `Esc` MUST return to where the player came from: `Screen.Hangar`, or `Screen.Pause` with the paused match intact.
- A match started via **Jogar sem ranking** MUST play normally using a local seed. It MUST NOT show the rival on the stage bar (even if `Rivalry` already holds contenders loaded earlier from entering the Hangar or a previous match), because the position would not count. On `Screen.Result`, for any score including `0` points, it MUST show neither the submission form nor the ranking list, only the notice `Partida sem ranking: pontuação não enviada.`
- The unranked choice is valid for one match. **Reiniciar** during an unranked match MUST follow the same rule as any new match and try to obtain a remote seed again.
- The failure screen MUST follow the look of the Pause menu approved in the prototype of 2026-12-31: heading in the `#pause-heading` style, message in a panel with the `#ranking-form` border, options 44 px high with the fighter icon marking the selection, all inside the `352 × 440 px` surface. Coming from the Hangar it lies over the moving sky; coming from Pause it lies over the darkened match.
- `Screen.Connection` MUST be added to `sifuture.screens.Screen` ([Screen.kf](../../src/main/kof/sifuture/screens/Screen.kf)) following the same pattern as `Screen.Ranking`, keeping all network, seed pool, text, and CSS logic outside `src/main/kof/sifuture/game/`.
- The screen MUST work by touch, `Tab`, arrows, `Enter`, `Espaço` and `Esc`. [page.mjs](../../web/page.mjs) MUST include `'Escape'` in `GAME_KEYS` so `Esc` reaches the game even when focus is on `document.body`. Focus MUST move to the selected option when the screen opens and when it closes back to the Hangar or Pause, because `Espaço` only confirms a focused option that is on screen.

### Deterministic input recording and Kof replay runner

- While in `Screen.Play`, the recorder MUST capture inputs indexed by step deltas (`[dt, ...]`) derived from `game.steps` ([Game.kf](../../src/main/kof/sifuture/game/Game.kf)):
  - keyboard direction press and release transitions;
  - `trySpecial` activations;
  - pointer/touch drag transitions (`dragStart`, `dragEnd`, and at most **1** clamped raw IEEE 754 `Double` `(targetX, targetY)` target per step while `drag.held` is true, constrained to valid ship bounds without rounding).
- [ShipDrag.kf](../../src/main/kof/sifuture/game/ShipDrag.kf) MUST NOT be modified to quantize or round drag targets; both live play and replay MUST consume identical raw `Double` values.
- The recorder MUST synchronize the latest `(targetX, targetY)` **after** `game.step()` as well as before, because `Ship.loseLife()` ([Ship.kf](../../src/main/kof/sifuture/game/Ship.kf)) calls `drag.aimAt(this)` while a drag is held.
- Pause and resume transitions MUST NOT corrupt recorded step indices (`game.steps` remains frozen while paused).
- Both the recorder and the replay runner MUST be written in Kof (sharing the replay contract inside the Kof codebase and compiled to JS for the local verifier). Calling compiler-mangled internal JS method names directly from TypeScript (such as `keyboard$d1$Direction$V` on overloaded methods) MUST NOT be used. Keeping the runner in Kof allows determinism tests to execute on both JVM and JS under `npm run check`.

### Submission error handling on `Screen.Result`

Extending [RankingModel.kf](../../src/main/kof/sifuture/RankingModel.kf) (inspecting the JSON `error` field of `4xx` string responses returned by the Kof JS HTTP runtime):

- **Temporary failures** (network abort/timeout, HTTP `500`, HTTP `429`): MUST keep the form visible and editable with `"Não foi possível enviar. Tente de novo."` so the player can retry with the same token and replay.
- **Permanent failures** (`outdated_version`, `expired_session`): MUST hide or disable the submission form and show a clear non-retryable message in Brazilian Portuguese instructing the player to reload the page for the updated game (`outdated_version`) or to start a new match (`expired_session`).

## Worker HTTP, security, and D1 storage contract

### No development bypass

The Worker ([index.ts](../../ranking-worker/src/index.ts)) MUST ALWAYS enforce a valid HMAC token, matching `rulesVersion`, unused `sessionId`, and replay payload on `POST /ranking` in every environment (local and production). It MUST NOT introduce any flag or environment variable that disables verification.

### `rulesVersion`

- `rulesVersion` MUST be a single active engine version derived automatically as a deterministic hash of `src/main/kof/sifuture/game/`.
- The same `rulesVersion` MUST be injected consistently into the Kof JS build, production Worker deployment, and local development Worker.
- Visual, UI, or text changes outside `src/main/kof/sifuture/game/` MUST NOT alter `rulesVersion`.

### `POST /ranking/seeds`

- Stateless endpoint using HMAC-SHA256 with Worker secret `SESSION_SECRET`.
- MUST perform **0 D1 writes**.
- MUST enforce a per-IP rate limit of **30 batches per minute** tracked in a separate counter inside [send-counter.ts](../../ranking-worker/src/send-counter.ts), independent of the `POST /ranking` quota so shared Wi-Fi networks and events are not unnecessarily blocked.
- Returns **5** independent `{ seed, token }` pairs, each carrying a unique `sessionId`, random `seed`, `issuedAt` timestamp, and active `rulesVersion`, valid for a **TTL of 4 hours**.

### `POST /ranking`

- Preserves existing name/`@` validation, `1..999999` entry format bounds, CORS headers for `GAME_ORIGIN`, and the **10 requests per minute per IP** limit in [send-counter.ts](../../ranking-worker/src/send-counter.ts).
- Requires JSON payload `{ name, score, token, replay }` with maximum body size **`1 MB`** (`1048576` bytes). This accommodates roughly 12.5 minutes of continuous raw `Double` drag input (`~178 KB` at 4,500 steps and `~397 KB` at 10,000 steps) while remaining below Cloudflare D1's `2 MB` per-row limit.
- Rejects immediately with structured JSON `error` codes standardized in `snake_case` (`outdated_version`, `expired_session`, `invalid_entry`, `too_many_entries`, etc. — replacing the previous spaced strings `invalid entry` and `too many entries`, with Worker tests updated accordingly) when any fast check fails:
  - missing/malformed token or invalid HMAC signature;
  - `token.rulesVersion !== env.RULES_VERSION` (`outdated_version`);
  - `now - token.issuedAt > 4 hours` (`expired_session`);
  - `token.sessionId` already exists in `used_sessions`;
  - `steps < 1` or `steps > 30000` (approximately 15 minutes of active play);
  - `now - token.issuedAt < steps * 30 * 0.85` ms (minimum real-time guard with 15% clock/timer margin);
  - fast proportional score guard: `score > 3000 + steps * 2`;
  - malformed replay structure or non-monotonic step indices.
- Atomically persists in D1 via `db.batch`:
  1. `used_sessions (session_id TEXT PRIMARY KEY, used_at INTEGER NOT NULL)`
  2. `entries (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, score INTEGER NOT NULL)` (unchanged schema)
  3. `pending_replays (entry_id INTEGER PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE, session_id TEXT NOT NULL, seed INTEGER NOT NULL, rules_version TEXT NOT NULL, declared_score INTEGER NOT NULL, steps INTEGER NOT NULL, inputs_json TEXT NOT NULL, created_at INTEGER NOT NULL)`
- Returns the updated Top 10 from `entries` using the unchanged JSON array shape.
- Expired rows in `used_sessions` older than **24 hours** SHOULD be pruned automatically (for example during `POST /ranking` or `POST /ranking/verdict`), since the 4-hour token TTL already rejects them.

### Private verifier endpoints

Authenticated via constant-time comparison against Worker secret `VERIFIER_TOKEN` using `Authorization: Bearer`. Missing or invalid credentials MUST return HTTP `401`. These routes MUST NOT emit CORS allow headers for untrusted origins.

- `GET /ranking/pending`: returns a bounded batch of rows from `pending_replays`.
- `POST /ranking/verdict`:
  - When verdict is `valid`: deletes the row from `pending_replays` (`DELETE FROM pending_replays WHERE entry_id = ?`), keeping the free-tier D1 database well under its `500 MB` per-database limit without maintaining a Top 10 replay subset on the server.
  - When verdict is `invalid`: deletes the corresponding row from `entries` (`DELETE FROM entries WHERE id = ?`), cascading removal of its `pending_replays` row via `ON DELETE CASCADE` while keeping `session_id` in `used_sessions` to prevent reuse.

### Compatibility with `npm run ranking:entries`

[ranking-entries.ts](../../scripts/ranking-entries.ts) continues executing SQL directly via Wrangler against `entries`. Deleting an entry via `npm run ranking:entries -- remove ID` MUST automatically remove its linked row in `pending_replays` (if still pending) through `ON DELETE CASCADE` (with D1 foreign key enforcement active and verified by tests).

## Local verifier, auto-update, and audit contract

### Service operation

- Runs as a `systemd --user` timer/service every approximately 60 seconds on the maintainer's always-on machine.
- Uses outbound HTTPS only (no open inbound ports, no exposure of the residential IP address).

### Isolated clone and automatic `rulesVersion` update

- The verifier MUST operate in a dedicated clone of `kof-sifuture` outside the maintainer's working checkout and MUST NOT modify the working checkout.
- Before simulating any pending replay, the verifier MUST check `replay.rulesVersion === localEngine.rulesVersion`.
- On mismatch, the verifier MUST NOT delete or reject the entry. It MUST attempt `git fetch` and `git pull --ff-only origin main` in the dedicated clone and rebuild the compiled JS `sifuture.game` engine.
- If the update or build fails, or if `localEngine.rulesVersion` still differs after updating, the verifier MUST leave the entry pending and send a discreet desktop notification alerting the maintainer.

### Replay verification and failure classification

- Replays `game.start(seed)` followed by recorded inputs step by step through the Kof replay runner compiled to JS.
- Classifies invalid submissions with standardized reasons:
  - `SCORE_MISMATCH`: simulation reached `Screen.Result`, but `computedScore !== declaredScore`;
  - `DID_NOT_FINISH`: recorded inputs ended before reaching `Screen.Result`;
  - `MALFORMED_REPLAY`: invalid payload structure, out-of-order steps, or out-of-bounds values.

### Local archive, audit dossiers, and `npm run ranking:audit`

- All audit history and replay archives MUST be stored locally outside Git (for example under `~/.local/state/kof-sifuture-ranking/`), compressed as `.json.gz` using `node:zlib` (zero D1 storage cost, no IP addresses):
  - `rejected/`: complete dossiers for rejected entries (`verdict: "rejected"`, `entryId`, `sessionId`, `seed`, `rulesVersion`, `name`, `submittedAt`, `verifiedAt`, `reason`, `declaredScore`, `computedScore`, `declaredSteps`, `simulatedSteps`, `finalScreen`, `finalLives`, and raw `inputs` for debugging potential false positives). Never deleted during normal operation; disk-protection rotation removes only the oldest `.json.gz` file when exceeding **200 files** or **50 MB**.
  - `verified/`: verified replays archived as `.json.gz` (`~1 KB` keyboard, `~40–80 KB` drag). Disk-protection rotation removes only the oldest `.json.gz` file when exceeding **200 MB**.
  - `audit.jsonl`: one compact JSON summary line per verdict across all processed entries, preserved even after `.json.gz` rotation.
- CLI contract (`npm run ranking:audit`):
  - `list`: compact summary table showing **rejected entries by default** (date, id, name, declared score → computed score, and reason), with `--all` to include verified entries;
  - `show` for a given id: opens the corresponding `.json.gz` archive with full details and local replay diagnostic.
- A discreet desktop notification MUST fire whenever the verifier removes an invalid entry or fails to sync `rulesVersion`.

## Pre-condition, acceptance scenarios, and validation

### Initial JS determinism proof (completed 2026-12-31)

An initial automated proof ran on `2026-12-31` in a temporary directory using Node 24 (V8) over `src/main/kof/sifuture/game/` compiled with `kof build --target js` (check the active compiler with `kof version`):

- **Keyboard + pauses + subchief defeated:** `2,075` steps, `score = 880`, `3,552` bytes payload, `8.43 ms` replay — exact step-by-step match (`steps`, `stageSteps`, `score`, `screen`, `ship.x/y/partX/partY`, `lives`, `weapons`, `subchief`, `boss`).
- **Special beam (`trySpecial`):** `2`–`3` activations replayed identically.
- **High-frequency fractional drag (~100–133 Hz) + deaths while dragging:** `1,384`–`1,681` steps (`39.9`–`49.0 KB` raw payload) — exact step-by-step match after synchronizing `(targetX, targetY)` post-step when `loseLife()` calls `drag.aimAt(this)`.
- **State isolation (`A -> B -> A` in the same JS process):** match A replayed identically after an unrelated match B ran in between.
- **Tampering divergence:** modifying a single input changed the resulting `score` and `steps` as expected.
- **Remaining gap to cover during implementation:** a full victory defeating the final boss, plus end-to-end parity between real browser touch input and the Node 24 verifier.

### Observable acceptance scenarios

1. A direct `POST /ranking` request without a valid token and replay is rejected immediately with HTTP `400`.
2. Reusing a valid token/replay fails immediately due to `used_sessions` uniqueness, even after the original entry is deleted.
3. Submissions arriving faster than `steps * 30 * 0.85` ms, exceeding `score > 3000 + steps * 2`, exceeding `30000` steps, exceeding `1 MB`, using an expired token (`> 4 h`), or carrying a stale `rulesVersion` are rejected by the Worker with the appropriate error code.
4. A fair match started from `Screen.Hangar` or **Reiniciar** starts immediately (`0 ms`) from the in-memory pool, records inputs with raw `Double` drag precision, appears immediately in the Top 10 on `POST /ranking`, is verified by the local verifier, has its row removed from `pending_replays` in D1, and is archived in local `verified/` (`.json.gz`) plus `audit.jsonl`.
5. Pausing and choosing **Continuar** makes zero calls to `/ranking/seeds` and preserves the active match session.
6. A tampered submission that passes Worker fast filters (for example, waiting real time and forging `score` in memory) is flagged as `SCORE_MISMATCH` by the local verifier, removed from `entries` (cascading removal of `pending_replays`), kept blocked in `used_sessions`, saved in local `rejected/` (`.json.gz`) plus `audit.jsonl`, shown by default in `npm run ranking:audit -- list`, and triggers a desktop notification.
7. A `rulesVersion` mismatch on the local verifier triggers an isolated-clone fast-forward update and rebuild, and never deletes entries when version parity cannot be established.
8. A real pre-match network failure with an empty seed pool never silently uses a local seed; it displays the `Sem conexão` screen with **Tentar de novo**, **Jogar sem ranking** and **Voltar**. **Voltar** from a restart returns to the intact paused match. Unranked matches show no rival, and `Screen.Result` shows only the unranked notice, without form or list.
9. `npm run ranking:entries -- list` and `remove ID` continue working unchanged, and `remove` cascades deletion to `pending_replays` when the entry is still pending.
10. Playwright UI journeys (such as [browser-ranking.ts](../../test/journeys/browser-ranking.ts)) mock Worker HTTP calls to cover the seed pool, pre-match connection failure screen, and permanent vs temporary error handling; Kof determinism tests run on both JVM and JS; Worker Vitest/Stryker tests and verifier tests execute real recorded valid and tampered replays; `npm run ranking:local` exercises the complete flow with zero bypasses.

## Rejected alternatives and explicit limits

- **Synchronous replay verification inside Cloudflare Workers (Free tier):** rejected after a dated local benchmark on 2026-12-31 (Node 24 / V8, compiling `src/main/kof/sifuture/game/` with `kof build --target js`; check active compiler with `kof version`). The 154 KB engine bundle measured `17.0 ms` on cold start (1,002 steps) and `5.6 ms` to `10.2 ms` warm for 5,000 steps, exceeding or crowding Cloudflare's `10 ms` free-tier CPU limit.
- **Rounding or quantizing `ShipDrag` targets (or rounding only on save):** rejected because changing `ShipDrag` risks altering tuned drag fluidity (and rounding to `0.5` breaks slow-drag accumulation verified in [DragJourney.kf](../../src/test/kof/sifuture/game/DragJourney.kf)), while rounding only during recording breaks determinism and causes false-positive deletions.
- **Retaining verified replays (or only Top 10 replays) in D1:** rejected because each Cloudflare D1 free-tier database is capped at `500 MB`, and maintaining a Top 10 replay subset adds unnecessary server-side pruning logic when the local verifier already fetches every replay and archives `.json.gz` locally.
- **TypeScript replay driver calling mangled `Default.mjs` internals directly:** rejected because overloaded Kof methods receive compiler-mangled JS names (such as `keyboard$d1$Direction$V`); writing the replay runner in Kof avoids compiler-internal coupling and enables JVM and JS testing.
- **Server-side D1 `seeds` table on issuance:** rejected because issuing seeds on page/Hangar load would consume D1's free daily write quota (100k/day) even for players who never submit scores.
- **`localStorage` persistence for the seed pool:** rejected to prevent cross-tab races consuming the same `sessionId`.
- **No pre-match session token:** rejected because an attacker could record one valid match and clone it across the Top 10 by changing one trailing input, or cherry-pick favorable fixed seeds.
- **Redirecting Reiniciar to `Screen.Hangar`:** rejected because it breaks documented UX and existing tests ([OpeningHangarJourney.kf](../../src/test/kof/sifuture/screens/OpeningHangarJourney.kf) and browser journeys).
- **Development bypass flag in the Worker:** rejected to eliminate dev/prod drift and prevent accidental deployment.
- **Cloudflare Turnstile in v1:** deferred to the separate Notion contingency item to avoid external scripts and ad-blocker friction unless distributed multi-IP spam appears.
- **Explicit residual limits:** deterministic replay prevents submitting scores without playing, but cannot stop a sophisticated bot that computes legal inputs for a server-issued seed and waits real time; impersonation of Énóis `@` handles also remains out of scope.
