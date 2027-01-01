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

Before the four stages there is an **optional preparation step**: turning a vague request into an approved spec. It is not part of the pipeline and does not replace Stage 0. The demo repository adds a `grill-spec` skill for this interview; `init` in an ordinary project generates only the four delivery skills, so you can hand-write a spec by asking the same questions; if you already have an approved spec, start directly at Stage 0. See [Write a Spec](/copilot-deliver-guide/en/03-write-a-spec/).

```text
optional interview (demo: grill-spec; otherwise hand-write)
  -> spec / issue
  -> Stage 0: clarify blockers
  -> Stage 1: check the already-frozen contract and add failing AC tests
  -> Stage 2: guarded implementation (3 identical failures -> BLOCKED.md)
  -> Stage 3: evidence + fresh read-only verifier
  -> pull request: AC <-> Test <-> Evidence <-> Status
```

### Stage 0: Clarify blockers

The workflow starts from a spec file under `docs/specs/` (or a GitHub issue for the auto-runner). From the start of delivery, the spec and contract files are treated as protected: the `PreToolUse` hook blocks writes to paths such as `docs/specs/` and `schemas/`, the delivery rules freeze the spec and the contract so the later stages cannot edit them, and Stage 0 inspects them read-only. No SHA is taken at delivery start; the spec's SHA-256 enters the record later, as `specSha256` in the evidence manifest. Before writing code, the agent maps the acceptance criteria, UI states, viewports, and frozen contract, and runs a blindspot pass over error states, authorization, empty data, and similar edge cases.

- If the spec is clear, Stage 0 records a `clear` verdict and continues.
- If a blocking ambiguity exists, the agent asks focused questions with recommended options and stops until you answer.
- If the spec conflicts with the frozen contract, the run stops instead of inventing fields or endpoints.

### Stage 1: Check the frozen contract and add failing tests

Stage 1 first checks the already-frozen contract against the spec, then turns each acceptance criterion into a failing test. UI criteria get Playwright acceptance tests; pure-logic criteria declared as `[logic] [sources: ...]` get unit or component tests whose full title contains the matching `AC-n` token. Contract files and the spec are read-only from the start of delivery; if the contract must change, the run stops for human approval instead of editing the frozen files itself.

### Stage 2: Guarded implementation

The agent implements the smallest changes needed to make the failing tests pass, then runs the verification and audit gates. The repair loop is bounded: Stage 2 stops after `runner.maxRepairRounds × 2` total rounds (6 by default), when `checkpoint` records the same normalized error fingerprint `runner.maxRepairRounds` times in a row (3 by default), or when the spec conflicts with the frozen contract. The breaker writes `BLOCKED.md` at the repository root and stops for a human instead of letting the agent loop indefinitely.

Read exit codes per command rather than treating every non-zero exit the same way:

| Command | Exit code and what to check |
| --- | --- |
| `checkpoint` | Same normalized fingerprint reaches the limit, or `contract_conflict` is recorded: writes `BLOCKED.md` and exits `3`; a normal checkpoint exits `0` |
| `run` | Run blocked (breaker, contract conflict, verification failure, etc.) or errored: exit `1` |
| `watch` | Any processed run failed or was blocked: exit `1`; the plain output is only a one-line summary, so read `watch --json` for the per-item status |
| Waiting for clarification | `run`/`watch` may exit `0`, but the status is `awaiting_clarification`; still read the status and the questions file or Issue reply—`0` does not mean delivered |

Plain `watch` output is only a summary line (`Watch completed after N iteration(s), M item(s).`, or `Watch failed after N iteration(s), M item(s).` when the result is not ok). To see what happened to each item, run `watch --json` and read `processed[].status` (`pending`, `running`, `awaiting_clarification`, `blocked`, `succeeded`, `failed`), or read the run state file under the runner's state directory (`.copilot-deliver/state/` by default). A summary line and a `0` exit code say nothing about the individual items.

### Stage 3: Evidence and independent verification

The implementation is converted into a deterministic evidence manifest that keeps each acceptance criterion's evidence mode separate: `ui` criteria map to a Playwright test, screenshot hash, and axe accessibility result; `logic` criteria map to a passing unit or component test whose full title contains `AC-n` plus a coverage report. Every criterion records its test or artifact, evidence mode, and status. The manifest also records the spec's SHA-256 as `specSha256`, so `copilot-deliver evidence --check` can prove the delivered spec is the one the evidence was produced from. Then a fresh, read-only verifier reviews the diff and evidence.

The per-criterion status in the manifest is a mechanical check, not proof that the criterion is met: `verified`, `failed`, or `unverified`. A `ui` criterion is marked `verified` when it has at least one mapped test and no recorded failure applies—a mapped test that is not `passed`, a referenced screenshot or axe artifact that is missing or invalid, or reported axe violations. It does not require a screenshot attachment or an axe source at all: a passing mapped test with no screenshots and no axe attachment can still be marked `verified`. In both the VS Code Agent UI and headless runs, do not treat `verified` as proof: inspect the real artifacts (screenshots and axe results for each required state and viewport) and read the bound assertions yourself. A criterion with no mapped Playwright test is `unverified`, while a non-passing mapped test, a missing or invalid referenced artifact, or a reported axe violation makes it `failed`. A headless run can still print a summary, so read each criterion's status rather than the summary line.

In the VS Code Agent UI the implementation stops at `Pending read-only verifier`; you complete the handoff interactively and confirm in the model picker that the verifier uses a different model from the implementer. In the local auto-runner the verifier session starts automatically; see the next section for how models are checked.

### How models are configured and verified

- copilot-deliver ships no model IDs: `.copilot-deliver.json` leaves `runner.implementerModel` and `runner.verifierModel` blank by default.
- **VS Code Agent UI mode** needs neither field; pick and switch models in the UI.
- **Headless `run` / `watch`** (including the `mock` driver) checks the model configuration before starting: missing or whitespace-only values raise `ConfigError`; two values that match after trimming and ignoring case raise `TrustBoundaryError`.
- The default `vscode-agent` driver dispatches stages with `code chat -m <mode>`, where `-m` selects the agent or mode, not the model. Passing config validation therefore only proves two distinct model names are filled in—it does **not** prove VS Code actually switched models. After handoff, confirm the active model in the chat model picker or session header and make sure it differs from the implementer model.
- Only the `copilot-cli` driver passes the configured values explicitly as `--model` to the implementer and verifier. The `mock` driver performs the same configuration check, but it is an offline simulation that neither calls a real model nor pushes.

### Pull request: AC ↔ Test ↔ Evidence ↔ Status

When verification passes, the auto-runner opens a pull request whose body includes a traceability table for every acceptance criterion. Each row connects the criterion to its test, evidence artifacts, and status, so a reviewer can see what was proven rather than trusting a summary paragraph.

## How it differs from asking an AI to write code

1. **Fail-closed gates explain how to proceed.**
   When input is ambiguous or malformed, a gate stops the run and tells you what to fix. It does not guess, skip the check, or silently continue with a warning.
2. **Safety does not depend on the agent choosing to behave.**
   Protected paths, frozen contracts, and risky shell commands are enforced by `PreToolUse` hooks and the CLI—not by prompting the agent to be careful. The same audit and verification rules apply against a trusted base ref.
3. **An independent read-only verifier checks the evidence.**
   The verifier runs in a fresh context with read-only tools. Headless runs require two distinct configured models, and `copilot-cli` passes them explicitly with `--model`; on the VS Code UI / `vscode-agent` path you select and confirm the verifier model in the UI. It can flag missing evidence as `UNVERIFIED` and request changes, and the implementer is forbidden from self-verifying.
4. **No MCP server or VS Code extension is required.**
   copilot-deliver scaffolds plain repository assets: configuration, hooks, agents, skills, a spec template, and a verification script. Both the interactive VS Code Agent UI and the local command-line runner work with that layout.

## Two run modes: VS Code Agent UI and the local Auto-Runner

| | VS Code Agent UI (`vscode-ui`) | Local Auto-Runner (`vscode-agent` / `copilot-cli`) |
| --- | --- | --- |
| Entry | Select the `deliver` agent and run `/deliver docs/specs/order-export.md` | `copilot-deliver run docs/specs/order-export.md` or `watch` |
| Workspace | Current checkout and branch | Isolated worktree under `.copilot-deliver/worktrees/`, created from the current branch (or detached `HEAD`) and reused when it exists. For a real PR, start from a pushed target branch: detached `HEAD` passes a SHA as `--base`, so PR creation can fail after push |
| Model setup | Pick a different verifier model in the UI and confirm the active model after handoff | Configure two distinct models; `copilot-cli` passes `--model` explicitly, while `vscode-agent` needs confirmation in the UI |
| Handoff | Start `/deliver` manually and confirm the verification handoff | `code chat` dispatches stages; the verifier gets a fresh session |

In short: UI mode is you clicking through VS Code and handing off verification manually; the Auto-Runner runs from the command line and hands off automatically, so it fits background use. Both modes share the same flow and gates; the difference is who presses the button.

Two limits of the Auto-Runner are worth knowing before the first run. It does not install your project dependencies or browser binaries: install them yourself (including the Playwright browsers) before the run, or the verification and evidence stages fail for lack of a tool. And Stage 2 runs copilot-deliver's own audit against the base ref—it never calls a project-specific wrapper, so a repository that ships its own audit gate (like the demo's `scripts/audit-gate.mjs`) keeps that gate in its own CI.

## A quick time expectation

A first delivery usually takes **hours** (an experience-based estimate, not a hard promise): Stage 0 and Stage 1 usually take minutes; Stage 2 depends on feature size and can take tens of minutes to hours; Stage 3 takes minutes. UI mode adds waiting time because you confirm handoffs manually; later deliveries in the same repository are usually faster. See [Quickstart](/copilot-deliver-guide/en/02-quickstart/) for a stage-by-stage table.

## What it does not do

- It does not merge automatically or push directly to `main`.
- Local hooks only block mistakes; real production enforcement still needs GitHub Rulesets, branch protection, `CODEOWNERS`, and CI checks.

## Where to go next

- Start installing and initializing a project in [Quickstart](/copilot-deliver-guide/en/02-quickstart/).
- Learn what a good input looks like in [Write a Spec](/copilot-deliver-guide/en/03-write-a-spec/).
- Choose a run mode: [VS Code Agent UI](/copilot-deliver-guide/en/04-run-vscode-agent-ui/) or [Local Auto-Runner](/copilot-deliver-guide/en/05-run-local-auto-runner/).
- See the enforcement model summarized in [Trust Boundaries & Gates](/copilot-deliver-guide/en/07-trust-boundaries-and-gates/).
