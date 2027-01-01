---
title: "Troubleshooting"
description: "Read denials, exit codes and run status, handle clarification, contract conflicts and verification failures, find redacted logs, and fix common setup problems."
order: 8
chapter: troubleshooting
---

# Troubleshooting

Most stops in copilot-deliver are deliberate. This chapter explains how to read them, find the evidence, and decide whether to adjust your workflow or report a false positive upstream. The commands and exit codes here follow copilot-deliver v0.1.2 (the version the demo repository pins; the upstream source checked for this chapter is the same).

## A tool action or edit was denied

When a `PreToolUse` hook or gate denies an action, follow this order:

1. **Read the denial message carefully.**
   It names the tool, the path or command, the reason, and usually the next step. Common causes are editing a protected path (`docs/specs/`, `schemas/`, `.github/`, `scripts/verify.sh`, `.copilot-deliver.json`), reading `.env*`, or running a dangerous git command.
2. **Inspect recorded errors with the CLI.**
   ```sh
   copilot-deliver logs --errors
   ```
   To inspect recent `preToolUse` interceptions, run a **separate** command:
   ```sh
   copilot-deliver logs --hooks
   ```
   Use `--limit 50` on either command to change the number of entries shown (default 30). Do not combine `--errors` and `--hooks` without `--export`: for normal listing they are mutually exclusive and the CLI rejects the combination with a `ConfigError`. Use `--export` when you want all streams in one report.
3. **Export a redacted report for deeper diagnosis.**
   ```sh
   copilot-deliver logs --export
   ```
   The report includes recent errors, the CLI timeline, and hook interceptions, and is already sanitized and issue-ready. To save it to a file:
   ```sh
   copilot-deliver logs --export -o copilot-deliver-report.md
   ```
4. **If the denial is a false positive, fix it upstream.**
   Do not weaken local gates, edit `.github/hooks/hooks.json`, or add a waiver on the branch being delivered. Export the redacted report and open an issue or fix in the upstream copilot-deliver project so the rule is corrected for everyone.

A denial that follows the rules is not an error to bypass: change the action (for example, edit the spec through the human review path instead of from the implementer session).

## Read exit codes and status before you act

Exit codes depend on the command. Do not read a `0` from `run` as success without checking `status`.

| Situation | Exit code / what to read |
| --- | --- |
| `verify` or native `audit` fails | `1` (`0` on pass). Read the `--json` report (`ok`, failed stage, findings). |
| `checkpoint --status failed` and the same normalized error fingerprint reaches `runner.maxRepairRounds` (default **3**) consecutively, or `--status contract_conflict` | `3`. `BLOCKED.md` is written and the state becomes `blocked`. |
| Other `checkpoint` outcomes (`clear`, `needs_clarification`, `done`, `blocked`, or `failed` below the limit) | `0`. Read the checkpoint file and, for runs, the run `status`. |
| `run` blocks through the auto-runner's normal blocker flow (Stage 2 consecutive/cumulative limit, contract conflict, Stage 3 verification failure) | `1`. `BLOCKED.md` is written in the delivery worktree, and the runner commits/pushes when applicable and attempts to open a draft `[BLOCKED]` PR (simulated in mock mode). Other failures such as config/model pre-flight errors, `--dry-run`, or invocation errors can exit `1` without writing `BLOCKED.md` or opening a PR. |
| `run` is waiting for clarification | Can be `0`. Read `status` (`awaiting_clarification`) instead of treating exit `0` as done. |
| `watch` processed at least one failed item | `1` (`0` only when every processed item is `ok`). |

Checkpoint statuses and payloads:

- `clear` and `done` record progress; `clear` and `done` reset the stored error fingerprint for an existing run. For example: `copilot-deliver checkpoint --run feat-order-export --stage 0 --status clear --summary "Spec is clear" --spec docs/specs/order-export.md`.
- `needs_clarification` requires a non-empty questions array. Pass a JSON array with `--questions-json` (for example `[{"id":"q-403","question":"When GET /api/orders returns 403, what should the page do?","options":[{"label":"Hide summary and export","value":"hide","recommended":true},{"label":"Render an empty summary and disable export","value":"empty"}]}]`) or point `--questions-file` at a file containing that array.
- `contract_conflict` uses `--reason` and always writes `BLOCKED.md` and exits `3`.
- `failed` uses `--error` or `--error-file`; it tracks the normalized fingerprint and exits `3` only when the same fingerprint reaches the limit.
- `blocked` records a blocker without tripping the standalone breaker by itself.

Run statuses are `pending`, `running`, `awaiting_clarification`, `blocked`, `succeeded`, and `failed`. The `--json` output of `run` includes `status` and `state.runId` (plus `state.questions` when clarification is pending), and the auto-runner persists state under `.copilot-deliver/state/` (for example `.copilot-deliver/state/order-export-m3x9k2-a1b2c3.json`). A standalone UI `checkpoint` call does not necessarily create a state file.

**Two different repair limits:** the standalone `checkpoint` breaker uses consecutive identical failures (`runner.maxRepairRounds`, default 3; allowed range 1–10). Stage 2 in the auto-runner also has a cumulative limit of `maxRepairRounds × 2` repair rounds (default **6**). When the cumulative limit is reached, the auto-runner blocks the run and `run` exits `1`; it is not the checkpoint `3` path.

## When exit code 3 is returned, or a run blocks with BLOCKED.md

This is the circuit breaker. For the standalone `checkpoint` command, exit code `3` means the same normalized error fingerprint repeated `runner.maxRepairRounds` times (default **3**), or a frozen-contract conflict was recorded. `BLOCKED.md` is written at the repository root (or in the delivery worktree for an auto-runner run), committed to the delivery branch when applicable, and the checkpoint command exits with code `3`. In the auto-runner a blocker goes through the same report, but the `run` command itself exits `1`. Only blockers routed through the auto-runner's normal blocker flow write `BLOCKED.md` and attempt the draft `[BLOCKED]` PR; config/model pre-flight errors (`ConfigError`, `TrustBoundaryError`), `--dry-run` previews, or other failures outside that flow can exit `1` without creating `BLOCKED.md` or a PR—check the error and `status` first.

What to do:

1. **Stop the automated loop.** Do not keep retrying the same prompt; it will trip again with the same fingerprint. Do not continue automatically after exit code `3` or a blocked run.
2. **Read `BLOCKED.md`.** It records the stage, the problem type, the error output, attempted repair rounds, impacted acceptance criteria, and two decision options for a human.
3. **Bring in a human decision.** Choose a direction from the options, or decide the spec or contract needs a deliberate change. Changes to a frozen contract require human approval.
4. **Change the approach.** Check whether the error output points at a missing requirement, a mismatch between spec and contract, or an environment problem. Fix the root cause rather than repeating the same instructions, then re-run the gates including the audit: in a standard `init` project use `./scripts/verify.sh` (audit first, then verify); in the demo run `copilot-deliver verify --json` and `node scripts/audit-gate.mjs` as two separate gates.
5. **Make the task smaller if needed.** Split the spec into smaller acceptance criteria or a smaller feature and deliver them in separate runs. Small, verifiable increments rarely reach the breaker.

**The previous blocker record keeps the audit red.** In `enforce` mode, a non-empty `BLOCKED.md` makes `audit` report `blocked-file-present` as an error, so the next audit fails unless a valid active waiver covers it or the file is gone from the tree being audited. The auto-runner maps the same slug to the same worktree `.copilot-deliver/worktrees/<slug>` and branch `deliver/<slug>`, so switching source branches does not avoid it: a re-run starts from the old branch and the old `BLOCKED.md`. Have a human confirm the root cause is really fixed, then handle the old record through the normal path — delete or empty the stale `BLOCKED.md` in the delivery worktree, since only a non-empty file is reported — and re-run the gates. If you need to start over, remove the reused same-slug worktree and `deliver/<slug>` branch (or use a different spec slug) and start from an approved clean baseline; merely switching source branches still reuses the old worktree.

Raising `runner.maxRepairRounds` (allowed range 1–10) is not a substitute for understanding the failure; it only delays the same stop.

When the auto-runner escalates a blocker through its normal flow, it also attempts a draft `[BLOCKED]` pull request (simulated in mock mode). Review the draft branch and `BLOCKED.md`, then continue deliberately. In VS Code Agent UI, the agent stops and asks how to proceed.

## Three dispositions: clarification, contract conflict, verification failure

The examples below use the running spec `docs/specs/order-export.md`. UI/manual checkpoint examples use the hand-written run ID `feat-order-export`; in UI mode you answer the agent in the chat and do not use `--resume`. Only auto-runner runs use `--resume`: the auto-runner generates its own run ID, for example `order-export-m3x9k2-a1b2c3`, so read `state.runId` from its `--json` output and pass that value. In the demo repository `docs/specs/order-export.md` already exists; do not overwrite it. Its client work is based on `GET /api/orders`, and its Error state says that a 403 does not render the summary or the export control.

### 1. Waiting for clarification (not a failure)

Read this first: the 403 question used below is a hypothetical — the demo spec already defines the 403 behavior (no summary, no export control), so do not expect that question to come up in the demo. To look at an earlier run, read its state file under `.copilot-deliver/state/`; `run --json` starts a new delivery. And only resume a run whose recorded status is actually `awaiting_clarification`.

**Auto-runner mode: `run --json` starts a delivery and prints that delivery's result.** It is not a way to inspect an earlier run, and the CLI has no separate "show status" command.

```sh
copilot-deliver run docs/specs/order-export.md --json
```

The result can report `"status": "awaiting_clarification"` while the command exits `0`. Read `state.runId` and `state.questions` from the JSON. For a local spec run the questions are also written next to the state file, named after the real run ID (for example `.copilot-deliver/state/order-export-m3x9k2-a1b2c3-questions.md`); for an issue run they are posted as an issue comment. Resume that run with the run ID from the JSON output:

```sh
copilot-deliver run docs/specs/order-export.md --resume order-export-m3x9k2-a1b2c3 \
  --answer "When GET /api/orders returns 403, do not render the summary or export; that matches the spec's Error state."
```

`--resume` is the auto-runner recovery path: it loads the saved state file for that run ID, so pass the `state.runId` that the auto-runner printed. In UI mode there is nothing to resume — you answer the agent in the chat.

**UI/manual mode: the human answers the agent in the chat.** Here the agent records the same state and questions with `checkpoint`:

```sh
copilot-deliver checkpoint --run feat-order-export --stage 0 --status needs_clarification \
  --summary "403 handling is ambiguous" \
  --questions-json '[{"id":"q-403","question":"When GET /api/orders returns 403, what should the page do?","options":[{"label":"Hide summary and export","value":"hide","recommended":true},{"label":"Render an empty summary and disable export","value":"empty"}]}]' \
  --spec docs/specs/order-export.md
```

The `checkpoint` call records the receipt and questions; you read the questions and reply to the agent in the chat, and the agent continues the conversation there. `--resume` applies only to auto-runner runs, so in UI mode go back to the chat instead. Keep the hand-written UI ID for the checkpoint receipt only.

Illustrative example: Stage 0 asks how the page should handle a `403` from `GET /api/orders`. The question lists mutually exclusive options, a recommendation, and the risk — for example "do not render the summary and export control" (recommended, matching the demo spec's Error state) versus "render an empty summary and disable export". Read the questions and answer the ambiguity: in auto-runner mode resume the run as shown above, and in UI mode reply to the agent in the chat.

In auto-runner mode, `--resume` with `--answer` records the answer and re-enters Stage 0 from the start; the prompt includes the previous question and your answer, and Stage 0 can still decide it needs another clarification. For issue-based runs, `watch` auto-resumes clarified issues only from the issue author by default. A non-empty `runner.allowedAnswerAuthors` replaces that default: only replies from the listed authors are accepted, and the issue author is no longer accepted unless they are on the list too. Replies from everyone else are ignored.

### 2. Frozen contract conflict

Record a conflict through `checkpoint` with `--reason`:

```sh
copilot-deliver checkpoint --run feat-order-export --stage 2 --status contract_conflict \
  --reason "The export needs a new server field that is not in the frozen GET /api/orders contract" \
  --spec docs/specs/order-export.md
```

The command writes `BLOCKED.md` with problem type `contract-conflict`, records the run as `blocked`, and exits `3`. The example reason is illustrative; the demo spec's Frozen Contract says no new endpoints, fields, or schema changes are permitted, and CSV generation is client-side.

`BLOCKED.md` presents the two human options: update the frozen API/schema contract through the contract owner and human review, or narrow the spec to behavior the existing contract supports. Treat both as human decisions: do not edit `schemas/openapi.yaml` or `docs/specs/` from the implementer session or delivery branch. In the auto-runner, a `CONTRACT_CONFLICT:` detected in Stage 0, 1, or 2 escalates through the same blocker flow (worktree `BLOCKED.md`, committed branch, draft `[BLOCKED]` PR, `run` exit `1`).

### 3. Verification failure and the repair loop

For a failing `verify` or `audit` in Stage 2, record the failure with `--error` or `--error-file`:

```sh
copilot-deliver checkpoint --run feat-order-export --stage 2 --status failed \
  --error "verify: AC-2 expected the visible order rows in the exported CSV" \
  --spec docs/specs/order-export.md
```

The first failure below the limit exits `0` and records the fingerprint and attempted repair. When the same normalized fingerprint reaches `runner.maxRepairRounds` consecutively (default 3), `checkpoint` exits `3` and writes `BLOCKED.md`. In the auto-runner Stage 2 loop, different failures also accumulate against the cumulative limit (`maxRepairRounds × 2`, default 6); reaching it blocks the run and exits `1`.

In Stage 3, a failed deterministic evidence check, a failed verifier invocation, or a verifier returning `CHANGES_REQUESTED` becomes a `verification-error` blocker: `BLOCKED.md` in the worktree, a blocked draft `[BLOCKED]` PR, and `run` exiting `1`. A verifier verdict of `UNKNOWN` does not open a formal PR: the runner opens a draft PR marked `Awaiting human verifier sign-off`. Even when the run prints success, check the Draft PR's verification conclusion; if the machine-readable `Verdict: APPROVE` is missing, a human must confirm the result before treating the delivery as verified.

After fixing the root cause, re-run the gates, and include the audit: in a standard `init` project run `./scripts/verify.sh`, which runs `copilot-deliver audit` first and then `copilot-deliver verify`; in the demo run the two gates separately — `copilot-deliver verify --json` plus `node scripts/audit-gate.mjs`, the demo's audit entry point for demo UI runs, manual runs, and demo CI (the auto-runner audits natively). Then regenerate the evidence bound to the new commit and hand off to a new read-only verifier on a different model. Re-running the gates after a fix is usually a matter of tens of seconds to a few minutes for a small app, depending on your test suite (experience-based estimate).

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

Logs are redacted before they are written. Inspect them with `copilot-deliver logs` (CLI timeline), `copilot-deliver logs --errors`, or `copilot-deliver logs --hooks`, or export the full report with `copilot-deliver logs --export` (the export combines the error log, CLI timeline, and hook interceptions; `-o` saves it to a file). Add `--limit` to change the entry count (default 30) or `--json` for machine-readable output. Remember that non-export `--errors` and `--hooks` are separate commands: combining them without `--export` fails with `ConfigError`.

## First delivery: the config is not at the base ref yet

The scaffolded files (`.github/`, `scripts/verify.sh`, `.copilot-deliver.json`) and the spec only become part of the trusted base through a reviewed change, so land them first and have a human review them. Until the config exists at the base ref, run the bootstrap audit yourself and then the verification:

```sh
copilot-deliver audit --bootstrap
copilot-deliver verify
```

Nothing does that for you: the standard `scripts/verify.sh`, the generated CI workflow, and the auto-runner all run the plain `copilot-deliver audit`, where the first-delivery governance findings (`config-not-at-base-ref`, newly added protected-path files) still count as failures. In the demo, `node scripts/audit-gate.mjs` is the wrapper that applies the severity split for demo UI runs, manual runs, and demo CI; the auto-runner always audits natively.

## Common setup problems

| Symptom | What to check |
| --- | --- |
| `doctor` reports missing VS Code agent assets | Run `copilot-deliver init` in the project, or refresh managed files with `--force` (read the overwrite warning below first) |
| `doctor` says the VS Code CLI or `code chat --mode` is unavailable | Install the `code` command or upgrade VS Code; UI mode still works without it |
| Hooks fail with `node: not found` when launching VS Code from a GUI launcher | Start VS Code from a shell (`code .`) or expose `node` on the PATH the GUI sees; `doctor` warns about this |
| No handoff button appears in VS Code | Use the `deliver` custom agent in normal interactive mode, not Autopilot; enable `chat.agentHost.handoffs.enabled` and start a new chat after changing it |
| Headless `run` refuses to start | Set both `runner.implementerModel` and `runner.verifierModel` in `.copilot-deliver.json` to two different models. Missing/empty values raise `ConfigError`; equal values after trimming and ignoring case raise `TrustBoundaryError`. UI mode needs no model configuration. |
| Config validation and `doctor` pass, but VS Code still uses the implementer's model | The `vscode-agent` driver only passes `code chat -m` to select the chat mode/agent; it does not pass `--model`. Check the model picker in the implementer chat, then choose a different model in a fresh `deliver-verifier` chat. Only the `copilot-cli` path passes `--model` explicitly. |
| `audit` fails on `.github/`, `scripts/verify.sh`, or `tests/e2e/` | Distinguish anti-cheat from governance findings. On a first delivery, land the scaffold through human review and run `copilot-deliver audit --bootstrap` explicitly; in the demo use `node scripts/audit-gate.mjs` for demo UI runs, manual runs, and demo CI (governance-only findings are reported, not fatal). The auto-runner audits natively, so a governance finding fails that run. Newly added `tests/e2e/` tests are exempt from `protected-path-modified` only under the conditions in [Trust Boundaries & Gates](/copilot-deliver-guide/en/07-trust-boundaries-and-gates/). Do not stack a second audit with another base. |
| `audit` reports `blocked-file-present` | In `enforce` mode, a non-empty `BLOCKED.md` is still in the tree being audited (working tree or `HEAD`); without a valid active waiver the audit fails. Have a human confirm the blocker is resolved, then delete or empty that file and re-run the gates. The auto-runner reuses the same worktree for the same slug even if you switch source branches. |
| `verify` fails with zero tests or a forbidden pattern | Remove `--passWithNoTests`, `\|\| true`, and `--no-verify`; in CI remove `SKIP_TESTS`, `SKIP_E2E`, `SKIP_LINT`, `SKIP_VERIFY`, `SKIP_TYPECHECK`, `NO_VERIFY`, and `HUSKY=0`; fix the test command so it actually runs tests. Never skip tests to pass the gate. |
| Verifier reports `UNVERIFIED` or a Draft PR awaits sign-off | Check each AC's test and evidence in the manifest, regenerate evidence after fixing, and run a fresh verifier on a different model. Check the Draft PR's verification conclusion even if `run` reported success. |
| Hook or CLI actions behave oddly on an untrusted folder | First confirm the folder really comes from a source you trust. Only then grant Workspace Trust in VS Code and rerun `copilot-deliver doctor` |

### Before you run `init --force`

`--force` overwrites every existing managed file with a fresh template. That includes `.copilot-deliver.json` (so your model settings, waivers, protected paths, and runner options are reset), `.github/hooks/hooks.json`, the generated agents, instructions, skills, and prompts, `.github/workflows/copilot-deliver-ci.yml`, `.github/CODEOWNERS`, `docs/specs/_template.md`, `docs/feature-map.md`, and `scripts/verify.sh`. It preserves your existing `.vscode/settings.json` (writing recommended safe settings to `.vscode/settings.copilot-deliver.recommended.json` instead), merges `.gitignore`, and refreshes only the fenced copilot-deliver block inside `.github/copilot-instructions.md` while keeping surrounding content. Preview the forced overwrite plan with `copilot-deliver init --force --dry-run --json`: the same plan `init --dry-run` prints for a fresh setup, plus the files `--force` would overwrite. The preview writes no project file, but the CLI still appends its own diagnostic entries to `.copilot-deliver/logs/cli.jsonl` while diagnostic logging is on. Commit or back up local customizations before using `--force`. `init` also requires a `package.json` in the target directory.

## Wrap-up

For anything else, start with `copilot-deliver doctor --json` and `copilot-deliver logs --export`; those two outputs usually contain the facts needed to diagnose a problem or attach a cleanup report to an upstream issue in the [copilot-deliver repository](https://github.com/Torres7707/copilot-deliver). For gate details and model checks, see [Trust Boundaries & Gates](/copilot-deliver-guide/en/07-trust-boundaries-and-gates/).
