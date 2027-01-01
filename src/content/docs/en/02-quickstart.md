---
title: "Quickstart"
description: "Install copilot-deliver, initialize your project, check readiness with doctor, and understand what init creates."
order: 2
chapter: quickstart
---

# Quickstart

This chapter takes you from an ordinary repository to one ready for the delivery pipeline. You only initialize your project once.

## Before you start

You need:

- **Node.js 22 or newer** — check with `node --version`.
- **Git** — check with `git --version`.

Your project should already have a `package.json`. `init` refuses to run in a directory that does not contain one.

## Install one of three ways

Pick the option that matches how you want to use the tool. All three run the same `copilot-deliver` CLI.

| Option | Command | Best for |
| --- | --- | --- |
| Run with npx (no install) | `npx copilot-deliver init` | Trying it out or one-off use without adding a dependency |
| Global install | `npm install -g copilot-deliver` | Using the CLI across many repositories |
| Project devDependency | `npm install -D copilot-deliver` then `npx copilot-deliver init` | Teams that want a pinned version in the repository |

A global install needs no `npx` prefix afterwards:

```sh
npm install -g copilot-deliver
cd /path/to/your-app
copilot-deliver init --yes
```

## Initialize in place

The recommended flow runs `init` directly inside your project directory:

```sh
cd /path/to/your-app
npx copilot-deliver init
```

`--cwd` defaults to the current directory, so you do not need to pass it. Use it only when you are running the command from somewhere else:

```sh
npx copilot-deliver init --cwd /path/to/your-app
```

Useful `init` options:

- `--dry-run` — preview the planned file actions without writing anything.
- `--yes` — apply the plan without prompting (handy for scripts and non-interactive shells).
- `--force` — overwrite existing managed files with fresh templates.
- `--contract <type>` — choose the contract strategy (`generated-from-schema`, `type-shared`, `manual`, or `none`).
- `--json` — print the init result as JSON.

`init` does not install your application dependencies, and it does not overwrite an existing custom `.vscode/settings.json`. When a custom settings file exists, the recommended auto-approve keys are written to `.vscode/settings.copilot-deliver.recommended.json` for you to merge manually.

## Check readiness with doctor

After initialization, ask copilot-deliver what is ready:

```sh
copilot-deliver doctor
```

`doctor` prints one line per check and then a readiness summary for each mode: `vscode-ui`, `vscode-agent`, and `copilot-cli`. Add `--json` if you want the full report in a format another tool can read:

```sh
copilot-deliver doctor --json
```

Missing optional CLIs are reported without blocking UI mode. For example, `vscode-ui` can be ready even when the VS Code CLI (`code`) needed by the auto-runner is not on your `PATH`.

## What init creates

`init` scaffolds configuration, governance hooks, Copilot agent assets, and the verification entry point:

| Path | Purpose |
| --- | --- |
| `.copilot-deliver.json` | Project configuration: protected paths, commands, contract mode, runner settings, evidence settings, waivers |
| `.github/copilot-instructions.md` | Repository guardrails and command summary for Copilot |
| `.github/instructions/deliver-protected.instructions.md` | Instruction file covering protected paths |
| `.github/agents/deliver.agent.md` | Orchestrator custom agent for Stages 0–3 |
| `.github/agents/deliver-verifier.agent.md` | Read-only verifier agent with no pinned model id |
| `.github/prompts/deliver.prompt.md` | Prompt entry point for older VS Code runtimes |
| `.github/skills/deliver/SKILL.md` | `/deliver` skill used as a slash command by newer VS Code agent runtimes |
| `.github/skills/deliver-spec-seams/SKILL.md` | Stage 0 clarification and seam-mapping workflow |
| `.github/skills/deliver-implement-guard/SKILL.md` | Guarded implementation and 3-round circuit-breaker workflow |
| `.github/skills/deliver-pr-verifier/SKILL.md` | Read-only PR verification checklist |
| `.github/hooks/hooks.json` | `preToolUse` guard and silent `stop` hook |
| `.vscode/settings.json` | Recommended safe terminal settings (custom files are preserved) |
| `docs/specs/_template.md` | Starting template for feature specifications |
| `docs/feature-map.md` | Feature tracking table seeded by init |
| `scripts/verify.sh` | Executable full verification gate |
| `.github/workflows/copilot-deliver-ci.yml` | CI workflow running the audit and verification gates |
| `.github/CODEOWNERS` | Ownership placeholders for protected paths |
| `.gitignore` | Adds the `.copilot-deliver/` runtime directory |

Most generated files are managed by copilot-deliver. Treat `.github/hooks/`, `.github/workflows/`, `scripts/verify.sh`, `.copilot-deliver.json`, and `docs/specs/` as protected during a delivery.

## How long a delivery takes

The table below is an **experience-based estimate**, not a guarantee. Actual time depends heavily on feature size, repository complexity, model choice, and how many ambiguous requirements need clarification.

| Stage | Typical duration | Notes |
| --- | --- | --- |
| Stage 0 — clarification | Minutes | Longer if a blocking ambiguity needs a human answer |
| Stage 1 — contract + failing tests | Minutes | Grows with the number of UI states and acceptance criteria |
| Stage 2 — guarded implementation | Tens of minutes to hours | Roughly proportional to feature size and repair rounds |
| Stage 3 — evidence + verification | Minutes | Verification is read-only; the verifier reviews the diff and evidence |
| One complete delivery | Often hours for a first delivery | Subsequent deliveries in the same repository are usually faster |

The two run modes differ mainly in handoff time:

- **VS Code Agent UI** pauses at Stage 0 questions, at a circuit breaker, and at `Pending read-only verifier`, so add the time it takes you to respond, confirm handoffs, and pick a different verifier model.
- **Local Auto-Runner** handles Stage 0 through Stage 3 automatically and starts the verifier session itself. Human involvement is mostly reviewing the final PR or resolving a blocked run.

## Choose how to run

- [Run: VS Code Agent UI](/copilot-deliver-guide/en/04-run-vscode-agent-ui/) — interactive custom agent with a manual verifier handoff.
- [Run: Local Auto-Runner](/copilot-deliver-guide/en/05-run-local-auto-runner/) — headless `run` and `watch` commands in an isolated worktree.

Before running either mode, write or adapt a spec in [Write a Spec](/copilot-deliver-guide/en/03-write-a-spec/).
