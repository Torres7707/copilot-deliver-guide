---
title: "Trust Boundaries & Gates"
description: "A tutorial summary of the six trust-boundary mechanisms that keep copilot-deliver gates enforceable, with a link to the full upstream design."
order: 7
chapter: trust-boundaries
---

# Trust Boundaries & Gates

The pipeline is only useful if its checks cannot be talked out of enforcing. This chapter is a short tutorial summary of the trust model. The exhaustive design reference lives in the upstream repository: see [Trust Boundaries: full design](https://github.com/Torres7707/copilot-deliver/blob/main/docs/trust-boundaries.md). Read it when you need the exact rules or are debugging an edge case; this page stays at the level you need to use the tool confidently.

## 1. Fail-closed gates

When an action is uncertain, malformed, or outside the allow-list, the gate denies it and returns guidance on how to proceed. The system does not interpret an unclear request as permission, and it does not degrade an error into a warning that lets the pipeline continue.

**What this means for you:** if something is denied or a stage stops, the message is telling you what input or step to fix. A closed gate is the intended behavior, not a bug.

## 2. Base-ref governance

Protected paths, configuration, and waivers are evaluated against the trusted delivery base (`origin/main` or the merge-base), not just the current working tree. A branch cannot grant itself a waiver or flip `mode` to `observe` and expect the change to be honored locally.

**What this means for you:** adjustments to governance and protected files go through the normal human review path, not through the feature branch being delivered.

## 3. Distinct-model, read-only verifier

Stage 3 runs in a fresh context with read-only tools on a model separate from the implementer. No write, edit, or shell access is available to the verifier, and the implementer is forbidden from self-verifying or delegating verification to a subagent that would inherit its model.

**What this means for you:** in UI mode you must choose a different model at handoff; in headless mode `runner.verifierModel` must differ from `runner.implementerModel`.

## 4. No shipped model ID

copilot-deliver does not hard-code a model name. Available models differ by user, provider, and subscription, and a retired model id can make an agent unusable. Both runner model fields start empty and must be configured explicitly before a headless run.

**What this means for you:** you pick models that exist in your own catalog. A headless run fails fast if the two choices are missing or identical rather than silently falling back to one model.

## 5. PreToolUse enforcement is deterministic

The `PreToolUse` hook enforces protected paths, secret-file access, and risky commands with a quote-aware shell parser and audited allow-lists. It is not an LLM judgment about whether a command looks safe. Denials happen before the tool runs, and malformed hook input fails closed.

**What this means for you:** policy does not depend on the agent's good intentions or on parsing natural language. Safe read-only commands are allowed through known patterns; mutations of protected paths and dangerous git operations are denied.

## 6. Sanitized audit logs

Local diagnostics and hook interceptions are written as redacted JSONL records. Secrets, `.env*` paths, bearer tokens, and similar sensitive values are stripped before logging. The optional deny webhook is off by default.

**What this means for you:** you can inspect or export a diagnostic report to debug a denial without pasting secrets into an issue. See [Troubleshooting](/copilot-deliver-guide/en/08-troubleshooting/) for the exact commands.

## Local hooks vs. repository enforcement

The local hooks and CLI catch accidental agent mutations during a delivery. For production enforcement, pair them with GitHub branch protection or Rulesets on `main`, `CODEOWNERS` review on governance paths, and CI checks pinned in your workflow. The generated CI workflow runs the audit and verification gates on pull requests.

## Summary table

| Gate | Enforced by | Failure posture |
| --- | --- | --- |
| Fail-closed gates | CLI, hooks, checkpoint | Deny with guidance; stop the run |
| Base-ref governance | `audit`, `verify`, hooks | Reject branch-local overrides |
| Distinct-model verifier | Runner pre-flight, UI handoff, agent profile | Refuse to start or refuse approval |
| No shipped model id | Config schema and pre-flight | Refuse headless run until configured |
| PreToolUse enforcement | `.github/hooks/hooks.json` + quote-aware parser | Deny before execution |
| Sanitized audit logs | Diagnostics and hook logger | Redact before writing |

For implementation details, edge cases, and the complete rule set, read the upstream [Trust Boundaries](https://github.com/Torres7707/copilot-deliver/blob/main/docs/trust-boundaries.md) document.
