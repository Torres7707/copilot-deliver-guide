---
title: "Verifier Handoff"
description: "Understand the Pending read-only verifier stop, how UI and auto-runner modes hand off to a different model, and how failed verification returns to implementation."
order: 6
chapter: verifier-handoff
---

# Verifier Handoff

Every delivery ends Stage 3 with the same safety property: the implementation is reviewed by a **fresh, read-only verifier running on a different model** from the implementer. The handoff is where that property is either preserved or accidentally defeated.

## Why implementation stops at `Pending read-only verifier`

The implementer has full context of what it wrote and why. Asking it to verify its own work on the same model is self-review, not independent evidence. Stopping at `Pending read-only verifier` exists to guarantee three things:

1. **Fresh context** — the verifier starts a new session and does not inherit the implementer's conversation.
2. **Different model** — a model from a separate choice reviews the diff and evidence.
3. **Read-only tools** — `deliver-verifier` only has read and search access; it cannot edit files, run shell commands, or write commits.

For these reasons, the implementer must never self-report `Verdict: APPROVE`, must never invoke `deliver-verifier` via `runSubagent` or a background subagent, and must never run verification inline inside its own session or an Autopilot run. A subagent inherits the implementer's model, which silently defeats the distinct-model guarantee.

## Handoff in VS Code Agent UI

When the `deliver` agent reaches the end of Stage 3, it reports `Pending read-only verifier` and stops. Complete the handoff in the UI:

1. Use the handoff button (**Hand off to read-only deliver-verifier**) in the chat, or accept the `request_agent_handoff` prompt if the VS Code agent runtime offers it.
2. Confirm the switch to the `deliver-verifier` agent.
3. In the agent/model picker, select a **different model** from the one the implementer used. The verifier agent deliberately pins no model id, so this selection is yours to make.
4. Send the verification request. The verifier reads the diff, the spec, and the evidence manifest, then emits a structured verdict.

If no handoff button appears, check that you are running the `deliver` custom agent in normal interactive mode (not Autopilot) and that `chat.agentHost.handoffs.enabled` is enabled; after changing that setting, open a new chat. As a fallback, open a fresh chat, select `deliver-verifier`, choose a different model, and ask it to review the diff and evidence.

## Handoff in the Local Auto-Runner

In headless mode the runner performs the handoff itself:

- It starts a **fresh session** for Stage 3 (never resuming the implementer session).
- It invokes the verifier with `runner.verifierModel`, which must differ from `runner.implementerModel`.
- It verifies the verifier profile before Stage 0 and denies write-capable tools for the verification invocation.
- It snapshots the worktree before and after verification. If the verifier changed any file, the runner throws a trust-boundary error instead of accepting the result.

There is nothing to click: the handoff is automatic, and the outcome appears in the run result, logs, and pull request.

## What the verifier reports

The verifier emits:

- `Verdict: APPROVE` or `Verdict: CHANGES_REQUESTED`.
- An evidence table mapping every acceptance criterion: `| AC | Test | Screenshot | Status | Notes |`.
- Findings ranked by severity (`blocker`, `major`, `minor`) with file paths and line references.
- A merge danger rating and rollback guidance.

A criterion without concrete passing test or artifact evidence is marked `UNVERIFIED`. If any criterion is `UNVERIFIED` or failed, the verdict must be `CHANGES_REQUESTED`.

## When verification fails: returning to implementation

### In VS Code Agent UI

1. **Discover the failure:** read the verifier's verdict line and findings. Look for `UNVERIFIED` acceptance criteria and any `blocker` findings in the evidence table.
2. **Return to the implementation session** (the `deliver` agent session for the same spec). Address each finding: add or fix tests, fix production code, regenerate evidence, and re-run `copilot-deliver verify` and `copilot-deliver audit`.
3. **Hand off again to a fresh verifier session** on a different model. Do not continue in the old verifier chat, and do not ask the implementer to approve its own fix.

### In the Local Auto-Runner

- A `CHANGES_REQUESTED` verdict is treated as a blocked outcome: the runner records the blocker, writes `BLOCKED.md` in the delivery worktree, commits it to the delivery branch, and opens a draft PR (`[BLOCKED] ...`) describing the failed gate and verifier finding.
- The PR body and `BLOCKED.md` are how you discover what failed. Inspect the run result or the generated logs (`copilot-deliver logs --errors`) for context.
- Review the draft branch, fix the findings (or adjust the spec if the requirement itself was wrong), and start a new run or revive the delivery branch. A fixed delivery must go through a fresh verifier session again.

If Stage 3 produced no machine-readable verdict at all, the auto-runner does not upgrade it to approval: it opens a draft PR marked **Awaiting human verifier sign-off** so a person can review manually.

## The cost of manual handoff vs. automation

In UI mode, the handoff has a human cost: you must notice the stop, confirm the switch, remember to select a different model, and carry enough context to judge the verifier's findings. It is a few clicks and a short wait, but it is easy to skip the model switch—which is exactly what the stop exists to prevent.

In Auto-Runner mode, that entire step is scripted: a fresh verifier session is created with `runner.verifierModel`, and the verdict drives the PR outcome. The trade-off is that a failed verification produces a blocked draft PR and `BLOCKED.md` rather than a conversational loop, so a human still decides how to proceed.

The main time difference between modes is this handoff and the Stage 0 question loop; see the duration estimates in [Quickstart](/copilot-deliver-guide/en/02-quickstart/).
