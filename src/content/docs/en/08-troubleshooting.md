---
title: "Troubleshooting"
description: "Handle denied actions, circuit-breaker blocks, and common setup problems, and learn where redacted logs live."
order: 8
chapter: troubleshooting
---

# Troubleshooting

Most stops in copilot-deliver are deliberate. This chapter explains how to read them, find the evidence, and decide whether to adjust your workflow or report a false positive upstream.

## A tool action or edit was denied

When a `PreToolUse` hook or gate denies an action, follow this order:

1. **Read the denial message carefully.**
   It names the tool, the path or command, the reason, and usually the next step. Common causes are editing a protected path (`docs/specs/`, `schemas/`, `.github/`, `scripts/verify.sh`, `.copilot-deliver.json`), reading `.env*`, or running a dangerous git command.
2. **Inspect recorded errors with the CLI.**
   ```sh
   copilot-deliver logs --errors
   ```
   Add `--hooks` to inspect recent `preToolUse` interceptions instead, and use `--limit <n>` to change the number of entries shown (default 30).
3. **Export a redacted report for deeper diagnosis.**
   ```sh
   copilot-deliver logs --export
   ```
   The report is already sanitized and issue-ready. To save it to a file:
   ```sh
   copilot-deliver logs --export -o copilot-deliver-report.md
   ```
4. **If the denial is a false positive, fix it upstream.**
   Do not weaken local gates, edit `.github/hooks/hooks.json`, or add a waiver on the branch being delivered. Export the redacted report and open an issue or fix in the upstream copilot-deliver project so the rule is corrected for everyone.

A denial that follows the rules is not an error to bypass: change the action (for example, edit the spec through the human review path instead of from the implementer session).

## The run stopped with exit code 3 and wrote BLOCKED.md

This is the circuit breaker. It trips when the same normalized error fingerprint repeats `runner.maxRepairRounds` times (default **3**) or when a frozen-contract conflict is recorded. `BLOCKED.md` is written at the repository root (or in the delivery worktree for an auto-runner run), committed to the delivery branch when applicable, and the command exits with code `3`.

What to do:

1. **Stop the automated loop.** Do not keep retrying the same prompt; it will trip again with the same fingerprint.
2. **Read `BLOCKED.md`.** It records the stage, the problem type, the error output, attempted repair rounds, impacted acceptance criteria, and two decision options for a human.
3. **Bring in a human decision.** Choose a direction from the options, or decide the spec or contract needs a deliberate change. Changes to a frozen contract require human approval.
4. **Change the approach.** Check whether the error output points at a missing requirement, a mismatch between spec and contract, or an environment problem. Fix the root cause rather than repeating the same instructions.
5. **Make the task smaller if needed.** Split the spec into smaller acceptance criteria or a smaller feature and deliver them in separate runs. Small, verifiable increments rarely reach the breaker.

Raising `runner.maxRepairRounds` (allowed range 1–10) is not a substitute for understanding the failure; it only delays the same stop.

In the auto-runner, a blocker also appears as a draft `[BLOCKED]` pull request. Review the draft branch and `BLOCKED.md`, then continue deliberately. In VS Code Agent UI, the agent stops and asks how to proceed.

## Where logs live and how logging is controlled

- `.copilot-deliver/logs/cli.jsonl` — CLI timeline entries (starts, finishes, errors, durations).
- `.copilot-deliver/logs/errors.jsonl` — error entries, including failures recorded by the CLI.
- `.copilot-deliver/hooks/pre-tool.jsonl` — sanitized `preToolUse` hook decisions.

Logging starts automatically when `.copilot-deliver.json` or the `.copilot-deliver/` directory exists.

| Environment variable | Effect |
| --- | --- |
| `COPILOT_DELIVER_LOG=0` | Force diagnostic logging off |
| `COPILOT_DELIVER_LOG=1` | Force diagnostic logging on |
| `COPILOT_DELIVER_HOOK_LOG=0` | Disable the `preToolUse` audit log |
| `COPILOT_DELIVER_HOOK_LOG=1` | Force the `preToolUse` audit log on |

Logs are redacted before they are written. Inspect them with `copilot-deliver logs`, `copilot-deliver logs --errors`, `copilot-deliver logs --hooks`, or export the full report with `copilot-deliver logs --export`. Add `--json` for machine-readable output.

## Common setup problems

| Symptom | What to check |
| --- | --- |
| `doctor` reports missing VS Code agent assets | Run `npx copilot-deliver init` in the project, or refresh managed files with `--force` |
| `doctor` says the VS Code CLI or `code chat --mode` is unavailable | Install the `code` command or upgrade VS Code; UI mode still works without it |
| Hooks fail with `node: not found` when launching VS Code from a GUI launcher | Start VS Code from a shell (`code .`) or expose `node` on the PATH the GUI sees; `doctor` warns about this |
| No handoff button appears in VS Code | Use the `deliver` custom agent in normal interactive mode, not Autopilot; enable `chat.agentHost.handoffs.enabled` and start a new chat after changing it |
| Headless `run` refuses to start | Set both `runner.implementerModel` and `runner.verifierModel` in `.copilot-deliver.json` to two different models |
| Hook or CLI actions behave oddly on an untrusted folder | Grant Workspace Trust in VS Code and rerun `copilot-deliver doctor` |

For anything else, start with `copilot-deliver doctor --json` and `copilot-deliver logs --export`; those two outputs usually contain the facts needed to diagnose a problem or attach a cleanup report to an upstream issue in the [copilot-deliver repository](https://github.com/Torres7707/copilot-deliver).
