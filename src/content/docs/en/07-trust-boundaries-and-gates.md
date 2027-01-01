---
title: "Trust Boundaries & Gates"
description: "The trust model behind copilot-deliver gates: model configuration versus actual model switching, verify and audit checks, bootstrap scope, test protection, and hook enforcement."
order: 7
chapter: trust-boundaries
---

# Trust Boundaries & Gates

The pipeline is only useful if its checks cannot be talked out of enforcing. This chapter is a short tutorial summary of the trust model, written against copilot-deliver v0.1.2 (the version the demo repository pins; the upstream source checked for this chapter is the same). The exhaustive design reference lives in the upstream repository: see [Trust Boundaries: full design](https://github.com/Torres7707/copilot-deliver/blob/main/docs/trust-boundaries.md). Read it when you need the exact rules or are debugging an edge case; this page stays at the level you need to use the tool confidently.

## 1. Fail-closed gates

When an action is uncertain, malformed, or outside the allow-list, the gate denies it and returns guidance on how to proceed. The system does not interpret an unclear request as permission, and it does not degrade an error into a warning that lets the pipeline continue.

**What this means for you:** if something is denied or a stage stops, the message is telling you what input or step to fix. A closed gate is the intended behavior, not a bug.

## 2. Base-ref governance and bootstrap

Three gates read the configuration from three different places, so they do not always judge the same rules:

- **`audit`** takes the authoritative config — and the time-bounded waivers — from the merge-base of the base ref. A branch cannot grant itself a waiver or flip `mode` to `observe` and expect the change to be honored locally.
- **`verify`** loads the commands to run from `origin/main`, then from `main`, and falls back to the working tree only when the file exists in neither.
- **The `PreToolUse` hook** works from your current checkout: it always protects its built-in paths and adds the `protectedPaths` from the `.copilot-deliver.json` it finds at the repository root or in the current directory; with no config there it falls back to the default protected paths. The hook never reads the base ref.

For `audit`, if the config does not exist at the base ref yet, working-tree-only waivers and `mode: observe` are ignored and the default protected paths are always enforced.

**First delivery: what `--bootstrap` covers.** On a repository's first delivery PR, `.copilot-deliver.json` may not exist at the base ref yet. `copilot-deliver audit --bootstrap` (alias `--allow-missing-base-config`) is for exactly that window:

- It only takes effect while the config is missing at the base ref. Once `.copilot-deliver.json` exists at the base ref, `--bootstrap` is a no-op.
- It downgrades two governance findings to warnings: `config-not-at-base-ref` and newly added (`A`) protected-path files, such as the scaffolded `.github/` files, `scripts/verify.sh`, and the config itself.
- It does not soften anti-cheat rules. Deleted or weakened tests, tampered configs, and hand-edited generated artifacts stay fatal errors, and modifying or deleting a protected file that already exists at the base ref stays an error too.
- `audit` separates findings into `anti-cheat` and `governance` classes (`antiCheatOk`, `governanceOk`, `findingsByClass` in `--json`). Only `config-not-at-base-ref` and `protected-path-modified` count as governance; everything else is anti-cheat.

**First delivery, in order.** The scaffolded files (`.github/`, `scripts/verify.sh`, `.copilot-deliver.json`) and the spec only become part of the trusted base through a reviewed change, so land them first and have a human review them. While the config is still missing at the base ref, run the bootstrap audit yourself and then the verification: `copilot-deliver audit --bootstrap` followed by `copilot-deliver verify`. The standard `scripts/verify.sh`, the generated CI workflow, and the auto-runner all call the plain `copilot-deliver audit` without `--bootstrap`, so none of them downgrades those first-delivery findings for you.

**What this means for you:** adjustments to governance and protected files go through the normal human review path, not through the feature branch being delivered. Use `--bootstrap` only for the first-delivery window; do not treat it as a permanent way to silence protected-path findings.

## 3. Distinct-model, read-only verifier

Stage 3 is meant to run in a fresh context with read-only tools on a model separate from the implementer: the verifier gets no write, edit, or shell access, and the implementer must not self-verify or delegate verification to a subagent that would inherit its model. That separation is a precondition you arrange, not something the runner can prove — the default `vscode-agent` driver starts the verifier without a model id, so confirm the model's real selection in the interface (see section 4).

Under the `vscode-agent` driver only, the profile check runs inside Stage 3: after the deterministic evidence check passes and before the verifier is invoked, the runner validates `.github/agents/deliver-verifier.agent.md` against the base ref. The file must declare `strict-tools-list: true`, read-only `tools` (`read`, `search` only), and `model-policy: required`. The verifier agent deliberately pins no `model:` id; if one were pinned there, it would have to differ from the implementer model. This check is about the agent profile file, not proof of the model VS Code actually selects, so confirm the distinct model at handoff in the UI (see section 4).

**What this means for you:** in UI mode you must choose a different model at handoff; in headless mode `runner.verifierModel` and `runner.implementerModel` must both be set and differ so pre-flight passes, but under `vscode-agent` that still does not switch the model by itself—only `copilot-cli` passes `--model`. Do not use `runSubagent` or Autopilot for verification; that inherits the implementer's model and silently defeats the check.

## 4. No shipped model ID: config checks vs. the model actually used

copilot-deliver does not hard-code a model name. Available models differ by user, provider, and subscription, and a retired model id can make an agent unusable. Both runner model fields start empty and must be configured explicitly before a headless run.

### What the headless pre-flight checks

- Missing or empty `runner.implementerModel` / `runner.verifierModel` raises a `ConfigError` before Stage 0.
- Two values that are equal after trimming leading and trailing whitespace and ignoring case raise a `TrustBoundaryError` before Stage 0.
- The pre-flight runs for `copilot-deliver run` and `watch` with every driver (including mock), and even with `--dry-run`. The mock driver still enforces the two-model configuration (and does not push or comment anywhere real).

These checks validate the configuration values only; they do not prove which model VS Code actually selects in the chat.

### Where the configured model actually goes

- **`copilot-cli` path:** the Copilot CLI invocation is built with an explicit `--model` argument, so the configured model is passed to the tool. It is the only driver that passes a model flag; the mock driver still enforces the two-model pre-flight but simulates delivery offline without calling a real model or pushing.
- **`vscode-agent` path:** stages are dispatched with `code chat -m` (for example `code chat -m agent` or `code chat -m deliver-verifier`). Here `-m` selects the chat mode or custom agent, not a model id, and this driver never passes `--model`. Passing the pre-flight therefore proves only that the configuration is present and distinct; it does not prove which model VS Code actually selected. The PR body records the configured model strings, but under this driver they are metadata, not evidence of the live switch.
- **UI-only mode:** you do not need to set either field in `.copilot-deliver.json`; pick the models in VS Code.

### How to double-check the model switch in VS Code

1. Before sending `/deliver`, open the model picker in the chat and note which model the implementer session is using.
2. When the agent stops at `Pending read-only verifier`, start a fresh `deliver-verifier` chat (through the handoff button or a new chat). Open its model picker and explicitly choose a model different from the implementer's; confirm the chat header shows the selected model.
3. Keep the verifier session fresh and read-only. Do not verify inline in the implementer chat, in Autopilot, or through a subagent.
4. If you cannot confirm a different model, switch models and start a fresh verifier session instead of accepting the earlier review.

`copilot-deliver doctor` reports the `runner-models` configuration state, but passing `doctor` or config validation is not proof of the UI's live model selection.

**What this means for you:** you pick models that exist in your own catalog, and in UI mode you confirm the switch in the interface. A headless run fails fast if the two choices are missing or identical rather than silently falling back to one model; with `copilot-cli` the configured value is passed via `--model`, while with `vscode-agent` passing the pre-flight is not evidence that the live model changed.

## 5. PreToolUse enforcement is deterministic

The `PreToolUse` hook enforces protected paths, secret-file access, and risky commands with a quote-aware shell parser and audited allow-lists. It is not an LLM judgment about whether a command looks safe. Denials happen before the tool runs, a deny returns exit code `2`, and malformed hook input fails closed. Git reads on protected paths are allowed when every command segment is read-only, while mutations of protected paths, `git push`, force/hard resets, `.env*` reads other than `.env.example`, and file-mutating redirects into protected paths are denied. Redirecting output outside the repository (for example to `/tmp`) is allowed; a redirect that writes into the repository is denied when the same command also reads a protected path. The narrow exception for creating or appending brand-new `tests/e2e/` test files is described below.

**What this means for you:** policy does not depend on the agent's good intentions or on parsing natural language. Safe read-only commands are allowed through known patterns; mutations of protected paths and dangerous git operations are denied before execution.

## 6. Sanitized audit logs

Local diagnostics and hook interceptions are written as redacted JSONL records. Secrets, `.env*` paths, bearer tokens, and similar sensitive values are stripped before logging. Logging starts automatically when `.copilot-deliver.json` or `.copilot-deliver/` exists, and the optional deny webhook is off by default.

**What this means for you:** you can inspect or export a diagnostic report to debug a denial without pasting secrets into an issue. See [Troubleshooting](/copilot-deliver-guide/en/08-troubleshooting/) for the exact commands and log stream rules.

## What `verify` and `audit` actually check

These two commands are the local gates you run by hand and that CI pins. They answer different questions and return exit code `0` on pass and `1` on failure.

### `copilot-deliver verify`

`verify` runs the checks configured in `.copilot-deliver.json` (its commands are loaded from `origin/main` or `main` when the file exists there, otherwise from the working tree). It runs the configured command stages in order: `apiGen` (when the contract is generated from a schema), `typecheck`, `lint`, `test`, `build`, and `e2e`.

- It fails when a configured command uses a fake-green pattern: `--passWithNoTests`, `|| true`, or `--no-verify`.
- When running in CI (`CI=1` or `CI=true`), it refuses bypass environment variables: `SKIP_TESTS`, `SKIP_E2E`, `SKIP_LINT`, `SKIP_VERIFY`, `SKIP_TYPECHECK`, `NO_VERIFY`, and `HUSKY=0`.
- It fails when the test command exits `0` but the output reports zero tests executed.
- After a successful `apiGen`, it fails if generated artifacts were modified in the working tree.
- `--canary` (optionally with `--canary-file`) prepends a deliberate failure to an eligible `src/` file, reruns the test command, expects a non-zero exit, and restores the exact bytes and mode. A suite that stays green fails `verify`.
- `--json` returns `ok`, `stages`, `configSource`, and `testsRun`.

### `copilot-deliver audit`

`audit` is the zero-config anti-cheat diff audit. It compares the merge-base of the base ref (default `origin/main`, falling back to `main`; override with `--base`) against `HEAD` (override with `--head`). With the default `head` of `HEAD`, it includes uncommitted working-tree changes and untracked files.

It checks protected-path changes, test delta metrics, configuration weakening, spec evidence-mode downgrades, generated artifact drift, a non-empty `BLOCKED.md`, and waivers. The authoritative config comes from the merge-base, so a branch cannot redefine the rules for itself.

### Which script to run

- **Standard project generated by `init`:** `scripts/verify.sh` runs `copilot-deliver audit` and then `copilot-deliver verify "$@"`. You can run `./scripts/verify.sh`, or pass `--canary` as `./scripts/verify.sh --canary`.
- **Demo repository (`copilot-deliver-demo`):** the one official audit entry point is `node scripts/audit-gate.mjs`, which is what CI runs next to `copilot-deliver verify --json`. That script already invokes the native `copilot-deliver audit --bootstrap --json` and applies upstream's severity split: anti-cheat findings fail the gate, while governance-only findings are printed for `CODEOWNERS` review and do not block the delivery (exit `0`). Do not stack a second, differently scoped audit such as `copilot-deliver audit --base origin/main` on top of it; two audits with different scopes make the next decision ambiguous. Because the demo's `scripts/verify.sh` also bundles a native audit, in the demo run the two gates as `copilot-deliver verify` and `node scripts/audit-gate.mjs` rather than piling on audits. That wrapper is the demo repository's own convention for demo UI runs, manual runs, and demo CI; the auto-runner always runs the native `copilot-deliver audit` and never calls the wrapper, so a runner-driven delivery in the demo is judged by the native audit, where governance findings still count as failures.

### Test protection, new E2E tests, and skipped tests

- **Existing acceptance tests must not be weakened.** Do not alter existing tests to weaken assertions, skip cases, delete cases, or delete/rename test files away. For test files, hard hook protection applies only to paths matching `protectedPaths` (for example the default `tests/e2e/`); a test file outside `protectedPaths` is not automatically blocked by hooks when edited, but `audit` still checks changed test files and reports anti-cheat errors such as `test-file-deleted`, `test-cases-decreased`, `test-skips-increased`, `test-only-present`, `test-todo-increased`, `test-assertions-decreased`, and `suppression-comments-increased`.
- **Config weakening is blocked too.** Relaxing `tsconfig` strictness, weakening or disabling ESLint rules, broadening ESLint ignores, increasing test retries, lowering or removing coverage thresholds, disabling coverage, enabling `passWithNoTests`, or removing/tampering with critical package scripts is reported as anti-cheat.
- **New E2E tests may iterate within limits.** A test file under `tests/e2e/` that is absent from the delivery base ref can be created and iteratively edited during implementation: create it on disk first, then stage it with `git add tests/e2e/order-export.spec.ts` (`git add --dry-run` can probe a new path before it exists; a real `git add` needs the file on disk). Shell redirects (`>` / `>>`, including quoted heredocs) may create or append only such new test files. The `protected-path-modified` exemption applies only when the file is newly added (`A`), is a test file under `tests/e2e/`, and every configured `protectedPaths` pattern matching it is an E2E directory pattern (`tests/e2e` or `tests/e2e/**`). If you also protect a broader directory such as `tests/`, newly added E2E tests stay blocked by design. Within protected paths, existing base-ref tests remain strictly blocked from edit/delete/rename/move, and the AST checks still scan new E2E files for skips, focus, todos, and suppressions. Tests outside `protectedPaths` rely on `audit`'s test metrics rather than hook-level hard protection.
- **Skipping tests is forbidden.** Do not add `.skip`, `.fixme`, `.only`, or `.todo`, do not weaken assertions, and do not use `--passWithNoTests`, `|| true`, or `--no-verify` in configured commands. In CI, `verify` rejects the `SKIP_*` / `NO_VERIFY` / `HUSKY=0` bypass variables, and zero executed tests fail the gate.

### Evidence modes in the order-export example

The running example spec `docs/specs/order-export.md` already exists in the demo repository; do not overwrite it. It is not implemented yet, so it has no tests or evidence yet. Its four acceptance criteria are UI criteria by default, so a delivery would prove them with Playwright tests, screenshot hashes, and axe checks. Only a criterion that the spec explicitly marks as logic (for example `[logic] [sources: src/lib/format.ts]`) switches to unit-test plus coverage evidence. Do not downgrade an existing base-ref UI criterion to logic to avoid screenshots; `audit` reports that as `ac-evidence-mode-downgraded`.

**How long the gates take (experience-based estimate):** `audit` is a diff and AST pass and usually finishes in seconds; `verify` is dominated by the checks you configured, typically tens of seconds to a few minutes for a small app and longer for large E2E suites. Actual time depends on the repository, test suite, and machine.

## Local hooks vs. repository enforcement

The local hooks and CLI catch accidental agent mutations during a delivery. For production enforcement, pair them with GitHub branch protection or Rulesets on `main`, `CODEOWNERS` review on governance paths, and CI checks pinned in your workflow. The generated CI workflow runs the audit and verification gates on pull requests.

## Summary table

| Gate | Enforced by | Failure posture |
| --- | --- | --- |
| Fail-closed gates | CLI, hooks, checkpoint | Deny with guidance; stop the run |
| Base-ref governance | `audit` (merge-base), `verify` (`origin/main` → `main` → working tree), hook (local config + always-protected paths) | Reject branch-local overrides; `--bootstrap` only while the base ref has no config |
| Distinct-model verifier | Verifier profile check inside Stage 3 (`vscode-agent`), UI handoff | A precondition you arrange: pick a different model at handoff and confirm it in the interface |
| No shipped model id | Config schema, pre-flight, UI model picker | Refuse headless run until configured; confirm UI switch in the interface |
| `verify` | Base-ref config commands, CI bypass checks, zero-test and canary checks | Exit `1` on any failed stage or forbidden pattern |
| `audit` | Merge-base diff, AST/test rules, protected paths, waivers | Anti-cheat findings fatal; governance rules follow bootstrap/mode |
| PreToolUse enforcement | `.github/hooks/hooks.json` + quote-aware parser | Deny before execution (exit `2`) |
| Sanitized audit logs | Diagnostics and hook logger | Redact before writing |

## Want the full details

For implementation details, edge cases, and the complete rule set, read the upstream [Trust Boundaries](https://github.com/Torres7707/copilot-deliver/blob/main/docs/trust-boundaries.md) document. If a gate stopped you, continue with [Troubleshooting](/copilot-deliver-guide/en/08-troubleshooting/).
