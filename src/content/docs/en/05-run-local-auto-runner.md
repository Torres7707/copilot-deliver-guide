---
title: "Run: Local Auto-Runner"
description: "Use copilot-deliver run and watch with isolated worktrees, two distinct configured models, watch's two input sources, dry-run caveats, and CLI recovery."
order: 5
chapter: auto-runner
---

# Run: Local Auto-Runner

The local auto-runner executes Stages 0–3 from the command line. It creates an isolated worktree, runs the pipeline with a configured driver, starts a fresh read-only verifier session for Stage 3, and opens a pull request when verification passes.

The examples below assume `copilot-deliver` is already available on your `PATH`. If you are using `npx` without a global install, see [Quickstart](/copilot-deliver-guide/en/02-quickstart/) for the prefix. This chapter follows the behavior of copilot-deliver v0.1.2 (the upstream main branch checked for this guide and the commit pinned by the demo have the same source for these files). Older versions may differ: for example, the offline mock run was fixed to complete in v0.1.1, and logic-evidence support and related config checks arrived in v0.1.2.

The running example is `docs/specs/order-export.md`. In the demo repository that file already exists, so do not overwrite it; its AC-1 through AC-4 are UI evidence criteria backed by Playwright and axe. Any logic criterion we suppose for a teaching scenario (for example, a 403 response must not render the summary or export control) is clearly marked as hypothetical and is not part of the demo's existing file.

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

```sh
# Deliver a local spec file
copilot-deliver run docs/specs/order-export.md

# Deliver a GitHub issue with the optional Copilot CLI driver (quote the issue reference)
copilot-deliver run '#42' --driver copilot-cli

# Poll the two watch sources once and exit
copilot-deliver watch --once --label ready-for-ai
```

`run` accepts a spec path or an issue number. Quote the issue reference (`'#42'`): in POSIX shells such as `sh`, `zsh`, and `bash`, an unquoted `#` starts a comment, so `copilot-deliver run #42` would leave the CLI without its issue argument.

Common options:

| Command | Options |
| --- | --- |
| `copilot-deliver run <spec-or-issue>` | `--driver <name>`, `--resume <runId>`, `--answer <text>`, `--dry-run`, `--cwd <dir>`, `--config <path>`, `--json` |
| `copilot-deliver watch` | `--once`, `--interval <seconds>`, `--label <name>`, `--specs-dir <dir>`, `--driver <name>`, `--cwd <dir>`, `--config <path>`, `--json` |

`cli` is accepted as an alias for `copilot-cli`. Run `copilot-deliver doctor` to see which drivers are ready on your machine; missing optional CLIs are reported without blocking UI mode.

### What watch actually polls

Each `watch` cycle checks **both** sources; `--label` does not turn the local scan off:

- **GitHub issues:** open issues carrying the configured label (`--label`, or `runner.issueLabel` when the flag is omitted, usually `ready-for-ai`). This source is polled only when `gh auth status` succeeds.
- **Local specs directory:** Markdown files directly inside `--specs-dir` (default `docs/specs`), except `_template.md`. File names are matched case-insensitively for `.md`, and subdirectories are not scanned.

An item is skipped when its run state is `succeeded`, `blocked`, `running`, or `awaiting_clarification`. With `--once` watch runs one cycle and exits; otherwise it sleeps for `runner.pollIntervalSeconds` (default 60) or `--interval` seconds. A watch cycle is a headless run, so it requires the two explicit distinct models even when the queue is empty. `watch` exits 0 only if every processed run returned `ok: true`; a blocked run makes it exit 1, while `awaiting_clarification` is `ok: true` and still needs you to read the status in the output or `--json` report. If you only want one source, point the other out of the way: for example, pass `--specs-dir` to an empty directory to avoid local specs, or leave issue polling idle by not being authenticated to `gh`.

### Prerequisites for GitHub runs

Real GitHub runs need the `gh` CLI installed and authenticated (`gh auth status` must exit 0). `gh` is used to read issues, post clarification comments, and create pull requests. The repository also needs an `origin` remote and push permission, because the runner pushes the `deliver/` branch and creates the PR through `gh`. If `gh` is not authenticated, `watch` silently skips issue polling and issue auto-resume, but still scans local specs. The `mock` driver uses an offline GitHub client instead: it creates no real push, comment, or pull request (and still enforces the model check).

## Clarify, reply, and resume

If Stage 0 reports `needs_clarification`, the run pauses with status `awaiting_clarification`. `run --json` prints a JSON report whose `state.runId` identifies the run and whose `state.questions` lists the questions; for a local spec the same questions are also written to `.copilot-deliver/state/<runId>-questions.md`. For an issue run, the questions are posted as an issue comment.

Resume a local spec run from the CLI after answering. The run id below is an illustrative value; copy the real one from the output or state file:

```sh
copilot-deliver run docs/specs/order-export.md --resume order-export-m3x9k2-a1b2c3 --answer "Export all orders matching the active filters, up to 5000 rows; reuse the client-side visible orders from GET /api/orders."
```

Resuming re-opens the saved state, records the answer, and re-enters Stage 0 with the prior questions, so Stage 0 can still ask a follow-up instead of accepting a vague answer. For an issue run, either reply in the issue or resume by hand with the same pattern:

```sh
copilot-deliver run '#42' --resume issue-42-order-export-m3x9k2-a1b2c3 --answer "Up to 5000 rows, matching the current filter result."
```

For issue-based runs, `watch` auto-resumes an awaiting issue only after an authorized human reply appears after the question comment. By default the only authorized author is the issue author. If `runner.allowedAnswerAuthors` is configured and non-empty, that list **replaces** the default: only users on the list may answer, and the issue author is not automatically included unless listed. Author matching trims whitespace and ignores case. Local spec runs that await clarification are skipped by `watch`; they are not auto-resumed from comments, so answer them with the CLI `--resume --answer` form above.

## What --dry-run does and does not do

`copilot-deliver run docs/specs/order-export.md --dry-run` skips creating a worktree, commits, pushes, issue comments, and pull-request creation. It is **not** a zero-side-effect preview: it still invokes Stage 0 for the current repository (not an isolated worktree) using `runner.implementerModel`, still validates the model configuration, and still resolves issue input through `gh` when the input is an issue. Stage 0 can write diagnostic logs under `.copilot-deliver/logs/`, leave hook or checkpoint signals, and call whatever the driver or agent uses externally. Use it to check wiring and Stage 0 behavior, not as a guarantee that the repository was untouched.

## Isolated worktrees and local state

The auto-runner does not implement in your current checkout. It creates a worktree under `.copilot-deliver/worktrees/`, works on a branch with the `deliver/` prefix, and keeps run state under `.copilot-deliver/state/` (`<runId>.json` plus clarification question files). `init` adds `.copilot-deliver/` to `.gitignore`, so worktrees, state, evidence output, and logs stay out of the repository history.

Typical layout:

```text
.copilot-deliver/
  worktrees/   isolated worktree per delivery
  state/       run state used by --resume and watch (plus <runId>-questions.md)
  logs/        redacted CLI and error diagnostics
  hooks/       sanitized preToolUse audit log
  evidence/    default evidence output directory
```

## Drivers

The driver controls how stage prompts are sent to the agent.

| Driver | How it runs | Requirement |
| --- | --- | --- |
| `vscode-agent` (default) | Dispatches stages through VS Code's `code chat` | VS Code CLI (`code`) on `PATH` and `.github/hooks/hooks.json` from `init` |
| `copilot-cli` | Runs stages through the Copilot CLI and passes `--model` explicitly | `copilot` CLI installed |
| `mock` | Offline simulated delivery for testing; no real agent or push | None |

The default `vscode-agent` path relies on `code chat`; as noted above, the model configuration is checked but not passed as a CLI model flag. Use `doctor` to check readiness. The mock driver still requires the two model fields to be set and distinct; it does not push or open a real PR.

## What happens at the end of a run

- **Verifier returns `Verdict: APPROVE`:** the runner pushes the delivery branch and opens a pull request whose body includes the AC traceability table, configured model names, and gate results.
- **Verifier returns `Verdict: CHANGES_REQUESTED`:** the run is recorded as blocked, `BLOCKED.md` is written into the worktree and committed, and a draft `[BLOCKED]` pull request is opened for human review. The run result is `ok: false` and the CLI exits 1.
- **The circuit breaker trips:** the same blocker flow—`BLOCKED.md` committed on the delivery branch and a draft `[BLOCKED]` pull request.
- **No explicit machine-readable verdict:** the runner does not claim approval. It opens a draft pull request titled `[Awaiting Verifier Sign-off] ...` with an awaiting-human-sign-off banner. The run still reports `status: succeeded`, `ok: true`, and exits 0, so inspect the PR and verifier summary instead of trusting the success status alone.

A PR is never merged automatically. Merging stays human-gated. `watch` aggregates those results: if any processed run is blocked it exits 1, while a run that merely awaits clarification still exits 0; use `--json` or the printed status when you need to distinguish them.

## How long a run takes

The auto-runner chains all four stages and starts the verifier session itself, so it is mostly unattended. A first delivery still often takes **hours** (experience estimate, not a guarantee): Stage 0 and Stage 1 take minutes, Stage 3 takes minutes, and Stage 2 implementation usually dominates. Compared with UI mode, automation removes manual handoff and waiting for Stage 0 answers, not implementation time. See [Quickstart](/copilot-deliver-guide/en/02-quickstart/) for the per-stage estimate table.

For denials, circuit breakers, or log inspection, see [Troubleshooting](/copilot-deliver-guide/en/08-troubleshooting/). To understand how the verifier session is handed off and what a failed verification looks like, see [Verifier Handoff](/copilot-deliver-guide/en/06-verifier-handoff/).
