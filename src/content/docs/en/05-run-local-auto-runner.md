---
title: "Run: Local Auto-Runner"
description: "Use copilot-deliver run and watch with isolated worktrees, worktree reuse and dependency setup, two distinct configured models, watch's two input sources, the Stage 2 gates, dry-run caveats, and CLI recovery."
order: 5
chapter: auto-runner
---

# Run: Local Auto-Runner

The local auto-runner executes Stages 0–3 from the command line. It creates or reuses an isolated worktree based on your current branch (or a detached `HEAD`), runs the pipeline with a configured driver, starts a fresh read-only verifier session for Stage 3, and opens a pull request when verification passes. For a real PR, start from a target branch that is already pushed to `origin`: the runner uses your current branch name as the PR's `--base`, and on a detached `HEAD` it passes the commit SHA instead, so the branch can be pushed but PR creation can then fail.

The examples below assume `copilot-deliver` is already available on your `PATH`. If you are using `npx` without a global install, see [Quickstart](/copilot-deliver-guide/en/02-quickstart/) for the prefix. The behavior described here matches copilot-deliver v0.1.2; older versions may differ.

The running example is `docs/specs/order-export.md`. In the demo repository that file already exists, so do not overwrite it; it is an unimplemented UI spec (`Status: Ready for delivery (not yet implemented)`), so it has no supporting tests or evidence yet. Its AC-1 through AC-4 are UI criteria, and any evidence shown for them is hypothetical; the demo's existing tests and CI verify the orders console (`orders-console`), not `order-export`, and their AC numbers cannot be reused for it. The logic-evidence example in Chapter 06 uses a separate new spec for a pure function and is explicitly for a new project.

## Configure two distinct models first

A headless run refuses to start until both model fields in `.copilot-deliver.json` are set and differ from each other:

```json
{
  "runner": {
    "implementerModel": "your-implementer-model",
    "verifierModel": "your-verifier-model"
  }
}
```

- `runner.implementerModel` runs Stages 0–2.
- `runner.verifierModel` runs the fresh read-only Stage 3 verifier session.
- Both must be non-empty after trimming whitespace, and must differ after ignoring case and leading or trailing whitespace. A missing or blank value raises `ConfigError`; equal values (case-insensitive) raise `TrustBoundaryError`. Either error stops the run before Stage 0.

copilot-deliver ships no default model id. Pick two model names that exist in your own Copilot catalog, because availability differs by user, provider, and subscription. Mode 1 (VS Code Agent UI) needs no model configuration. The mock driver is offline, but `run` and `watch` still enforce this model check before doing anything else.

### The configured model is not passed by default

The default driver is `vscode-agent`. In Stages 0–2 the runner invokes `code chat -m agent`; in Stage 3 it invokes `code chat -m deliver-verifier`. Here `-m` selects the **mode or agent name**, not the model, and the VS Code driver does not forward `runner.implementerModel` or `runner.verifierModel` as CLI flags. Passing the configuration check therefore does not prove that VS Code actually switched models. Only the `copilot-cli` driver passes the configured model explicitly, as `copilot --model ...`.

If you use the default `vscode-agent` driver, confirm the real model in the VS Code window that the runner opens or reuses: open Copilot Chat, check that the Stage 3 session runs the `deliver-verifier` agent, and check the model picker shows a model different from the implementer's. The model names recorded in the PR body come from configuration, not from an observation of the running session. If you need the CLI to carry `--model` on the command line, use `--driver copilot-cli`.

## Run a spec or an issue

`run` accepts a spec path or an issue number. Quote the issue reference (`'#42'`): in POSIX shells such as `sh`, `zsh`, and `bash`, an unquoted `#` starts a comment, so `copilot-deliver run #42` would leave the CLI without its issue argument.

Real runs need the `gh` CLI installed and authenticated (`gh auth status` must exit 0), including local spec deliveries, because the runner pushes the `deliver/` branch and opens the pull request through `gh`. Issue runs also use `gh` to read issues and post clarification comments. The repository needs an `origin` remote and push permission. The `mock` driver uses an offline GitHub client instead: it does not push, comment, or create a real PR, but it still enforces the two-model check.

### What watch actually polls

Each `watch` cycle checks **both** sources; `--label` does not turn the local scan off:

- **GitHub issues:** open issues carrying the configured label (`--label`, or `runner.issueLabel` when the flag is omitted, usually `ready-for-ai`). This source is polled only when `gh auth status` succeeds.
- **Local specs directory:** Markdown files directly inside `--specs-dir` (default `docs/specs`), except `_template.md`. File names are matched case-insensitively for `.md`, and subdirectories are not scanned.

An item is skipped when its run state is `succeeded`, `blocked`, `running`, or `awaiting_clarification`. With `--once` watch runs one cycle and exits; otherwise it sleeps for `runner.pollIntervalSeconds` (default 60) or `--interval` seconds. A watch cycle is a headless run, so it requires the two explicit distinct models even when the queue is empty. `watch` exits 0 only if every processed run returned `ok: true`; a blocked run makes it exit 1, while `awaiting_clarification` is `ok: true`.

The plain output is a summary line only (`Watch completed after N iteration(s), M item(s).`, or `Watch failed after N iteration(s), M item(s).` when the result is not ok). Per-item status lives in the `--json` report under `processed[].status`, or in the state files under `.copilot-deliver/state/`. If you only want one source, point `--specs-dir` at an empty directory to skip local specs.

### Commands to start a delivery

Deliver a local spec file (with `--json` output):

```sh
copilot-deliver run docs/specs/order-export.md --json
```

Deliver a GitHub Issue with the optional Copilot CLI driver:

```sh
copilot-deliver run '#42' --driver copilot-cli
```

Poll both watch sources once and exit:

```sh
copilot-deliver watch --once --label ready-for-ai
```

Common options:

| Command | Options |
| --- | --- |
| `copilot-deliver run <spec-or-issue>` | `--driver <name>`, `--resume <runId>`, `--answer <text>`, `--dry-run`, `--cwd <dir>`, `--config <path>`, `--json` |
| `copilot-deliver watch` | `--once`, `--interval <seconds>`, `--label <name>`, `--specs-dir <dir>`, `--driver <name>`, `--cwd <dir>`, `--config <path>`, `--json` |

`cli` is accepted as an alias for `copilot-cli`. Run `copilot-deliver doctor` to see which drivers are ready on your machine; missing optional CLIs are reported without blocking UI mode.

## Clarify, reply, and resume

If Stage 0 reports `needs_clarification`, the run pauses with status `awaiting_clarification`. `run --json` prints a JSON report whose `state.runId` identifies the run and whose `state.questions` lists the questions; for a local spec the same questions are also written to `.copilot-deliver/state/<runId>-questions.md`. For an issue run, the questions are posted as an issue comment.

Resume a local spec run from the CLI after answering. The run id below is an illustrative value; copy the real one from the output or state file:

```sh
copilot-deliver run docs/specs/order-export.md --resume order-export-m3x9k2-a1b2c3 --answer "Export exactly the orders currently visible after filtering, in the order they are displayed; generate the CSV on the client."
```

Resuming re-opens the saved state, records the answer, and re-enters Stage 0 with the prior questions, so Stage 0 can still ask a follow-up instead of accepting a vague answer. For an issue run, either reply in the issue or resume by hand with the same pattern:

```sh
copilot-deliver run '#42' --driver copilot-cli --resume issue-42-order-export-m3x9k2-a1b2c3 --answer "Export exactly the orders currently visible after filtering, in display order."
```

For issue-based runs, `watch` auto-resumes an awaiting issue only after an authorized human reply appears after the question comment. By default the only authorized author is the issue author. If `runner.allowedAnswerAuthors` is configured and non-empty, that list **replaces** the default: only users on the list may answer, and the issue author is not automatically included unless listed. Author matching trims whitespace and ignores case. Local spec runs that await clarification are skipped by `watch`; they are not auto-resumed from comments, so answer them with the CLI `--resume --answer` form above.

Watch handles issues in two steps. It first resumes the runs that are already paused in `awaiting_clarification`, each as soon as an authorized human reply appears after the question comment; a paused run is matched by its saved run state and issue number, so that issue does **not** have to keep the label. Only then does `--label` select the *new* issues to pick up. The local spec scan runs in the same cycle, so one cycle can resume a paused issue, start a labeled issue, and start a local spec.

## What --dry-run does and does not do

`copilot-deliver run docs/specs/order-export.md --dry-run` skips creating a worktree, commits, pushes, issue comments, and pull-request creation. It is **not** a zero-side-effect preview: it still invokes Stage 0 for the current repository (not an isolated worktree) with the configured implementer settings, still validates the model pair, and still resolves issue input through `gh` when the input is an issue. On the default `vscode-agent` driver the configured model name is not sent as a CLI flag, so dry-run does not prove which VS Code model is actually selected either. Stage 0 can write diagnostic logs under `.copilot-deliver/logs/`, leave hook or checkpoint signals, and call whatever the driver or agent uses externally. Use it to check wiring and Stage 0 behavior, not as a guarantee that the repository was untouched.

## Isolated worktrees and local state

The auto-runner does not implement in your current checkout. It creates a worktree under `.copilot-deliver/worktrees/`, works on a branch with the `deliver/` prefix, and keeps run state under `.copilot-deliver/state/` (`<runId>.json` plus clarification question files). `init` adds `.copilot-deliver/` to `.gitignore`, so worktrees, state, evidence output, and logs stay out of the repository history.

The worktree is created from the commit your checkout is on: the current branch name, or `HEAD` itself when you are on a detached HEAD. A worktree already sitting at that path, or a branch already carrying that name, is **reused** instead of recreated, so a rerun continues in the same tree with whatever it already contains—even if you switch source branches, the same spec slug still maps to `.copilot-deliver/worktrees/<slug>` and branch `deliver/<slug>`.

The runner installs nothing: not your project's dependencies, and not the Playwright browsers. The delivery worktree is a plain checkout of the commit it was created from, so `node_modules` and the browser cache are whatever you make them. Two consequences follow. Commit the spec and the scaffolding (hooks, config) on your current branch before you start, because a fresh worktree only holds committed files; and check consistency before starting: for a repo-local spec path, the runner uses the worktree copy whenever that file exists there, even an older version left by a reused worktree, falling back to the source path only when the file is missing in the worktree. For the first run, pre-create the matching worktree—path `.copilot-deliver/worktrees/<slug>`, branch `deliver/<slug>` (for `docs/specs/order-export.md` the slug is `order-export`), for example `git worktree add -b deliver/order-export .copilot-deliver/worktrees/order-export`—and install dependencies and Playwright browsers inside it; the runner reuses an existing worktree at that path or branch. Alternatively, install dependencies in the worktree it creates, or link an existing `node_modules` and share the Playwright browser cache, before the stages run the tests.

Typical layout:

```text
.copilot-deliver/
  worktrees/   isolated worktree per delivery
  state/       run state used by --resume and watch (plus <runId>-questions.md)
  logs/        redacted CLI and error diagnostics
  hooks/       sanitized preToolUse audit log
  evidence/    default evidence output directory
```

## What Stage 2 gates on

Stage 2 implements the spec inside the delivery worktree and then runs two gates there: the project's `verify` commands (typecheck, lint, unit tests, build, and the e2e suite as configured) and the **native** `copilot-deliver audit` of the diff against the base ref it passes for the worktree (your current branch name, or the commit SHA on a detached `HEAD`). A round only passes when both reports are `ok`; otherwise the failures go back to the implementer, and the circuit breaker trips after `runner.maxRepairRounds` consecutive identical failures.

That audit is the native one, and its `report.ok` is strict: in `enforce` mode any unwaived error finding fails the round, governance-only ones included. The demo's `node scripts/audit-gate.mjs` wrapper is a separate, looser entry point that the runner never calls—it exists for the demo's UI and manual runs and for CI. See [Verifier Handoff](/copilot-deliver-guide/en/06-verifier-handoff/) for the demo's audit and evidence flow.

## Drivers

The driver controls how stage prompts are sent to the agent.

| Driver | How it runs | Requirement |
| --- | --- | --- |
| `vscode-agent` (default) | Dispatches stages through VS Code's `code chat` | VS Code CLI (`code`) on `PATH` and `.github/hooks/hooks.json` from `init` |
| `copilot-cli` | Runs stages through the Copilot CLI and passes `--model` explicitly | `copilot` CLI installed |
| `mock` | Offline simulated delivery for testing; no real agent or push | None |

The default `vscode-agent` path relies on `code chat`; as noted above, the model configuration is checked but not passed as a CLI model flag. Use `doctor` to check readiness. The mock driver still requires the two model fields to be set and distinct, does not push or open a real PR, and completes a full offline run.

## What happens at the end of a run

- **Verifier returns `Verdict: APPROVE`:** the runner pushes the delivery branch and opens a pull request whose body includes the AC traceability table, configured model names, and gate results.
- **Verifier returns `Verdict: CHANGES_REQUESTED`:** the run is recorded as blocked, `BLOCKED.md` is written into the worktree and committed, and a draft `[BLOCKED]` pull request is opened for human review. The run result is `ok: false` and the CLI exits 1.
- **The circuit breaker trips:** the same blocker flow—`BLOCKED.md` committed on the delivery branch and a draft `[BLOCKED]` pull request.
- **No explicit machine-readable verdict:** the runner does not claim approval. It opens a draft pull request titled `[Awaiting Verifier Sign-Off] ...` with an awaiting-human-sign-off banner. The run still reports `status: succeeded`, `ok: true`, and exits 0, so inspect the PR and verifier summary instead of trusting the success status alone.

A PR is never merged automatically. Merging stays human-gated. `watch` aggregates those results: if any processed run is blocked it exits 1, while a run that merely awaits clarification still exits 0; use `--json` when you need to distinguish them.

## How long a run takes

The auto-runner chains all four stages and starts the verifier session itself, so it is mostly unattended. A first delivery still often takes **hours** (experience estimate, not a guarantee): Stage 0 and Stage 1 take minutes, Stage 3 takes minutes, and Stage 2 implementation usually dominates. Compared with UI mode, automation removes the manual handoff, not the clock: a run that pauses for a Stage 0 answer keeps waiting until a human replies, and that wait counts toward the elapsed time. See [Quickstart](/copilot-deliver-guide/en/02-quickstart/) for the per-stage estimate table.

For denials, circuit breakers, or log inspection, see [Troubleshooting](/copilot-deliver-guide/en/08-troubleshooting/). To understand how the verifier session is handed off and what a failed verification looks like, see [Verifier Handoff](/copilot-deliver-guide/en/06-verifier-handoff/).
