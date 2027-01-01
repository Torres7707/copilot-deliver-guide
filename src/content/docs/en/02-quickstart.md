---
title: "Quickstart"
description: "Prerequisites, install options, init and doctor, the skills and agents init creates, and how long a delivery takes."
order: 2
chapter: quickstart
---

# Quickstart

This chapter takes you from an ordinary repository to one ready for the delivery pipeline: check the environment, choose an install option, run `init` in your project, check readiness with `doctor`, and learn which of the five skills and two agents to use when.

## Before you start

You need:

- **Node.js 22 or newer** — check with `node --version`.
- **Git** — check with `git --version`.
- **An existing `package.json` in your project root** — `init` refuses to run in a directory without one, and it does not create or install your application dependencies.

Command convention for this chapter and the rest of the guide: **a bare `copilot-deliver ...` means "the CLI invocation available in your install setup."** If you did not install globally, replace it with `npx copilot-deliver ...`, `./node_modules/.bin/copilot-deliver ...`, or `pnpm exec copilot-deliver ...` as shown below.

## Install one of three ways

`copilot-deliver` v0.1.2 is published on npm, so the `npx`, global, and project devDependency installs below all work as shown. They run the same CLI, but the `doctor` invocation, later CLI commands, and whether hooks can find the CLI differ:

| Option | Install / initialize | How to run `doctor` and later commands | Hook availability |
| --- | --- | --- | --- |
| Run with npx (no persistent install) | `cd /path/to/your-app`, then `npx copilot-deliver init` | `npx copilot-deliver doctor`; prefix later CLI commands with `npx` | A one-off npx run does not install the CLI into the project or global PATH, so generated hooks may not find it |
| Global install | `npm install -g copilot-deliver`, then `cd /path/to/your-app` and `copilot-deliver init --yes` | Run `copilot-deliver doctor` and later bare commands directly | Hooks fall back to the global `copilot-deliver`; make sure the VS Code process PATH can find it |
| Project devDependency | `npm install -D copilot-deliver`, then `npx copilot-deliver init` | `npx copilot-deliver doctor`, or `./node_modules/.bin/copilot-deliver doctor` / your package manager's exec; use the same prefix later | Hooks prefer `./node_modules/.bin/copilot-deliver`, which suits a team-pinned version |

### Version note: npm v0.1.2 versus the demo's pinned git dependency

For the published release, install from npm with `npx`, a global install, or a project devDependency as in the table above.

The demo repository installs the CLI from git instead, pinned to commit `59f3d9a`:

```sh
pnpm add -D github:Torres7707/copilot-deliver#59f3d9a0d7cb782a819f0fdbe51e3505c329c862
```

After a git install the binary is at `node_modules/.bin/copilot-deliver`, so the demo runs `./node_modules/.bin/copilot-deliver init`, `./node_modules/.bin/copilot-deliver doctor`, and the same path (or `pnpm exec copilot-deliver`) for later commands. v0.1.1+ ships a `prepare` script that builds the CLI during install, and the demo allows that build in `pnpm-workspace.yaml`.

To track the upstream `main` branch instead of a pinned commit, install the branch head:

```sh
pnpm add -D github:Torres7707/copilot-deliver
```

The difference is in installation and invocation: the demo consumes a pinned git devDependency, so its commands call `./node_modules/.bin/copilot-deliver` everywhere, while the options above install the published CLI from npm.

### Making hooks find the CLI

The generated `.github/hooks/hooks.json` resolves the CLI in this order: `./node_modules/.bin/copilot-deliver` in the project → `pnpm exec copilot-deliver` → `npx --no-install copilot-deliver` → a global `copilot-deliver`. `--no-install` never downloads on demand, so one transient `npx` run is not a persistent install. For real deliveries, prefer a global install, a project devDependency, or a pinned git dependency like the demo.

## Initialize in place

`--cwd` defaults to the current directory, so run `init` directly inside your project root, for example `npx copilot-deliver init`. Pass `--cwd` only when running the command from somewhere else:

```sh
npx copilot-deliver init --cwd /path/to/your-app
```

Useful `init` options:

- `--dry-run` — preview which files would be created or updated without writing any scaffolding. It does still record a diagnostic log entry for the invocation under `.copilot-deliver/logs/`.
- `--yes` — apply the plan without prompting (needed in scripts and non-interactive shells).
- `--force` — **overwrite** existing managed files with fresh templates.
- `--contract generated-from-schema` — choose the contract strategy (also `type-shared`, `manual`, or `none`).
- `--json` — print the init result as JSON.

`init` does not install your application dependencies, and it does not overwrite an existing custom `.vscode/settings.json`. When a custom settings file exists, the recommended auto-approve keys are written to `.vscode/settings.copilot-deliver.recommended.json` for you to merge manually.

**First `init`: get the scaffolding into the trusted base ref first.** The scaffolding is protected content: `.copilot-deliver.json`, the generated `.github/` files, and `scripts/verify.sh` are in `audit`'s default `protectedPaths`; `docs/specs/` (including the spec template) is protected by the `PreToolUse` hook's built-in paths, not by `audit`'s default `protectedPaths`. On a repository's first delivery the audit-protected scaffolding files do not exist at the base ref yet, so a plain `copilot-deliver audit` reports `config-not-at-base-ref` and a protected-path finding for each new governance file—and neither the generated CI workflow, the generated scripts, nor the Auto-Runner turns that on for you: they run the audit without `--bootstrap`. So review the generated files as a human, commit them to the base branch, and only then run the delivery. Chapter [Trust Boundaries & Gates](/copilot-deliver-guide/en/07-trust-boundaries-and-gates/) covers the base-ref rules and when `--bootstrap` is the right tool.

**`--force` overwrite risk:** it resets managed files—`.copilot-deliver.json`, generated files under `.github/` (agents, skills, prompts, hooks, workflows, CODEOWNERS), `scripts/verify.sh`, `docs/specs/_template.md`, and `docs/feature-map.md`—to fresh templates, so any local customization of hooks, config, or verification scripts is lost. A custom `.vscode/settings.json` is still preserved, but the recommended settings file is refreshed, and `.github/copilot-instructions.md` only refreshes the managed block. Existing feature specs such as the demo's `docs/specs/order-export.md` are not managed files and are not overwritten by `--force`. Commit or back up before using it, and preview the overwrite plan with `copilot-deliver init --force --dry-run --json`; plain `init` skips existing managed files instead of overwriting.

## Check readiness with doctor

Use the invocation that matches your install method:

```sh
# global install
copilot-deliver doctor
```

```sh
# npx or project devDependency
npx copilot-deliver doctor
```

```sh
# demo / pinned git devDependency
./node_modules/.bin/copilot-deliver doctor
```

`doctor` prints one line per check and then a readiness summary for each mode: `vscode-ui`, `vscode-agent`, and `copilot-cli`. Add `--json` for a machine-readable report, for example `npx copilot-deliver doctor --json` (or `copilot-deliver doctor --json` for a global install).

Missing optional CLIs are reported without blocking UI mode. For example, `vscode-ui` can be ready even when the VS Code CLI (`code`) needed by the auto-runner is not on your `PATH`. Note that `doctor`'s hook check only validates the shape of `.github/hooks/hooks.json` and the presence of the UI assets; it does not execute the hook command. With a transient npx install, `vscode-ui` may look ready while the hooks still cannot find the CLI, so keep the CLI available in the project or globally.

## What init creates

`init` scaffolds configuration, governance hooks, Copilot agent assets, skills, and the verification entry point:

| Path | Purpose |
| --- | --- |
| `.copilot-deliver.json` | Project configuration: protected paths, commands, contract mode, runner, evidence, and model settings |
| `.github/copilot-instructions.md` | Repository guardrails and command summary for Copilot |
| `.github/instructions/deliver-protected.instructions.md` | Instruction file covering protected paths |
| `.github/agents/deliver.agent.md` | Orchestrator custom agent for Stages 0–3 |
| `.github/agents/deliver-verifier.agent.md` | Read-only verifier agent with no pinned model id |
| `.github/prompts/deliver.prompt.md` | Prompt entry point for older VS Code runtimes |
| `.github/skills/deliver/SKILL.md` | `/deliver` skill used as a slash command by newer VS Code agent runtimes |
| `.github/skills/deliver-spec-seams/SKILL.md` | Stage 0 clarification and interface/data/state seam review |
| `.github/skills/deliver-implement-guard/SKILL.md` | Stage 1–2 guarded implementation and 3-round circuit breaker |
| `.github/skills/deliver-pr-verifier/SKILL.md` | Stage 3 read-only PR verification checklist |
| `.github/hooks/hooks.json` | `preToolUse` guard and silent `stop` hook, resolving the CLI local-first |
| `.vscode/settings.json` | Recommended safe terminal settings (custom files are preserved) |
| `docs/specs/_template.md` | Starting template for feature specifications |
| `docs/feature-map.md` | Feature tracking table seeded by init |
| `scripts/verify.sh` | Executable full verification gate |
| `.github/workflows/copilot-deliver-ci.yml` | CI workflow running the audit and verification gates |
| `.github/CODEOWNERS` | Ownership placeholders for protected paths |
| `.gitignore` | Adds the `.copilot-deliver/` runtime directory |

Most generated files are managed by copilot-deliver. Treat `.github/hooks/`, `.github/workflows/`, `scripts/verify.sh`, `.copilot-deliver.json`, and `docs/specs/` as protected during a delivery. `init` does not create `grill-spec`.

### The five skills: when to use each

`init` creates **four** delivery skills; the fifth, `grill-spec`, is provided only by the demo repository.

| Skill | Source | Stage / when to use it | What it produces |
| --- | --- | --- | --- |
| `deliver` | Built into `init` (`.github/skills/deliver/SKILL.md`, paired with the `deliver` agent and prompt) | Run `/deliver docs/specs/order-export.md` in VS Code Agent UI to drive Stages 0–3, stop at `Pending read-only verifier`, and hand off | Stage checkpoints, implementation, evidence, and PR; VS Code 1.151+ uses the skill entry, older versions use `.github/prompts/deliver.prompt.md` |
| `deliver-spec-seams` | Built into `init` | Stage 0: reviews the **already-written** spec for complete AC/UI states/viewports/frozen contract/out-of-scope, maps interfaces, data, and state transitions, and runs a blindspot pass | `clear`, `needs_clarification` (with structured questions), or `contract_conflict`; it does not replace a pre-delivery requirements interview |
| `deliver-implement-guard` | Built into `init` | Stages 1–2: writes failing tests per AC and confirms the failure reason, then implements minimal slices, runs verification and audit gates, and stops at the breaker | Failing acceptance tests, minimal implementation, stage checkpoints; never edits the frozen spec or existing test assertions |
| `deliver-pr-verifier` | Built into `init` | Stage 3: read-only verification checklist covering diff scope, working tree, test assertions, per-AC evidence traceability, merge risk, and rollback | Marks ACs lacking evidence `UNVERIFIED` and ends with `APPROVE` or `CHANGES_REQUESTED` |
| `grill-spec` | **Demo extra only** (`.github/skills/grill-spec/SKILL.md`; not created by `init`) | Before delivery (optional): turns a PM/user request into an approved spec through repo investigation, round-based recommended questions, and two confirmations | A complete draft; writes to `docs/specs/` only after explicit stakeholder approval; does not replace Stage 0. See [Write a Spec](/copilot-deliver-guide/en/03-write-a-spec/) |

### How the two agents divide the work

- **`deliver` agent** (`.github/agents/deliver.agent.md`): the Stages 0–3 orchestrator. It runs the workflow from the spec, stops at `Pending read-only verifier`, and hands off. Use it in normal interactive mode in VS Code—**not Autopilot**—and start a fresh chat after enabling `chat.agentHost.handoffs.enabled`. The same-named `deliver` skill is the `/deliver` slash-command entry, while the `deliver` agent carries the handoff configuration; they are not the same thing.
- **`deliver-verifier` agent** (`.github/agents/deliver-verifier.agent.md`): the independent Stage 3 verifier. It works through the `deliver-pr-verifier` checklist, has only `read` and `search` tools (`strict-tools-list: true`), pins no model id (`model-policy: required`), must run in a fresh session on a different model from the implementer, and returns `APPROVE` or `CHANGES_REQUESTED`. Trigger it through the UI handoff, a fresh verification session, or the headless runner's `runner.verifierModel`—never via a subagent, `Autopilot`, or inline verification in the implementer's session.

## How long a delivery takes

The table below is an **experience-based estimate**, not a guarantee. Actual time depends heavily on feature size, repository complexity, model choice, and how many ambiguous requirements need clarification.

| Stage | Typical duration (estimate) | Notes |
| --- | --- | --- |
| Stage 0 — clarification | Minutes | Longer if a blocking ambiguity needs a human answer |
| Stage 1 — contract + failing tests | Minutes | Grows with the number of UI states and acceptance criteria |
| Stage 2 — guarded implementation | Tens of minutes to hours | Roughly proportional to feature size and repair rounds |
| Stage 3 — evidence + verification | Minutes | Verification is read-only; the verifier reviews the diff and evidence |
| One complete delivery | Often hours for a first delivery | Subsequent deliveries in the same repository are usually faster |

The two run modes differ mainly in handoff time (also an estimate):

- **VS Code Agent UI** pauses at Stage 0 questions, at a circuit breaker, and at `Pending read-only verifier`, so add the time it takes you to answer, confirm handoffs, and check that the verifier model differs from the implementer model.
- **Local Auto-Runner** handles Stage 0 through Stage 3 automatically and starts the verifier session itself. Human involvement is mostly reviewing the final PR or resolving a blocked run.

## Choose how to run

- [Run: VS Code Agent UI](/copilot-deliver-guide/en/04-run-vscode-agent-ui/) — interactive custom agent with a manual verifier handoff.
- [Run: Local Auto-Runner](/copilot-deliver-guide/en/05-run-local-auto-runner/) — headless `run` and `watch` commands in an isolated worktree.

Before running either mode, write or adapt a spec in [Write a Spec](/copilot-deliver-guide/en/03-write-a-spec/).
