# Online ranking: local phase

- **Status:** Decisions approved by the maintainer. Reviewed on 2026-12-19, after the support tooling moved from Python to Node and TypeScript (pull requests #62, #63 and #64).
- **Source:** Maintainer requests in conversation, 2026-12-11, 2026-12-17 and 2026-12-19.

## Purpose

Let a player record a score after a match and see the ten best. In this phase the server is a Cloudflare Worker run on the maintainer's machine, and the ranking stays off in production. A later phase deploys the same Worker without changing the ranking rules or the request format.

Success: a maintainer runs one command, finishes a match, sends a score and finds it in the list, still there after a restart, while the published game behaves exactly as before.

## Scope

In scope: the ranking on the result screen and in a screen opened from the menu, the Worker and its local database, the feature flag, tests, and the development guide in both languages.

Out of scope:

- deploying the Worker, its Cloudflare account, and the Pages origin;
- cheating protection: a client can send any valid score, and the server accepts it;
- accounts, and editing or deleting scores;
- changes to scoring, match rules or existing controls.

## Deliveries

Four pull requests, in order:

1. the Worker;
2. the flag and the list on the result screen;
3. sending the score;
4. the menu option and the Ranking screen.

This specification stays in the repository until the last of them removes it.

## Architecture

- The game stays in Kof.
- The server is a Cloudflare Worker written in TypeScript, in its own directory of this repository with its own `package.json`, `wrangler.toml`, D1 migrations and tests. The game's dependencies do not change.
- The rule against handwritten JavaScript applies to the game only.
- The Worker's code, tests, `tsconfig` and type packages MUST stay in its own directory, outside the `include` of the root `tsconfig.json` (`scripts/**/*.ts` and `test/**/*.ts`, with Node types). The Worker runs in `workerd`, not Node, so it chooses its own TypeScript version and types. `npm run types:tooling` and `npm run test:tooling` do not cover it.
- The local command and any other support script MUST be TypeScript in `scripts/`, run directly by Node 24 and type-checked by `npm run types:tooling`, as `AGENTS.md` requires. New browser journeys are TypeScript in `test/journeys/`.

Rejected:

- **A Kof server.** `web.app()` cannot run in a Worker: on the JS target it needs a host function that only Kof's own runner provides. Kof's JS output exports nothing, so a Worker can call Kof rules only by appending an export to the generated file by hand.
- **Python.** The support tooling no longer uses Python.

## Feature flag

- The ranking MUST be off by default, through one setting in the source.
- Only the local command below MUST turn it on. The build that publishes GitHub Pages MUST always produce a game with it off.
- A player MUST NOT be able to turn it on through the URL, a key, or a game option.
- While off, the game MUST show no ranking element or menu option and make no ranking request. Every screen, focus order and control MUST stay as they are. Unused ranking code MAY be present in the build.

## Running locally

One `npm run` command MUST:

- build the game with the ranking on and serve it on `127.0.0.1:8766`;
- start the Worker with `wrangler dev` on `127.0.0.1:8787`, with migrations applied;
- print both addresses;
- stop both on `Ctrl+C`.

Both MUST listen only on `127.0.0.1`. Game and Worker keep separate addresses, as in production, where the game is on GitHub Pages and the Worker on Cloudflare.

The game is built with `node scripts/kof-project.ts build` and served by the existing `scripts/serve-build.ts`, which already listens on `127.0.0.1:8766`. How the build turns the ranking on is left to the implementation, but the Pages build step in CI MUST NOT turn it on, and the check in acceptance 2 MUST fail if it does.

The local D1 database MUST be kept under `.agent/tmp/`, which Git ignores, and its data MUST survive a restart. Automated tests MUST use isolated storage, never the maintainer's database.

## Storage

- Scores are kept in D1, Cloudflare's SQLite, in one table of entries.
- Each accepted entry MUST be stored atomically. Simultaneous posts MUST all be stored.
- Order comes from the query: highest score first, then arrival order.
- A missing table, or any database failure, answers 500.

## Request format

An entry is `{"name": "ANA", "score": 3300}`.

| Request | Success | Failure |
| --- | --- | --- |
| `GET /ranking` | 200 and an array of at most ten entries | 500 and `{"error": "..."}` |
| `POST /ranking` with one entry | 200 and the updated array | 400 for an invalid entry, 500 when it cannot be stored, both with `{"error": "..."}` |
| `OPTIONS /ranking` | 204 | |
| any other path | | 404 |
| any other method on `/ranking` | | 405 |

- The array MUST be ordered by score, highest first. Equal scores keep arrival order.
- `name` MUST have 1 to 8 characters after removing surrounding spaces, with no control characters. The trimmed name is stored. Eight fits the narrow game column.
- `score` MUST be an integer from 1 to 999999.
- The Worker MUST check these rules itself and store nothing when it refuses an entry. Extra fields are ignored and not stored.
- The Worker MUST read the body as JSON whatever its `Content-Type`: Kof's browser client sends `text/plain`.
- CORS: responses MUST allow only the configured game origin, `http://127.0.0.1:8766` in this phase. A request from another origin gets no allow header.

## Shared validation cases

One JSON file of names and scores, each marked valid or invalid with its expected outcome, MUST be read by the Worker tests in delivery 1 and by the game's Kof tests in delivery 3, so the two copies of the rule cannot drift apart.

It MUST include at least these cases:

- **Refused:**
  - an empty name;
  - a name of only spaces;
  - a name of 9 characters;
  - a line break inside the name;
  - a name given as a number;
  - a score of 0, 1000000 or 1.5;
  - a score given as `"10"` or `true`;
  - each field missing;
  - a body that is an array;
  - invalid JSON.
- **Accepted:**
  - names of 1 and 8 characters;
  - `José`;
  - `<b>X</b`;
  - scores of 1 and 999999;
  - extra fields, which are ignored and not stored.

Mutation testing has already found surviving mutants exactly at these score limits, so each limit needs a case on both sides.

The Kof tests can read this file with `File(...).readText()` and decode it into a list of a class on JVM and JS. Decoding into `List<Map<...>>` is not supported (`JSN004`).

## Kof facts for the game side

These were measured on Kof 0.7.0 and 0.8.1 while planning. Check the active version with `kof version`.

- **JSON decoding into a class is loose.** Depending on the version and target, it accepts `"10"` or `true` as an `Int`, and on the JVM it needs a constructor without parameters. Decoding into `Map<String, Object>` keeps the real value, and `value instanceof String` tells `"10"` from `10`. `instanceof Int` does not compile, and JS cannot tell `10.0` from `10`.
- **KofMut refuses `record`** and reports it as a limitation, which fails the check. Use classes.

## Behavior on the result screen

With the ranking on, the list and the form appear below the main action button once the count is complete, including when the player skips the count.

| Situation | Text |
| --- | --- |
| Heading | `Ranking` |
| List being loaded | `Carregando...` |
| Empty list | `Nenhuma pontuação ainda.` |
| List failed | `Não foi possível carregar o ranking.` |
| Entry | `1. ANA 3300` |
| Name field and button | `Seu nome`, `Enviar pontuação` |
| Invalid name | `Informe um nome de 1 a 8 caracteres.` |
| Sending | `Enviando...` |
| Sent | `Pontuação enviada.` |
| Sending failed | `Não foi possível enviar. Tente de novo.` |

- Each result MUST load the list once, when the ranking appears. A failed load MUST NOT prevent sending.
- The score sent MUST be the final score of that match. A score of zero shows the list without the field and button.
- An invalid name MUST show its message without making a request.
- While a request is in progress, another press MUST NOT send again. After success, the field and button disappear and the returned list replaces the old one. After failure, the typed name remains and the player may retry.
- Any failed request or unusable response MUST show the failure text and leave the game working. There is no automatic retry.
- Returning to the menu MUST work at any moment. A response that arrives after leaving a result MUST NOT change the screen or a later result.
- Names MUST be shown as plain text.
- Keys typed in the field MUST edit the name only: `1`, Space, Enter and arrows MUST NOT fire, confirm, navigate or leave the result. Enter in the field sends nothing.
- Existing result confirmations MUST keep working outside the field, with the same held-key protection.
- At viewport widths 320 and 1200 there MUST be no overlap or horizontal scroll.

## Ranking option in the menu

With the ranking on:

- The main menu MUST have a third option, `Ranking`, below `Controles`, with the same spacing, touch area and selector as the other two. `Novo Jogo` stays selected at the start, and Up and Down stop at the first and third options. The pause menu does not change.
- The option MUST open by touch, click or confirmation, as `Controles` does, and show a ranking screen with the heading, the list and the main action button `Voltar`. It has no name field and sends nothing.
- Each opening MUST load the list once, using the loading, empty and failure texts above.
- `Voltar`, or Enter under the existing focus rules, MUST return to the menu with `Ranking` still selected. Held keys MUST NOT confirm twice. As on `Controles`, the directional pad and Especial are hidden and the credits do not play again.
- Returning MUST work while the list loads. A response that arrives after leaving MUST NOT change the screen or a later ranking.
- The ranking is hidden on every screen other than this one and the completed result.
- The screen MUST have no overlap or horizontal scroll at widths 320 and 1200.

With the ranking off, the menu keeps exactly its two options.

## Game boundaries

- The game MUST be written in Kof and use existing Kof capabilities, with no handwritten JavaScript or edited build output.
- The match and menu rules MUST NOT know about the network. Deciding what the ranking shows MUST be testable on JVM and JS without a server.
- The address of the ranking MUST be defined in one place, so the later phase can change it.

A throwaway browser probe showed that Kof can post an entry, decode the list, and catch a 400, a 404, a 500 and an aborted request. It also showed that a button handler cannot wait for a response directly (`CONC003-JS-01`): the wait must run inside `spawn { }`.

## Checks

- `npm run check` MUST run, for the Worker:
  - `tsc --noEmit`;
  - its tests with Vitest inside `workerd`, through `@cloudflare/vitest-plugin` (Cloudflare renamed its Vitest pool package to this one; the old package is frozen and receives no updates);
  - StrykerJS mutation testing, with no surviving mutant in the Worker's code.
- The Worker's dependencies are installed by `npm ci` in its own directory.
- A CI job MUST run the Worker's `tsc` and tests on every pull request, on the same pinned `actions/setup-node` with Node 24 that the other jobs use. StrykerJS stays out of CI, as KofMut does.
- Not yet verified: whether StrykerJS works with the Vitest pool for `workerd`. Delivery 1 MUST verify it first, and stop and report if it does not.

## Acceptance

1. **Off:** a normal build completes a match with two menu options, no ranking element and no request to `/ranking`. Existing browser journeys pass unchanged.
2. **Publication:** an automated check fails if the Pages build would have the ranking on.
3. **Send:** with an empty database, finish with 3300 points, type `ANA`, send. The list shows `1. ANA 3300` and the database holds that entry. After restarting the local command, the next result still lists it.
4. **Order and limit:** with eleven stored entries, two of them tied, the list shows the ten best and the earlier tied entry first.
5. **Name:** empty, only spaces, and 9 characters are refused without a request; 8 characters and `José` are accepted; `<b>X</b` appears literally.
6. **Worker rules:** posting an invalid name, score 0, 1000000, 1.5 or `"10"`, or invalid JSON returns 400 and stores nothing. Every case of the shared validation file gives its expected outcome.
7. **Failure and retry:** with the Worker failing, sending shows the failure text and keeps the name; when it recovers, pressing again stores exactly one entry.
8. **Repeat and late response:** two quick presses store one entry. A delayed response that arrives after returning to the menu changes nothing on screen or in the next result.
9. **Keyboard:** typing `1`, Space, Enter and arrows in the field leaves the result on screen; Enter outside it still returns to the menu.
10. **Zero:** a score of zero shows the list without a field or button.
11. **Simultaneous posts:** several posts sent at the same time are all stored.
12. **CORS:** a request from `http://127.0.0.1:8766` gets the allow header; a request from another origin does not; `OPTIONS` answers 204.
13. **Menu:** Down twice and confirm opens the ranking, which lists the stored entries without a name field; `Voltar` returns with `Ranking` selected. A third Down changes nothing. Touch on the option opens it directly. A failed load shows its text and `Voltar` still works.
14. **Layout:** on both screens, widths 320 and 1200 show no overlap or horizontal scroll, with ten entries of eight wide letters (`WWWWWWWW`) and score 999999.

Validation: `npm run check:task` passes, with the game's ranking rules tested on JVM and JS, the Worker tested inside `workerd`, and the screens in a real browser.

## Later phase

Deploying the Worker needs its own specification, covering:

- the Cloudflare account and the deploy from this repository;
- allowing the Pages origin in CORS;
- the free plan limits: 100,000 requests a day and 10 ms of CPU per request for Workers, and 100,000 rows written a day for D1;
- abuse and removal of scores.

Verifying a score by replaying the match from its seed and commands is a possibility that has not been tested.
