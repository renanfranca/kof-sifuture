<a id="ci-e-publicação"></a>

# CI and publishing

[English](ci-e-publicacao.md) | [Português (Brasil) — pt-BR](ci-e-publicacao.pt_BR.md)

**CI** means continuous integration: automated checks applied to incoming
changes. Publishing delivers the site approved by the workflow.

[Back to the project overview](../README.md) ·
[Local development](desenvolvimento.md) ·
[How to play](jogar.md)

This guide covers distribution, checks, site builds, and recovery when a step
fails. Follow runs in GitHub through the [configured workflow](https://github.com/renanfranca/kof-sifuture/actions/workflows/kof-ci-and-pages.yml).

<a id="revisão-e-artefatos"></a>

## Revisions and artifacts

A **revision** is a repository state identified by its commit. A **SHA** is
the full commit identifier used in the records below. An **artifact** is a set
of files saved by a run for another step to consume or to reproduce delivery.
A **job** is one step in the GitHub Actions workflow. A **workflow** describes
the process; dependencies between jobs determine which results must pass
before the next step.

## Checks

A **check** is the visible result of verifying a revision. In this workflow,
rules tests have one check for JVM and another for JS.

The [Kof CI and GitHub Pages workflow](../.github/workflows/kof-ci-and-pages.yml)
runs for every **PR targeting `main`** and every **push to `main`**, including
changes only to documentation or assets. The **Kof tests (jvm)** and **Kof
tests (js)** checks separately run the full command
`node scripts/kof-tests.mjs --target ALVO`. The matrix uses
`fail-fast: false`: failure on one target does not cancel the other, and blocks
the build and publishing. Recursive discovery includes new nested suites.
They run through Node.js 24 installed by `actions/setup-node` pinned by SHA.

The **Ranking Worker** check uses the same pinned Node.js 24. Inside
`ranking-worker/` it installs the Worker's own dependencies with `npm ci`, checks
its types and runs its tests inside `workerd`, the runtime Cloudflare uses. It
needs no Kof distribution. The published game uses the Worker, so a failure here
stops the publication of both; the build itself does not wait for it. Its
mutation runs only in the local gate.

This CI does not run the tooling tests or the browser journeys, and installs
neither Playwright nor browsers.
The Pages build uses the same pinned Node.js 24.

JS tests use the embedded engine, according to the [Kof target training](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/reference/targets.md#L135):

> ES Modules 2022+ via embedded GraalJS (KofJsRunner) — no Node.js

[Learn Kof's testing chapter](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/23-testing.md#L42)
records:

> Each test runs **in isolation** (one failing does not interrupt the others).

That rule applies to cases within one Kof invocation. The workflow matrix also
keeps JVM and JS independent. Neither proves that the published browser UI
works.

<a id="uma-distribuição-por-resolução"></a>

## One distribution per resolution

[`scripts/kof_ci.sh`](../scripts/kof_ci.sh) is a Bash helper with three
operations. It requires Bash, authenticated `gh`, `jq`, `curl`, `sha256sum`,
and `tar`.

- `resolve BUNDLE SHA [VERSION_FILE]`: reads the pinned version from [`.kof-version`](../.kof-version) (or the optional `VERSION_FILE` / `KOF_VERSION_FILE`), scans all pages of releases of `KofLang/Kof4j`, excludes `draft: true`, queries the assets only of a release that lists the expected archive, and selects the unique official Linux x86_64 archive matching that exact version. A `prerelease: true` release is accepted only when its exact version is explicitly pinned. It requires its `SHA256SUMS`, exactly one valid entry for the file name, the correct digest, and a tag resolved to a commit, including annotated tags. Missing, invalid, or ambiguous metadata stops the run without falling back to another compiler.
- `install BUNDLE DIRETORIO SHA`: validates the SiFuture revision in the manifest, rechecks the checksum and digest, extracts into a new directory, and validates `VERSION`, `kof version`, and the embedded JVM. In Actions it writes `KOF` to `GITHUB_ENV`; locally it returns JSON with the launcher path.
- `check-main OWNER/REPOSITORY SHA`: queries the current `main` commit and returns `fresh: true` or `false`. A superseded SHA produces an explicit diagnostic and skips publishing. API failures or invalid responses return an error; they never authorize deployment.

The distribution is complete, according to the [installation training](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/training/distribution/install.md#L13):

> The official package contains: compiler, CLI, runtime, stdlib, tooling, editor
> support, embedded OpenJDK and documentation.

CI therefore installs the official package and requires its embedded JVM,
using its launcher through `KOF`. It does not use a standalone JAR, a build of
the Kof checkout, or a compiler cache. The producer job transfers the original
file, `SHA256SUMS`, and `manifest.json` in `kof-RUN_ID-TENTATIVA`. Tests and the
build download the name supplied by that producer's output; they do not query
releases again.

The manifest, logs, and summaries record the version, release and tag, full
Kof commit, file ID/name/URL, verified SHA-256, and full SiFuture SHA. All
checkouts explicitly use `github.sha`; on a PR, that is the merge revision
tested by the event. Logs for each target and the build are available in their
jobs and separate artifacts, retained for 30 days.

<a id="atualização-do-site"></a>

## Site updates

The official site is **[Play SiFuture](https://renanfranca.github.io/kof-sifuture/)**.
Each merge into `main` starts the workflow. When tests, build, and publishing
succeed for the current revision, it updates this same address. The URL stays
the same; its content is updated.

A merge creates a push to `main`, which the workflow watches. The
[build](../.github/workflows/kof-ci-and-pages.yml#L118) requires passing tests:

```yaml
  build-pages:
    name: Build complete Pages site
    if: ${{ github.event_name == 'push' && github.ref == 'refs/heads/main' }}
    needs: [resolve-kof, test]
```

`needs` makes the build wait for the distribution and both test targets. The
[publishing job](../.github/workflows/kof-ci-and-pages.yml#L222) depends on
the build and on the [publication of the ranking](#ranking-publication):

```yaml
  deploy-pages:
    name: Publish current main
    if: ${{ github.event_name == 'push' && github.ref == 'refs/heads/main' }}
    needs: [build-pages, deploy-ranking]
```

Before publishing, [check-main](../scripts/kof_ci.sh#L185) compares the revision:

```bash
if [[ "$current" == "$tested_sha" ]]; then
    fresh=true
    printf 'Current main: %s; publication eligible\n' "$tested_sha" >&2
else
    printf 'Superseded: tested %s; current main %s; publication skipped\n' "$tested_sha" "$current" >&2
fi
```

Only `fresh=true` authorizes deployment. If another commit has advanced
`main`, the superseded run skips publishing. A merge starts the workflow, but
it does not promise that every intermediate revision will replace the site.

<a id="ranking-publication"></a>

### Ranking publication

The **Publish the Ranking Worker** job runs before the game is published, after
the tests, the Worker's checks and the game build pass. It applies the pending
migrations to the online D1 database and then deploys the Worker with the
`production` configuration of [wrangler.toml](../ranking-worker/wrangler.toml).
If either step fails, the game is not published and the current site stays. The
job uses the same `check-main` rule, so an older revision never replaces a newer
Worker. The Worker is already updated when the game starts to publish: a change
to the Worker must keep working with the game that is still on the site.

The game build receives `--ranking --ranking-address` with the Worker's public
address. To turn the ranking off on the site, remove both options.

The job runs in the `cloudflare-ranking` environment, which accepts only `main`.
It holds the secret `CLOUDFLARE_API_TOKEN`, a key limited to one account with
permission to edit Workers and D1, and the variable `CLOUDFLARE_ACCOUNT_ID`.
Only the two publishing steps receive the key.

Before the first publication, enable **Settings → Pages → Source: GitHub
Actions**. The workflow uses `actions/configure-pages` with `enablement: false`:
if Pages is disabled, deployment fails and must be fixed in repository
settings. The official address is
[https://renanfranca.github.io/kof-sifuture/](https://renanfranca.github.io/kof-sifuture/).

Only a push to `main`, after both checks pass, runs the existing build in a
new, empty directory. `actions/upload-pages-artifact` receives the entire
output root: HTML, modules, runtimes, and assets keep their relative paths.
There is no extra `kof-sifuture` directory inside the package; `/kof-sifuture/`
is part of the Pages URL. [Learn Kof JS](https://github.com/KofLang/Kof4j/blob/317d9f6b1c3e27032cc955a05f859f6c627d9338/learn/37-kofjs.md#L54)
describes this model:

> `kof build --target=js` generates `index.html` + modules: serve the
> folder as a static web application (any HTTP server).

Common jobs have only `contents: read`. Only deployment gets `pages: write`
and `id-token: write`, enters the `github-pages` environment, and exposes the
published URL. PRs do not enter this environment or produce a Pages artifact.

The full deployment keeps the fixed concurrency group `kof-sifuture-pages`,
with `cancel-in-progress: false` and `queue: max`. Within that group,
`check-main` compares the built SHA with current `main` immediately before
`actions/deploy-pages`. GitHub's [concurrency documentation](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)
explains that the queue follows arrival at exclusivity, which may differ from
commit order. Thus, an older build that finishes later or is rerun skips
publishing. If `main` advances during a deploy already in progress, the
exclusive run continues until it finishes; the newer publication waits and
the old one cannot overwrite it at the end.

<a id="diagnóstico-reprodução-e-reexecução"></a>

## Diagnosis, reproduction, and reruns

First consult **Resolve verified Kof** for API, selection, tag, and integrity
errors; then the target check for installation/tests, **Build complete Pages
site** for the build and artifact, and **Publish current main** for Pages,
freshness, and deployment. Failures before deployment preserve the existing
site. Deployment failures remain visible and are not recorded as successful
publication.

<a id="reproduzir-uma-distribuição"></a>

### Reproduce a distribution

To reproduce the exact selected distribution, download the `kof-...` artifact
named by the producer job, extract its contents to a directory, and use the
manifest SHA:

```bash
bundle=/caminho/para/bundle
sha=$(jq -r .sifuture_sha "$bundle/manifest.json")
scratch=$(mktemp -d)
installation=$(bash scripts/kof_ci.sh install "$bundle" "$scratch/installation" "$sha")
export KOF=$(jq -r .kof <<< "$installation")
node scripts/kof-tests.mjs --target jvm
node scripts/kof-tests.mjs --target js
node scripts/kof-project.ts build --output "$scratch/site"
```

Run these commands in a checkout of the same SHA. Alternatively, pass
`--kof "$KOF"` to the existing commands. To resolve a new distribution
locally, run `bash scripts/kof_ci.sh resolve "$scratch/bundle" "$(git rev-parse HEAD)"`;
the destination must not already exist. Local resolution also requires
authenticated GitHub read access.

<a id="reexecutar-jobs"></a>

### Rerun jobs

**Re-run failed jobs** reuses outputs from successful producers, including the
original bundle or Pages package name; the consumer does not calculate a name
from its new attempt. **Re-run all jobs** performs a new resolution and repeats
tests and build with it. If artifacts have expired, rerun all jobs; do not
manually replace the compiler. Rerunning an old deployment does not restore
an old site: `main` still has to be updated.

<a id="verificações-locais-de-infraestrutura"></a>

### Local infrastructure checks

Local publishing-infrastructure checks live in [`tests/ci-contract.sh`](../tests/ci-contract.sh),
with JSON fixtures and Bash executables for APIs and downloads. `npm run check`
runs them when the workflow, a script or their own files changed; `bash tests/ci-contract.sh` runs them
at any time and needs `npm install` and `jq`. They are not part of the workflow. The [validation record](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/kof-ci-and-pages.md)
distinguishes local simulations, real compiler runs, and production gaps.

Acceptance of a published revision must identify the run, SHA, and browser,
and check loading, modules/runtimes, sprites, start, movement, pause/resume,
and return. Record automation and manual acceptance separately, in the pull
request description. The earlier results listed below belong to the revisions
named; they do not automatically validate a later publication.

<a id="evidência-da-revisão-publicada"></a>

## Published revision evidence

Earlier publications have acceptance records preserved in the tag
`agent-records-2026-12`: the [initial CI record](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/kof-ci-and-pages.md)
(first publication, 2026-10-03), the [boss record](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/boss-pages-publication.md)
(2026-10-06), the [credits record](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/controls-guide.md) (2026-10-08), and the
[controls record](https://github.com/renanfranca/kof-sifuture/blob/agent-records-2026-12/.agent/validation/sifuture-controls.md). In the last one,
[workflow run 37949665153](https://github.com/renanfranca/kof-sifuture/actions/runs/37949665153) published
`5609febbc76cc2dd5d0f52c90349dae3ef1f5057` on 2026-10-09 and the published
site matched the CI artifact in all 113 files. Each record belongs to its
revision and keeps its own gaps.

Each kind of evidence has limits. CI JS tests use the embedded engine; they do
not open a browser. An HTTP 200 or file comparison does not prove interaction.
A public automated journey does not replace human visual approval, nor
acceptance on a physical Android device.
