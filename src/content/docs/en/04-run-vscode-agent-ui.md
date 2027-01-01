---
title: "Run: VS Code Agent UI"
description: "Walk through an interactive delivery in VS Code using the deliver custom agent, from Workspace Trust to the verifier handoff."
order: 4
chapter: vscode-agent-ui
---

# Run: VS Code Agent UI

This mode runs the whole pipeline inside VS Code Chat using the `deliver` custom agent. It needs no model configuration in `.copilot-deliver.json`: you pick models in the VS Code UI. It does require you to stay present for clarification questions and for the final verifier handoff.

## Before you start

- You have run `copilot-deliver init` in the project (see [Quickstart](/copilot-deliver-guide/en/02-quickstart/)).
- You have a spec in `docs/specs/` (see [Write a Spec](/copilot-deliver-guide/en/03-write-a-spec/)).
- Your VS Code has GitHub Copilot Chat with custom agents enabled.

## Step 1: Open the project and grant Workspace Trust

Open the project folder in VS Code. If VS Code asks whether you trust the folder's authors, grant **Workspace Trust**. The delivery hooks execute local scripts from the repository, and an untrusted workspace prevents them from running normally.

Start VS Code from a shell (`code .`) if hooks report that `node` cannot be found; GUI launchers sometimes do not inherit your shell `PATH`. `copilot-deliver doctor` warns about this setup.

## Step 2: Select the deliver agent in normal interactive mode

Open Chat, switch to the **`deliver`** custom agent, and use the normal interactive chat mode.

> Do **not** use Autopilot. Autopilot suppresses interactive handoff buttons and `request_agent_handoff`, and typing `/deliver` inside generic Autopilot does not switch to the `deliver` custom agent.

## Step 3: Enable handoffs and start a fresh chat

Native handoff buttons require the VS Code setting:

```json
"chat.agentHost.handoffs.enabled": true
```

If you change this setting, open a **new chat session** afterwards so the updated setting takes effect.

## Step 4: Deliver the spec

With the `deliver` agent selected, enter:

```text
/deliver docs/specs/<feature>.md
```

The argument is the path to your feature spec. If you forget it, the agent asks for the spec path before writing code.

## What each stage looks like

| Stage | What the agent does | Observable output | Where it can stop |
| --- | --- | --- | --- |
| Stage 0 — clarification | Maps acceptance criteria, UI states, viewports, and contract; checks blindspots | A structured Stage 0 verdict with `status` (`clear`, `needs_clarification`, or `contract_conflict`) and a `checkpoint` receipt | Asks you a focused question if a blocking ambiguity exists |
| Stage 1 — failing tests | Writes failing acceptance tests for each `AC-n` (Playwright for `ui`, unit tests for `logic`) | Test files plus a Stage 1 `checkpoint` receipt | Stops if the frozen contract conflicts with the spec |
| Stage 2 — guarded implementation | Implements minimal code, then runs `copilot-deliver verify` and `copilot-deliver audit` | Gate results and a Stage 2 `checkpoint` receipt; `BLOCKED.md` and exit code `3` if the circuit breaker trips | Stops on exit code `3` with `BLOCKED.md` |
| Stage 3 — evidence + handoff | Generates the evidence manifest and reports the handoff status | Evidence traceability table plus the status `Pending read-only verifier` | Stops for the independent verifier handoff |

## Stop points and what to do

- **Stage 0 clarification questions:** answer the questions in chat. The agent does not write code until the ambiguity or contract conflict is resolved.
- **Stage 2 circuit breaker (`BLOCKED.md`):** if the same normalized error repeats three times or a contract conflict is detected, the run stops immediately. Read `BLOCKED.md`, pick a direction as a human, then continue from a fresh attempt or a smaller spec. See [Troubleshooting](/copilot-deliver-guide/en/08-troubleshooting/) for details.
- **Stage 3 `Pending read-only verifier`:** this is the normal end of the implementation session. Hand off to the read-only verifier in a fresh session with a different model; the agent must never self-verify or invoke the verifier as a subagent. Follow [Verifier Handoff](/copilot-deliver-guide/en/06-verifier-handoff/).

## Useful checks during the run

The agent runs the CLI in the integrated terminal. You can also run these yourself to inspect status:

```sh
copilot-deliver verify
copilot-deliver audit
copilot-deliver doctor
```

The agent records stage progress with `copilot-deliver checkpoint`. Exit code `3` from a checkpoint means `BLOCKED.md` has been written and the run should not continue automatically.

## Next

Continue with [Verifier Handoff](/copilot-deliver-guide/en/06-verifier-handoff/) to complete Stage 3, or compare this flow with the [Local Auto-Runner](/copilot-deliver-guide/en/05-run-local-auto-runner/).
