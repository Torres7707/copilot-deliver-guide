---
title: "What is copilot-deliver?"
description: "How copilot-deliver turns GitHub Copilot Agent work into a gated delivery pipeline, stage by stage."
order: 1
chapter: what-is
---

# What is copilot-deliver?

copilot-deliver turns GitHub Copilot Agent work into a gated delivery pipeline for software teams: **spec → controlled implementation → read-only verification → pull request**.

Instead of hoping an agent writes good code and remembers to test it, you give Copilot a written specification and let a sequence of deterministic gates move the work forward. Each stage produces something a human or the next stage can inspect: clarification answers, failing acceptance tests, a passing verification run, an evidence manifest, and an independent verifier verdict.

## The delivery pipeline

```text
spec / issue
  -> Stage 0: clarify blockers
  -> Stage 1: freeze the contract and add failing AC tests
  -> Stage 2: guarded implementation (3 identical failures -> BLOCKED.md)
  -> Stage 3: evidence + fresh cross-model read-only verifier
  -> pull request: AC <-> Test <-> Evidence <-> Status
```

### Stage 0: Clarify blockers

The workflow starts from a spec file under `docs/specs/` (or a GitHub issue for the auto-runner). Before writing code, the agent maps the acceptance criteria, UI states, viewports, and frozen contract, and runs a blindspot pass over error states, authorization, empty data, and similar edge cases.

- If the spec is clear, Stage 0 records a `clear` verdict and continues.
- If a blocking ambiguity exists, the agent asks focused questions with recommended options and stops until you answer.
- If the spec conflicts with the frozen contract, the run stops instead of inventing fields or endpoints.

### Stage 1: Freeze the contract and add failing tests

With the spec understood, the acceptance criteria become failing tests first. UI criteria get Playwright acceptance tests; pure-logic criteria declared as `[logic] [sources: ...]` get unit or component tests whose title contains the matching `AC-n` token. The contract files and spec are treated as read-only from this point on.

### Stage 2: Guarded implementation

The agent implements the smallest changes needed to make the failing tests pass, then runs the verification and audit gates. The repair loop is bounded: if the same normalized error fingerprint repeats three times (configurable through `runner.maxRepairRounds`), the circuit breaker trips.

When the breaker trips—or when the spec conflicts with the frozen contract—copilot-deliver writes `BLOCKED.md` at the repository root and stops with exit code `3`. A human decides the next step instead of letting the agent loop indefinitely.

### Stage 3: Evidence and independent verification

The implementation is converted into a deterministic evidence manifest that maps every acceptance criterion to its test, screenshot hash, accessibility result, and status. Then a fresh, read-only verifier running on a **different model** reviews the diff and evidence.

In the VS Code Agent UI the implementation stops at `Pending read-only verifier` and you complete the handoff interactively. In the local auto-runner the verifier session is started automatically with `runner.verifierModel`.

### Pull request: AC ↔ Test ↔ Evidence ↔ Status

When verification passes, the auto-runner opens a pull request whose body includes a traceability table for every acceptance criterion. Each row connects the criterion to its test, evidence artifacts, and status, so a reviewer can see what was proven rather than trusting a summary paragraph.

## How it differs from asking an AI to write code

1. **Fail-closed gates explain how to proceed.**
   When input is ambiguous or malformed, a gate stops the run and tells you what to fix. It does not guess, skip the check, or silently continue with a warning.
2. **Safety does not depend on the agent choosing to behave.**
   Protected paths, frozen contracts, and risky shell commands are enforced by `PreToolUse` hooks and the CLI—not by prompting the agent to be careful. The same audit and verification rules apply against a trusted base ref.
3. **A different model verifies, read-only.**
   The verifier runs in a fresh context on a model distinct from the implementer, with read-only tools. It can flag missing evidence as `UNVERIFIED` and request changes, and the implementer is forbidden from self-verifying.
4. **No MCP server or VS Code extension is required.**
   copilot-deliver scaffolds plain repository assets: configuration, hooks, agents, skills, a spec template, and a verification script. Both the interactive VS Code Agent UI and the local command-line runner work with that layout.

## Where to go next

- Start installing and initializing a project in [Quickstart](/copilot-deliver-guide/en/02-quickstart/).
- Learn what a good input looks like in [Write a Spec](/copilot-deliver-guide/en/03-write-a-spec/).
- Choose a run mode: [VS Code Agent UI](/copilot-deliver-guide/en/04-run-vscode-agent-ui/) or [Local Auto-Runner](/copilot-deliver-guide/en/05-run-local-auto-runner/).
- See the enforcement model summarized in [Trust Boundaries & Gates](/copilot-deliver-guide/en/07-trust-boundaries-and-gates/).
