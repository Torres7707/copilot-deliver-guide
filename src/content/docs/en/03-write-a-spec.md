---
title: "Write a Spec"
description: "Author docs/specs/<feature>.md with acceptance criteria, evidence modes, UI states, viewports, and a frozen contract."
order: 3
chapter: write-a-spec
---

# Write a Spec

The spec is the input that makes the rest of the pipeline deterministic. A vague request produces vague tests and a blocked run; a concrete spec tells both the implementer and the verifier exactly what "done" means.

## Where specs live and where the template comes from

Feature specs live under `docs/specs/` with one file per feature, for example `docs/specs/order-export.md`.

`copilot-deliver init` writes the starting template to `docs/specs/_template.md`. That file is **generated** from the managed template source in the upstream repository; the upstream repository does not ship a static `docs/specs/_template.md` file. If you want to read or compare the template source, see [`src/init/templates.ts`](https://github.com/Torres7707/copilot-deliver/blob/main/src/init/templates.ts) in the copilot-deliver repository.

Copy the template to your feature file and edit it:

```sh
cp docs/specs/_template.md docs/specs/my-feature.md
```

The template has six sections. Fill in all of them before running `/deliver` or `copilot-deliver run`.

## Summary

Two or three sentences about the user problem and the expected outcome. Describe what the user needs, not which functions to edit.

```markdown
## Summary

Operators can export exactly the orders currently visible after filtering and searching,
so the downloaded CSV matches what is on screen.
```

## Acceptance Criteria

This is the core of the spec. Each acceptance criterion gets an ID such as `AC-1`, and every criterion must be verifiable by a test or artifact. Write observable outcomes, not implementation steps.

```markdown
## Acceptance Criteria

- **AC-1**: The summary bar shows the visible order count and total, and updates when filters change.
- **AC-2** [logic] [sources: src/csv.ts]: Fields containing commas, quotes, or newlines are quoted correctly.
```

### Evidence modes for acceptance criteria

Each acceptance criterion declares how it will be proven. There are two evidence modes:

| Mode | Declaration | What must exist to count as verified |
| --- | --- | --- |
| `ui` (default) | No annotation needed | A passing Playwright test, a screenshot hash, and zero axe accessibility violations |
| `logic` | `[logic] [sources: src/your-file.ts]` | A passing unit/component test whose **full test title** contains the `AC-n` token, plus a coverage report meeting the configured thresholds |

Notes on the modes:

- `ui` is the default for anything a user can see or interact with. The evidence is visual and accessibility-backed: Playwright result, screenshot hash, and axe result.
- `logic` is for pure logic such as parsing, formatting, validation, or rounding. Point `[sources: ...]` at the source files the criterion covers. The unit test title must contain the token `AC-n` (for example `AC-2`), and the coverage report must satisfy `evidence.unit.coverageThresholds` in `.copilot-deliver.json`. The defaults are 80% lines and 75% branches.
- The evidence mode belongs to the frozen spec. A `ui` criterion that exists on the trusted base ref cannot be downgraded to `logic` to avoid screenshots or axe checks.
- A pre-existing unrelated test that happens to contain the same `AC-n` string is not evidence; the assertions must actually exercise the wording of that criterion.

## UI States

For user interfaces, list how each state should render. The template prompts for four states:

- **Loading** — skeleton, spinner, or pending control behavior.
- **Empty** — copy and primary action when there are no records.
- **Error** — inline or banner messaging plus retry behavior for failures such as `401`, `403`, and `5xx`.
- **Success** — confirmation feedback and the final rendered state.

The Stage 0 blindspot pass and the verifier both check these states against the acceptance criteria.

## Responsive Viewports

The pipeline's evidence configuration defaults to two viewports:

- `1440x900` (desktop)
- `390x844` (mobile)

List the viewports that apply to your feature in the spec. Use the same values the evidence configuration expects.

## Frozen Contract

Record the endpoints, schemas, and shared types the feature relies on before implementation starts, for example:

```markdown
## Frozen Contract

- `GET /api/orders` returning `OrderList`; reuse `Order` from `schemas/openapi.yaml`.
- No new endpoints, fields, or schema changes are required or permitted.
- Contract edits are frozen during automated delivery; changes require human approval.
```

Once delivery starts, contract and spec files are protected. If implementation reveals that the contract must change, the run stops with a contract conflict (`BLOCKED.md`) rather than editing the frozen files. Changes require human approval.

## Out of Scope

Explicitly list what the delivery must not do. This keeps the implementer focused and gives the verifier a boundary to enforce.

```markdown
## Out of Scope

- Server-side export endpoints or scheduled exports.
- Additional export formats such as XLSX or PDF.
- Refactoring unrelated screens.
```

## Checklist before running

- Every acceptance criterion has an `AC-n` ID and describes an observable result.
- Each criterion has the right evidence mode: `ui` by default, `[logic] [sources: ...]` for pure logic.
- UI states cover loading, empty, error, and success.
- Both viewports are listed where the UI is responsive.
- The frozen contract is explicit about what may not change.
- Out-of-scope items prevent scope creep.

Next, run the spec in [VS Code Agent UI](/copilot-deliver-guide/en/04-run-vscode-agent-ui/) or with the [Local Auto-Runner](/copilot-deliver-guide/en/05-run-local-auto-runner/).
