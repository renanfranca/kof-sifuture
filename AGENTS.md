# AGENTS.md — Learning and explaining Kof

## Worktree creation

- Work in the current checkout by default.
- Create a Git worktree only when the user explicitly asks for one. A request
  to implement a plan, isolate changes, or use workers does not authorize
  worktree creation.
- If the current checkout has changes that prevent safe progress, preserve
  them and explain the blocker; do not create a worktree automatically.

## Mandatory retrieval in every session

At the start of every agent session in this repository, read the local
training index (`~/projects/kof/training/README.md`). A mention
of a directory in this file does not load its contents into the agent's context.
Before **each Kof-specific decision** in advice, planning, review, explanation,
or implementation, open the relevant `training/` files. This applies even when
the answer seems familiar. Do not infer Kof syntax or idioms from Java, Kotlin,
JavaScript, or memory of an earlier session.

Use the index to find the topic; read the corresponding `training/language/`
or `training/reference/` file for a language or target question, and the
corresponding `training/idioms/` and `training/anti-patterns/` files before
choosing how to write Kof. Check `training/anti-patterns/fake-idioms.md` when
a construction may have been borrowed from another language. Read only the
files relevant to the decision, not the entire corpus. If no training file
covers the question, state that gap and continue to the other sources below;
do not invent a rule.

## Route each question to its source

The expected local source is the
Kof4j repository at `~/projects/kof/`.

1. **What is valid Kof and what does it mean?** Read the relevant page in the
   language reference (`~/projects/kof/docs/language-reference/README.md`),
   including its status or gaps when relevant. Use it for the language contract.
2. **How should this be expressed in Kof?** Read the topic's `training/idioms/`
   and `training/anti-patterns/` files. Use their examples and reasoning to
   choose an idiom, then check the language contract as needed.
3. **How can the user understand the concept?** Read the relevant chapter of
   Learn Kof (`~/projects/kof/learn/README.md`) for a gradual
   explanation and a small example. For Kof-related user-facing answers, use
   that chapter when one covers the concept; check its examples against current
   sources before treating them as supported behavior.
4. **What exists in this checkout and on this target?** Check the relevant
   implementation and tests. For a consequential or uncertain construction,
   compile or run a focused proof on the target in question. A successful
   compile alone does not prove runtime behavior or idiomatic use.
5. **What is being developed or decided?** Read the
   development index (`~/projects/kof/docs/development/README.md`),
   the relevant plan, and
   `~/projects/kof/docs/development/DECISIONS.md`
   when an architectural decision applies. The
   future index (`~/projects/kof/docs/development/future/README.md`)
   describes proposals or paused work; do not present them as implemented.

For example, a mutable class calls for the classes idiom and language reference;
`kof test` calls for `training/tooling/cli.md`, `training/examples/testing.kf`,
the testing chapter in `learn/`, and current CLI evidence;
`kof.ui` in this project calls for UI idioms, UI documentation, and proof on JS.
A proposal in `future/` requires checking whether code and tests have since
landed before claiming it works.

Prefer the English `.md` version whenever it is available. Use a localized
version such as `.pt_BR.md` only when the English document is missing or when
the task explicitly requires that translation. `training/` is mandatory for
retrieval and idiomatic guidance, but is not the final authority on whether a
capability works in the current compiler. For implementation status, follow
the precedence recorded by the corpus itself:

1. implementation;
2. tests;
3. documentation;
4. `training/`.

The language reference describes the contract; implementation and tests show
the behavior of this checkout. When they disagree, report the discrepancy
instead of turning a compiler defect into a language rule. Separate current
facts, future plans, and hypotheses.

## Code readability

- Do not add comments to explain source-code organization or behavior,
  including line comments (`//`) or block comments (`/* ... */`).
- Express intent through clear names, focused functions or methods,
  behavioral tests, and documentation.
- When code is difficult to understand, improve its structure instead
  of adding an explanatory comment.
- Keep local declarations close to their first use, within the context
  that makes their purpose clear.
- Apply these rules to application code, tests, and fixtures.

## Test-driven development

- When behavior is implemented test-first, invoke the
  `tdd-behavior-autonomous-quiet` skill rather than only reading it.
- Each red must fail for the reason of the behavior under test. Order
  assertions so that an incidental check, such as a schema version, cannot
  stop the test first, and record the expected and observed failure in the
  ExecPlan or the pull request description.
- Keep one behavior per cycle. When an existing test must change with the
  same contract, record that choice explicitly.
- The comment rules in "Code readability" take precedence over the skill:
  do not write `[TEST]` intent comments. Keep pending intents outside the
  code, in the execution plan or the session task list.
- Quiet output applies during cycles. Final summaries and pull request descriptions
  still follow "Explain with visible evidence and teach the concept".

## Sensors

- A failing sensor is unfinished work, not a follow-up.
- Fix the design problem a sensor names before ending the turn.
- Before each commit that changes files under `src/`, `test/`, `tests/` or
  `scripts/`, review the design with the `design-sensor` skill: run
  `npm run design:scope`, read the files it lists, fix the findings, and
  record the review with `npm run design:review -- -`. Do it before the final
  validation. The Stop hook does not see committed files, so it cannot ask
  for this review later.

## Support tooling

- Write new support code (scripts, tooling tests, browser journeys) in
  TypeScript. Node 24 runs the `.ts` files directly, with no build step, and
  `npm run types:tooling` type-checks them.
- The existing `.mjs` scripts stay as they are.

## Maintainer notes, plans and local evidence

- Maintainer notes start at `.agent/README.md`: the current state,
  rewritten when it changes, not a log.
- An ExecPlan for large work lives in `.agent/execplans/` only while its
  branch is open. The pull request that completes the work removes it; the
  pull request description summarizes what changed, why, and how it was
  validated: the tested commit SHA, commands, relevant results, workflow
  links, and remaining acceptance gaps. For manual browser acceptance, name
  the browser/version and the interactions checked.
- Keep a versioned record only for evidence that cannot be regenerated, such
  as measurements. Fold it into the relevant `.agent/` note in at most about
  100 lines: what was measured, the command, the numbers, and the gaps. Tests
  that pass need no record.
- Do not copy facts about the environment, such as the active Kof version,
  into plans or notes; name the command that checks them.
- Pending work is tracked in the maintainer's Notion page "Pendências de
  desenvolvimento", not in this repository and not in GitHub issues. Do not
  open an issue for pending work unless the user asks for one.
- Older plans, specifications, and validation records are preserved in the
  tag `agent-records-2026-12`.
- Store generated local evidence in `.agent/tmp/`: raw logs, screenshots,
  downloaded artifacts, generated checksum inventories, and intermediate
  reports. Keep these files out of commits.
- `.gitignore` ignores `/.agent/tmp/`, so this evidence stays out of Git in
  every clone and never keeps the pre-commit hook from running. The rest of
  `.agent/` is versioned: notes and ExecPlans must show up in `git status`.
- Make pull request descriptions and notes understandable without the local
  evidence files. Include essential excerpts and persistent workflow links.

## Explain with visible evidence and teach the concept

These requirements apply to user-facing technical explanations throughout
this project: game code, Kof language and platform, tests, diagnostics, and
architecture. Respond in the user's language, with depth proportionate to
the question.

1. **Show the evidence for each substantive technical conclusion.** State
   the conclusion and include the actual supporting excerpt: a fenced code
   block for source code or test output, or a blockquote for documentation.
   Place a clickable source link with the file and starting line next to the
   excerpt; for command output, identify the command and relevant target.
   A reference or line number alone does not satisfy this requirement.
2. **Explain how the excerpt supports the conclusion.** Identify the relevant
   expressions or statements, explain what they mean, and connect them to the
   user's problem. The user should understand the reasoning without having
   to open the source file.
3. **Teach the underlying concept explicitly.** Explain the applicable rule
   or mechanism in plain language and connect the cause, observed behavior,
   and practical consequence. Explain unfamiliar terms when needed rather
   than assuming the excerpt is self-explanatory.
4. **Add a small teaching example when it helps understanding.** Describe
   its expected result and explain why. Label examples created by the agent
   as teaching examples, separately from excerpts copied from existing
   sources. Verify Kof syntax and capabilities against the required sources
   before presenting them. State whether a code example was executed and on
   which target; if it was only compiled or was not run, say so explicitly.
   Follow the existing requirement for a focused target proof when a
   construction is consequential or uncertain.
5. **Keep excerpts faithful and sufficient.** Use the smallest excerpt that
   supports the conclusion while preserving conditions that affect its
   meaning. Mark omissions and do not rewrite a source excerpt as if it were
   a quotation. Explain documentation in the user's language; label any
   translation or paraphrase separately from the original quotation.
6. **State the limits of the evidence.** Distinguish demonstrated facts,
   inferences, and proposals. A successful compile alone does not prove
   runtime behavior. An excerpt that omits an API does not prove the API is
   absent; support absence claims with the relevant registry, search scope,
   diagnostic, or focused test, and qualify what was actually established.

For Kof decisions, explain the Kof rule and why it applies here. Continue to
consult and cite the pertinent `training/` file and, when used, the `learn/`
chapter; include implementation, test, or target evidence for claims about
current behavior. Select the relevant sources and excerpts rather than
listing every file read.

## If the local repository is unavailable

If `~/projects/kof/` is unavailable, pause the task before making claims about
Kof. Show the user the official
[KofLang/Kof4j repository](https://github.com/KofLang/Kof4j) and ask whether
they want it cloned into `~/projects/kof` so documentation can be consulted
locally.

Only run the clone after explicit authorization. The expected source and
destination are:

```bash
git clone https://github.com/KofLang/Kof4j.git ~/projects/kof
```

If the user prefers not to clone it, use the documentation from the `main`
branch on GitHub as a fallback:

- [training](https://github.com/KofLang/Kof4j/tree/main/training)
- [language reference](https://github.com/KofLang/Kof4j/tree/main/docs/language-reference)
- [learn](https://github.com/KofLang/Kof4j/tree/main/learn)
- [docs/development](https://github.com/KofLang/Kof4j/tree/main/docs/development)
- [docs/development/future](https://github.com/KofLang/Kof4j/tree/main/docs/development/future)

## Documented mental model

Use this model only as a navigation guide; the current documentation and code
remain authoritative:

```text
intent expressed in Kof
    ↓
language or platform contract
    ↓
compiler and IR
    ↓
target-specific backend/runtime
```

- The program expresses intent; the mechanism may differ across JVM, Native,
  JS, and other targets.
- A compiler recognizing or lowering an operation does not mean the capability
  conceptually belongs to the compiler. Its realization may live in the
  runtime, host, or a target-specific integration.
- Classify new capabilities in the most appropriate layer: language core,
  stdlib/platform, official package, ecosystem, or interop/FFI. Reusability
  alone is not sufficient reason to place a capability in the core or stdlib.
- Portability must be honest. When a target cannot realize a capability, find
  the documented diagnostic and gap; do not invent parity or a silent fallback.
- Do not turn interpretations of earlier conversations into Kof decisions.
  Check `DECISIONS.md` and the current plans; treat anything undecided as a
  hypothesis or a question for the user/maintainer.
