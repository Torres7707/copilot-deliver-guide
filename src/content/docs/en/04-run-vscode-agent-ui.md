---
title: "Run: VS Code Agent UI"
description: "Run an interactive delivery in VS Code with the deliver custom agent: Stage 0 clarifications, the outer and inner red-green loops, gate receipts, evidence checks, and the verifier handoff."
order: 4
chapter: vscode-agent-ui
---

# Run: VS Code Agent UI

This mode runs the full pipeline inside VS Code Chat with the `deliver` custom agent. You choose models in the VS Code UI, so this mode does not need model settings in `.copilot-deliver.json`. In exchange, you stay in the loop for Stage 0 questions and the final verifier handoff.

Commands in this chapter are written as bare `copilot-deliver`, assuming the CLI is available on your `PATH` or through a project script alias. See [Quickstart](/copilot-deliver-guide/en/02-quickstart/) for `npx` prefixes, installation options, and experience-based time estimates.

## Before you start

You need:

- `copilot-deliver init` already run in the project — see [Quickstart](/copilot-deliver-guide/en/02-quickstart/). For a first delivery in a standard project, have a human review and commit the `init` assets, `.copilot-deliver.json`, and the spec to the trusted baseline before starting (see the first-time note in Stage 2).
- A feature spec under `docs/specs/` — see [Write a Spec](/copilot-deliver-guide/en/03-write-a-spec/). This chapter uses `docs/specs/order-export.md` throughout.
- VS Code with GitHub Copilot Chat and custom agents enabled.

If you are using the demo repository, `docs/specs/order-export.md` already exists. Do not overwrite or edit it during delivery: it is the frozen input, and the pipeline treats specs as protected files. The demo also ships an optional `grill-spec` skill for turning a request into a confirmed spec before `/deliver`; it is not part of standard `init`. If your spec is already approved, go straight to delivery — Stage 0 still checks the spec and contract.

### Which piece does what

The optional interview comes first if you need it; the table below shows the four built-in skills, the demo-only skill, and the two agents.

| Piece | Source | Stage | Output |
| --- | --- | --- | --- |
| `deliver` skill | `init` built-in | Whole run via `/deliver` | Stage 0–3 workflow instructions in the VS Code skills runtime |
| `deliver-spec-seams` skill | `init` built-in | Stage 0 | Spec seams, blindspot pass, and a structured verdict: `clear`, `needs_clarification`, or `contract_conflict` |
| `deliver-implement-guard` skill | `init` built-in | Stage 1–2 | Failing acceptance tests, inner red-green implementation loop, gate rules, circuit breaker |
| `deliver-pr-verifier` skill | `init` built-in | Stage 3 verification | Read-only verification checklist, `AC ↔ Test ↔ Screenshot ↔ Status`, findings |
| `grill-spec` skill | demo only, optional | Before `/deliver` | Confirmed spec draft for `docs/specs/` |
| `deliver` custom agent | `init` built-in | Orchestrator | Runs Stage 0–3 in normal interactive mode and stops at `Pending read-only verifier` |
| `deliver-verifier` custom agent | `init` built-in | Stage 3 verifier | Fresh read-only verification on a different model |

The same-named `deliver` skill and `deliver` agent are different things: the skill is the `/deliver` instruction set, while the custom agent is the orchestrator you select in Chat to get native handoff buttons. See [Quickstart](/copilot-deliver-guide/en/02-quickstart/) for the full asset inventory.

### Standard init vs demo repository

Both follow the same Stage 0–3 flow and target copilot-deliver v0.1.2; the demo customizes a few assets:

| Topic | Standard project after `init` | Demo repository |
| --- | --- | --- |
| Skills | The four built-in skills above | The same four plus the optional `grill-spec` skill |
| `/deliver` with no argument | Asks for the spec path before writing code | Defaults to `docs/specs/order-export.md` unless you name another spec |
| Stage 2 audit entry point | `copilot-deliver audit` | `node scripts/audit-gate.mjs` (the one official audit; do not stack a second audit) |
| Evidence check after commit | `copilot-deliver evidence --check --spec docs/specs/order-export.md` | `pnpm exec copilot-deliver evidence --check --spec docs/specs/order-export.md`, plus `node scripts/verify-evidence.mjs --json` |
| CLI installation | Per [Quickstart](/copilot-deliver-guide/en/02-quickstart/) | Pinned git devDependency (v0.1.2), built during `pnpm install` |

If your CLI is older than v0.1.2, check `copilot-deliver --version` and `--help` before copying the flags below.

## Step 1: Open the project and grant Workspace Trust

Open the project folder in VS Code. If VS Code asks whether you trust the folder's authors, grant **Workspace Trust** only when you trust where the repository came from. The delivery hooks execute local scripts from the repository, and an untrusted workspace prevents them from running normally.

Start VS Code from a shell (`code .`) if hooks report that `node` cannot be found; GUI launchers sometimes do not inherit your shell `PATH`. `copilot-deliver doctor` warns about this setup.

## Step 2: Select the deliver agent in normal interactive mode

Open Chat, switch to the **`deliver`** custom agent, and use the normal interactive chat mode.

> Do **not** use Autopilot. Autopilot suppresses interactive handoff buttons and `request_agent_handoff`, and typing `/deliver` inside generic Autopilot does not switch to the `deliver` custom agent.

## Step 3: Enable handoffs and start a fresh chat

Native handoff buttons require the VS Code setting:

```json
{
  "chat.agentHost.handoffs.enabled": true
}
```

If you change this setting, open a **new chat session** afterwards so the updated setting takes effect.

## Step 4: Start the delivery and create a branch from current HEAD

With the `deliver` agent selected, enter the explicit spec path:

```text
/deliver docs/specs/order-export.md
```

An explicit path is the clearest option. In a standard project, `/deliver` without an argument asks you for the spec path before writing code; in the demo it defaults to `docs/specs/order-export.md`. Either way, do not overwrite an existing demo spec.

If you are still on `main` when delivery starts, create the delivery branch from the current `HEAD`:

```sh
git switch -c feat/order-export
# or: git checkout -b feat/order-export
```

The hook only allows creating a new branch from the current `HEAD`. Do not pass a start point, switch to an existing branch with this command, or use force/reset flags — those are blocked on purpose. Keep all delivery changes on this branch.

## What each stage looks like

| Stage | What the agent does | Observable output | Where it can stop |
| --- | --- | --- | --- |
| Stage 0 — clarification | Maps acceptance criteria, UI states, viewports, and contract; checks blindspots | A structured Stage 0 verdict (`status` is `clear`, `needs_clarification`, or `contract_conflict`) and a Stage 0 receipt at `.copilot-deliver/stages/<runId>-stage-0.json` | Asks you a focused question if a blocking ambiguity exists, or stops on a contract conflict |
| Stage 1 — failing tests | Writes failing acceptance tests for each `AC-n` (Playwright for `ui`, unit tests for `logic`) | Test files plus a Stage 1 receipt at `.copilot-deliver/stages/<runId>-stage-1.json` | Stops if the frozen contract conflicts with the spec |
| Stage 2 — guarded implementation | Implements minimal code slice by slice, then runs the project gates | Gate results and a Stage 2 receipt at `.copilot-deliver/stages/<runId>-stage-2.json`; `BLOCKED.md` and exit code `3` if the circuit breaker trips | Stops on exit code `3` with `BLOCKED.md` |
| Stage 3 — evidence + handoff | Commits, generates and checks the evidence manifest, then reports handoff status | Evidence traceability table plus `Pending read-only verifier` | Stops for the independent verifier handoff |

The agent performs the work. `copilot-deliver checkpoint` does not run tests or write code; it writes the stage receipt to `.copilot-deliver/stages/<runId>-stage-<n>.json`. For `clear`, `done`, and `needs_clarification`, it only updates an existing state file and may not create `.copilot-deliver/state/<runId>.json`; `failed` and `contract_conflict` checkpoints create or update that file, recording error fingerprints, and `failed` attempts also increment repair rounds.

## Stage 0: Clarifications and structured questions

Stage 0 reads the spec, maps ACs, UI states, viewports, frozen contract, and out-of-scope boundaries, then runs a blindspot pass. Pick a short run ID (for example `order-export-20270101`) and reuse it for every stage. The `clear`, `needs_clarification`, and `contract_conflict` checkpoints in this chapter are alternative cases to understand, not commands to run one after another. If there is no blocking ambiguity, record `clear`:

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 0 \
  --status clear \
  --summary "AC-1 to AC-4, UI states and frozen GET /api/orders contract are clear" \
  --spec docs/specs/order-export.md
```

When a decision is missing, record `needs_clarification` with `--questions-json`. The value must be a JSON **array** of question objects — not the whole verdict object. Each question has `id`, `question`, `options` (each with `label` and `value`, plus optional `recommended: true`), and optional `reason`.

### Assumed 403 scenario (teaching example)

Assume a spec mentions a 401 redirect but never says how the page handles a 403 from the list endpoint. This is a **hypothetical omission** for teaching Stage 0, not a gap in the demo's current `docs/specs/order-export.md` — that spec already says the summary bar and export control are not rendered in the 403 state. The client calls the existing frozen `GET /api/orders`; CSV export is generated client-side, so there is no separate export API. A 403 comes from `GET /api/orders`.

Mutually exclusive choices:

- **Show an error state and omit the summary bar and export control** (`error-only`, recommended). The user gets an accessible permission message with a clear next step, and no aggregate or export action is mounted.
- **Show a zero summary and disable export** (`zero-summary`). The page stays visually familiar, but zero totals imply "no orders" instead of "no permission".
- **Redirect to a forbidden page** (`redirect`). It isolates the state, but loses page context and can loop when the user is already signed in.

Risks to record with the recommendation:

- `error-only`: the user loses the summary and export until access is restored; tests must assert the summary and export control are **not rendered**, not merely disabled.
- `zero-summary`: zero counts misrepresent an authorization failure as empty data.
- `redirect`: redirects are harder to assert in Playwright and can surprise a signed-in user.

Record the question with a valid array; answering the question in chat lets the agent continue:

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 0 \
  --status needs_clarification \
  --summary "Spec omits 403 handling for GET /api/orders" \
  --questions-json '[{"id":"q1","question":"When GET /api/orders returns 403, how should the summary bar and CSV export behave?","options":[{"label":"Show an error state and omit summary and export","value":"error-only","recommended":true},{"label":"Show a zero summary and disable export","value":"zero-summary"},{"label":"Redirect to a forbidden page","value":"redirect"}],"reason":"Assumed omission: only 401 is covered. Do not render summary or export on 403."}]' \
  --spec docs/specs/order-export.md
```

`needs_clarification` may exit with code 0; read the checkpoint status and wait for the answer instead of treating exit code 0 as approval. After the answer resolves the questions, record a new Stage 0 checkpoint with `--status clear` (same run ID); Stage 1 starts only after Stage 0 is `clear`. The agent also includes `blindspots` and `risks` in its Stage 0 verdict. If the spec directly conflicts with the frozen contract, use `contract_conflict` with `--reason`; the Stage 2 example below shows a conflict discovered during implementation.

## Stage 1 and 2: Outer and inner red-green loops

Stage 1 is the **outer red loop**: before changing production code, write failing acceptance tests for every `AC-n`. Run them and confirm each test fails for the right behavioral reason (missing feature behavior), not because of a broken selector, import, or environment. Then record Stage 1:

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 1 \
  --status done \
  --summary "Failing Playwright tests added for AC-1 to AC-4" \
  --spec docs/specs/order-export.md
```

Evidence mode comes from the frozen spec:

- `ui` (default) uses Playwright tests, screenshots, and axe accessibility checks. In the demo, AC-1 through AC-4 of `docs/specs/order-export.md` are all `ui` criteria (no `[logic]` tag), so a delivery of that spec would prove CSV escaping through the UI suite too; the spec is not implemented yet, so it has no tests or evidence yet, and the demo's existing tests and CI verify `orders-console` instead.
- `logic` is declared with `[logic] [sources: src/your-file.ts]` and needs a unit/component test whose full title contains `AC-n`, plus coverage meeting `.copilot-deliver.json` thresholds (defaults: 80% lines, 75% branches). This is for pure logic in your own spec, not a relabel of the demo's existing UI ACs. Never downgrade a `ui` criterion to `logic` to skip screenshots or axe.

Stage 2 is the **inner red-green loop**: take one small slice at a time — one failing test, minimal production code to make it pass, keep the change narrow. Do not batch speculative abstractions or weaken tests. When the slices are in place, run the gates. Use only the block that applies to your project and baseline; do not run both the standard and demo blocks, or the demo will be audited twice.

Before a first delivery in a standard project, have a human review and commit the `init` assets, `.copilot-deliver.json`, and the spec to the trusted baseline.

Standard project (baseline has `.copilot-deliver.json`):

```sh
copilot-deliver verify
copilot-deliver audit
```

First-time window only — baseline lacks `.copilot-deliver.json` while the working tree already has it:

```sh
copilot-deliver audit --bootstrap
copilot-deliver verify
```

Demo repository (use `pnpm exec` for the CLI and the official audit gate; do not stack a second audit):

```sh
pnpm exec copilot-deliver verify
node scripts/audit-gate.mjs
```

`verify` runs the frozen check chain configured for the project (in the demo: generated API drift, typecheck, lint, unit tests, build, and E2E). `audit` checks the diff against the base ref; when auditing `HEAD` it also includes uncommitted changes and untracked files. If the baseline has no `.copilot-deliver.json` while the working tree already has it, plain `copilot-deliver audit` fails with `config-not-at-base-ref` (newly added protected-path files can also be flagged); in that first-time window only, run `copilot-deliver audit --bootstrap` manually, then `verify`. The generated standard `scripts/verify.sh` and CI workflow, and the auto-runner, do not add `--bootstrap` automatically. In the demo, `scripts/audit-gate.mjs` wraps the native audit with `--bootstrap` and uses the upstream severity split: anti-cheat findings are fatal, while governance findings such as `protected-path-modified` on `.github/`, `tests/e2e/`, or `scripts/verify.sh` are reported for CODEOWNERS review and do not block the run. That wrapper applies only to the demo's UI/manual flow and demo CI. Continue when the gate exit code is 0, and do not run `copilot-deliver audit` as a second, differently scoped audit in the demo.

### Same run ID: failure receipt, then success receipt

Record a failed gate attempt against the same run ID using the failure block below. If this checkpoint exits with code 3, stop immediately — do not edit code and do not record success. Both receipts use the same Stage 2 receipt path; a later successful checkpoint replaces the file, while the run state keeps the attempt history:

```sh
# Gates failed, for example AC-2 did not download orders.csv
copilot-deliver checkpoint --run order-export-20270101 --stage 2 \
  --status failed \
  --error "AC-2: Export CSV did not download orders.csv" \
  --spec docs/specs/order-export.md
# Receipt: .copilot-deliver/stages/order-export-20270101-stage-2.json (status=failed)
```

After you fix the cause and re-run `verify` and the audit gate successfully (exit code 0 for both), only then record success with this separate block. Do not record `done` immediately after a failure:

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 2 \
  --status done \
  --summary "AC-1 to AC-4 green; verify and audit passed" \
  --spec docs/specs/order-export.md
# Receipt: .copilot-deliver/stages/order-export-20270101-stage-2.json (status=done)
```

`checkpoint` normalizes the error text into a fingerprint. The same normalized error three times in a row (the default `maxRepairRounds` is 3) or a `contract_conflict` makes it write `BLOCKED.md` at the repository root and exit with `3`. Stop there, read `BLOCKED.md`, and let a human choose the next move; see [Troubleshooting](/copilot-deliver-guide/en/08-troubleshooting/).

If implementation reveals that a frozen contract blocks the feature (for example, export would need a new server endpoint or schema change), record `contract_conflict` with `--reason`:

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 2 \
  --status contract_conflict \
  --reason "Export would require a new server endpoint outside the frozen GET /api/orders contract" \
  --spec docs/specs/order-export.md
```

It also writes `BLOCKED.md` and exits with `3`. Stop and ask a human to approve a contract change or narrow the spec; never edit frozen specs or schemas to get past it.

## Stage 3: Commit, evidence, and verifier handoff

Commit the business code and tests on the delivery branch **before** generating the final evidence, so the manifest binds the real commit SHA. Evidence generation reads report files already on disk and does not prove they came from that commit, so an old report can be bound to a new `HEAD`. After the final commit, re-run the relevant tests (Playwright and, for logic ACs, unit/coverage) to generate fresh reports, then generate and check the manifest. If an automatic flow or hook commits after evidence was generated, regenerate the evidence after the commit and check it again.

Evidence depends on the evidence mode:

- For `ui` ACs, a standard project must configure a Playwright reporter that `evidence` can parse (for example `copilot-deliver/playwright-reporter` with `outputFile: ".copilot-deliver/evidence/playwright-raw.json"`, the default path that `evidence` auto-discovers; otherwise pass `--playwright-report`). Map each test to `AC-n` through its title or `ac` annotations (the demo annotates `ac`, `state`, `route`, and `viewport`), and attach real screenshot files plus an axe report attachment whose name contains `axe` and whose JSON has a `violations` array or `violationCount`. The reporter records those attachments, and evidence generation hashes the screenshot files.
- For `logic` ACs in your own spec, run the unit-test and coverage commands configured under `evidence.unit` in `.copilot-deliver.json`, then generate evidence with the same command; use `--test-report` / `--coverage-report` if the default report locations do not apply.

Generate and check the manifest after the final commit. Use only the block for your project.

Generic / standard project (after the final commit, run your project's E2E command first so the Playwright report is fresh):

```sh
copilot-deliver evidence --spec docs/specs/order-export.md --json
copilot-deliver evidence --check --spec docs/specs/order-export.md
```

Demo repository (after the final commit; invoke the CLI with `pnpm exec`):

```sh
pnpm test:e2e
pnpm exec copilot-deliver evidence --spec docs/specs/order-export.md --json
pnpm exec copilot-deliver evidence --check --spec docs/specs/order-export.md
node scripts/verify-evidence.mjs --json
```

`copilot-deliver evidence` writes `.copilot-deliver/evidence/evidence.json` and a traceability table in `pr-evidence-table.md`. Confirm every acceptance criterion is `VERIFIED`, with `failed: 0` and `unverified: 0`. `evidence --check --spec` requires the spec to be committed at `HEAD` and identical to that committed version; an uncommitted or working-tree-modified spec fails the check. It also re-verifies the manifest commit SHA against `HEAD`, checks that screenshots exist and match their SHA-256 hashes, and re-derives logic evidence from the committed spec; `scripts/verify-evidence.mjs` in the demo also checks the summary's `failed` and `unverified` counts. If a check fails after a fix or a new commit, fix the cause, re-run the tests, commit again, regenerate the evidence, and re-check before handoff.

### Mechanical checks vs UI evidence

`copilot-deliver evidence` marks a `ui` AC `verified` when it has at least one mapped test and none of these failures is recorded: a mapped test that is not `passed`, a referenced screenshot that is missing, a referenced axe artifact that is missing or invalid, or reported axe violations. It does not require a screenshot attachment or an axe source to exist — a passing mapped test with no screenshots and no axe attachment can still be marked `verified`. For UI evidence, `evidence --check --spec` re-hashes only screenshots already listed in the manifest; it does not prove that UI screenshots or axe results exist, that they are real, or that the assertions cover the criterion.

Treat `VERIFIED` as a mechanical check, not the whole UI evidence requirement. Before handoff, review every AC by hand: read the bound assertion, open the screenshot for each required state and viewport, and inspect the real axe result rather than only its label. The implementer should do this self-check, and the independent verifier must confirm it.

When everything is green, Stage 3 ends at **`Pending read-only verifier`**. Stop there. Do not self-report `APPROVE`, and do not invoke `deliver-verifier` via a subagent or in the same model session. Complete the handoff in a fresh session with the `deliver-verifier` agent on a different model; see [Verifier Handoff](/copilot-deliver-guide/en/06-verifier-handoff/) for the handoff steps and how `UNVERIFIED` or `CHANGES_REQUESTED` returns work to implementation. If a fix or new commit changes the commit SHA from the one the verifier reviewed, hand off independently again to a fresh verifier session on a different model; never reuse the earlier review.

## Next

Complete the handoff with [Verifier Handoff](/copilot-deliver-guide/en/06-verifier-handoff/), or compare this flow with the [Local Auto-Runner](/copilot-deliver-guide/en/05-run-local-auto-runner/).
