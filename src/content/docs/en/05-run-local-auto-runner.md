---
title: "Run: Local Auto-Runner"
description: "Use copilot-deliver run and watch with an isolated worktree, explicit implementer and verifier models, and a choice of drivers."
order: 5
chapter: auto-runner
---

# Run: Local Auto-Runner

The local auto-runner executes Stages 0–3 from the command line. It creates an isolated worktree, runs the pipeline with a configured driver, starts a fresh verifier session on a different model, and opens a pull request when verification passes.

## Configure two distinct models first

A headless run refuses to start until both model fields are set in `.copilot-deliver.json` and differ from each other:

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
- Both must be non-empty and must differ. The check ignores case and padding. If either value is missing or they match, the run fails before Stage 0 with a trust-boundary error.

copilot-deliver ships no default model id. Use model names that exist in your own Copilot catalog, because availability differs by user, provider, and subscription.

## Run a spec or an issue

```sh
# Deliver a local spec file
copilot-deliver run docs/specs/<feature>.md

# Deliver a GitHub issue with the optional Copilot CLI driver (quote the issue reference)
copilot-deliver run '#42' --driver copilot-cli

# Poll labeled GitHub issues once and exit
copilot-deliver watch --once --label ready-for-ai
```

`run` accepts a spec path or an issue number. Quote the issue reference (`'#42'`): in POSIX shells such as `sh`, `zsh`, and `bash`, an unquoted `#` starts a comment, so `copilot-deliver run #42` would leave the CLI without its issue argument. `watch` polls GitHub issues with the configured label (default `ready-for-ai`) or a local specs directory (default `docs/specs`, overridable with `--specs-dir`), and skips specs that already succeeded, blocked, are running, or await clarification.

Common options:

| Command | Options |
| --- | --- |
| `copilot-deliver run <spec-or-issue>` | `--driver <name>`, `--resume <runId>`, `--answer <text>`, `--dry-run`, `--cwd <dir>`, `--config <path>`, `--json` |
| `copilot-deliver watch` | `--once`, `--interval <seconds>`, `--label <name>`, `--specs-dir <dir>`, `--driver <name>`, `--cwd <dir>`, `--config <path>`, `--json` |

If Stage 0 asks a clarification question, the run pauses in an awaiting-clarification state. Continue it with:

```sh
copilot-deliver run docs/specs/<feature>.md --resume <runId> --answer "Your answer"
```

For issue-based runs, `watch` auto-resumes clarified issues only from the issue author or from `runner.allowedAnswerAuthors` when configured; other commenters are ignored.

Use `--dry-run` to preview the pipeline without mutating actions.

## Isolated worktrees and local state

The auto-runner does not implement in your current checkout. It creates a worktree under `.copilot-deliver/worktrees/`, works on a branch with the `deliver/` prefix, and keeps run state under `.copilot-deliver/state/`.

`init` adds `.copilot-deliver/` to `.gitignore`, so worktrees, state, evidence output, and logs stay out of the repository history.

Typical worktree layout:

```text
.copilot-deliver/
  worktrees/   isolated worktree per delivery
  state/       run state used by --resume and watch
  logs/        redacted CLI and error diagnostics
  hooks/       sanitized preToolUse audit log
  evidence/    default evidence output directory
```

## Drivers

The driver controls how Stage prompts are sent to the agent.

| Driver | How it runs | Requirement |
| --- | --- | --- |
| `vscode-agent` (default) | Dispatches stages through VS Code's `code chat` | VS Code CLI (`code`) on `PATH` and `.github/hooks/hooks.json` from `init` |
| `copilot-cli` | Runs stages through the Copilot CLI | `copilot` CLI installed |
| `mock` | Offline simulated delivery for testing | None |

`cli` is accepted as an alias for `copilot-cli`. Run `copilot-deliver doctor` to see which drivers are ready on your machine; missing optional CLIs are reported without blocking the UI mode.

## What happens at the end of a run

- **Verifier returns `Verdict: APPROVE`:** the runner pushes the delivery branch and opens a pull request whose body includes the AC traceability table, model names, and gate results.
- **Verifier returns `Verdict: CHANGES_REQUESTED`:** the run is recorded as blocked, `BLOCKED.md` is written into the worktree and committed, and a draft pull request is opened for human review. It does not silently merge anything.
- **The circuit breaker trips:** the same flow as any blocker—`BLOCKED.md` committed on the delivery branch and a draft `[BLOCKED]` pull request.
- **No explicit machine-readable verdict:** the runner does not claim approval. It opens a draft PR marked as awaiting human verifier sign-off.

A PR is never merged automatically. Merging stays human-gated.

## Next

Learn how the verifier session is started and what a failed verification looks like in [Verifier Handoff](/copilot-deliver-guide/en/06-verifier-handoff/).
