---
title: "Write a Spec"
description: "Author docs/specs/<feature>.md with acceptance criteria, evidence modes, UI states, viewports, and a frozen contract."
order: 3
chapter: write-a-spec
---

# Write a Spec

The spec is the input that makes the rest of the pipeline deterministic. A vague request produces vague tests and a blocked run; a concrete spec tells both the implementer and the verifier exactly what "done" means. This chapter first walks through turning a request into an approved spec for order export, then goes section by section through the template `init` generates.

## Optional interview: turn a request into an approved spec

Before writing a spec, separate three things: **facts** you can verify in the repository, **decisions** the business side must make, and **assumptions** you are making for now. The requirements interview is optional, sits outside pipeline Stages 0–3, and does not replace Stage 0.

### Two paths

- **Demo path: `grill-spec`.** The demo repository adds `.github/skills/grill-spec/SKILL.md`, which interviews a PM or user and turns a one-line request into a confirmed spec ready for `docs/specs/`. Running `copilot-deliver init` in an ordinary project does **not** create this skill (it creates four delivery skills).
- **Hand-write path: ask the same questions yourself.** Without `grill-spec`, use `docs/specs/_template.md` as a guide, ask the business side, turn the answers into a complete draft, and write it to `docs/specs/order-export.md` by hand.
- **Already have an approved spec?** Skip the interview and go straight to `/deliver docs/specs/order-export.md`; Stage 0 still reviews that confirmed spec.

This chapter uses `docs/specs/order-export.md` as its running example. The demo repository already contains that file (a deliberately unimplemented order-export example), so **do not overwrite it**; use it as a reference or write your own spec at that path in an ordinary project.

### Investigate first, then ask in rounds

An interview is not a pile of questions up front. Investigate repository facts yourself first: existing specs, `docs/feature-map.md`, `schemas/openapi.yaml`, source code, tests, mock scenarios, and routes. Do not ask the business side for facts the repository already answers, and do not invent missing ones—say what you checked, then ask.

Order decisions as a dependency tree and ask in rounds: ask only questions whose prerequisites are settled. Number each question and give a **recommended answer with a reason**; a stakeholder reply of "yes" accepts the recommendation. Wait for that round's answers before asking the follow-up round that depends on them.

The example below is a **hypothetical** order-export request (not behavior of existing demo code; the recommended answers and details are teaching examples):

> Stakeholder: "Let me export orders as a spreadsheet."

**Round 1** settles scope by asking whether to export the current page or all filtered orders:

> **Q1: Export the current page, or every order matching the filter?**
>
> - Current page: only the page you are looking at; meaningless when there is no pagination.
> - Every order matching the filter: all orders that match the active status filter and search term.
>
> **Recommended: every order matching the filter.** Reason: operators usually want to work through the filtered result offline; the repository fact is that `GET /api/orders` accepts `status` and `q` and returns `OrderList`, with no pagination parameters.

After the answer "every order matching the filter," ask the dependent round about count limits, permissions, and failure behavior (still hypothetical; the business side owns the final choices and numbers):

> **Q2: What is the maximum number of rows per export?** Above the limit, should we truncate, reject with a message, or confirm first?
> **Recommended:** add no backend limit; generate the current result on the client. If the business needs a limit, ask for the exact row count and the over-limit message.
>
> **Q3: What should the page do when `GET /api/orders` returns 403?**
> **Recommended:** follow the order console's existing 403 behavior—do not render the summary bar or the export control (the demo's existing `order-export.md` already chooses this); the alternative is to keep the summary bar and disable only the export button with a no-permission explanation.
>
> **Q4: What happens on a 500 or when the export itself fails?**
> **Recommended:** in both 403 and 500 states, do not render the summary bar or export control and use the existing error panel with retry; a failed export should not leave a partial file and should explain why.

### Two confirmations before writing

Once the rounds are done, ask for two confirmations:

1. **First confirmation: restate scope and boundaries.** Put the agreed outcome back in plain language and ask the stakeholder to confirm, for example: "We export every order matching the current status filter and search term, with no pagination; no new backend endpoints or fields, and CSV generation stays on the client; row limit…; on 403 the summary bar and export control are not rendered; on 500 we use the existing error panel; no XLSX/PDF, server-side export, or export history. Did I get that right?" This step confirms shared understanding only; nothing is written yet.
2. **Second confirmation: complete draft and target path.** Show the complete, template-shaped draft with its title, status, owner, all six sections, and the target path (here `docs/specs/order-export.md`), and ask explicitly for approval. Write only after explicit approval; otherwise keep revising the draft.

### Complete template example

Target path: `docs/specs/order-export.md`. The draft below aligns with the demo's existing file of the same name and shows what the second confirmation should present. **The demo already has this file—do not overwrite it**; write to this path only when hand-writing in an ordinary project, and adjust the title, owner, and status to your repo conventions (the demo file uses `Status: Ready for delivery (not yet implemented)` and `Owner: @maintainers`).

```markdown
# Order Export

> Status: Draft
> Owner: @your-org/maintainers

## Summary

Operators can see an aggregate summary of the currently visible orders and export exactly those
orders to a CSV file. The summary and export follow the active status filter and search term.

## Acceptance Criteria

- **AC-1**: A summary bar above the order list shows the visible order count, summed order total, and summed item count, updating when the status filter or search term changes.
- **AC-2**: An "Export CSV" control downloads `orders.csv` with header `id,customer,email,status,itemsCount,total,createdAt`; data rows contain exactly the currently visible orders in display order.
- **AC-3**: CSV values containing commas, double quotes, or newlines are quoted and escaped so each value stays in one column.
- **AC-4**: When there are no visible orders, the export control is disabled with an accessible explanation; in loading, forbidden, and server-error states it is unavailable.

## UI States

- **Loading**: the summary bar and export control render as disabled placeholders until the list resolves.
- **Empty**: the summary bar shows zero counts; the export control is disabled with an accessible explanation.
- **Error**: in the 403 and 500 states the summary bar and export control are not rendered.
- **Success**: the summary bar shows live aggregates; the export control downloads the visible rows.

## Responsive Viewports

- `1440x900` (desktop)
- `390x844` (mobile)

## Frozen Contract

- Reuses the existing `GET /api/orders` contract and the `Order` schema from `schemas/openapi.yaml`.
- No new endpoints, fields, or schema changes are required or permitted.
- CSV generation happens entirely on the client.

## Out of Scope

- Server-side export endpoints, streaming, or scheduled exports.
- Additional export formats such as XLSX or PDF.
- Persisting export history or audit logs.
```

**Keep logic ACs distinct from the demo's UI ACs:** all four ACs in the demo's existing `docs/specs/order-export.md` use the default `ui` evidence mode (even AC-3 for CSV escaping is not tagged `[logic]`), so they are proven by Playwright tests, screenshot hashes, and axe checks. Do not treat the demo's four ACs as a logic example. If your own project classifies CSV escaping as a pure-logic AC, declare it like this:

```markdown
- **AC-3** [logic] [sources: src/lib/csv.ts]: CSV values containing commas, double quotes, or newlines are quoted correctly.
```

It then needs a unit test whose full title contains `AC-3` plus a coverage report instead of screenshots/axe. That is a decision for your new spec, not a reason to edit the demo's `order-export.md`.

### Protection rules and writing the spec

- `docs/specs/` and `schemas/` are protected during delivery: the `preToolUse` hook blocks writes to protected paths such as `docs/specs/`, and an approved spec in `docs/specs/` is frozen by sha for the run. Stage 0 reads it, Stages 1–2 cannot edit it, and a contract conflict stops with `BLOCKED.md` for human approval.
- If the hook blocks the agent from writing `docs/specs/order-export.md`, do not bypass the hook or loosen permissions. Hand the approved draft to someone authorized (the repo owner or the relevant CODEOWNERS reviewer) to commit through the normal review process, then start `/deliver`.
- Do not overwrite the demo's existing `docs/specs/order-export.md`; practice on a different target filename or in an ordinary project. The interview produces this one spec and should not touch application code, tests, schemas, config, or other specs.

## Where specs live and where the template comes from

Feature specs live under `docs/specs/` with one file per feature, for example `docs/specs/order-export.md`.

`copilot-deliver init` writes the starting template to `docs/specs/_template.md`. That file is **generated** from the managed template source in the upstream repository; the upstream repository does not ship a static `docs/specs/_template.md` file. If you want to read or compare the template source, see [`src/init/templates.ts`](https://github.com/Torres7707/copilot-deliver/blob/main/src/init/templates.ts) in the copilot-deliver repository.

Copy the template to your feature file and edit it. This chapter uses `docs/specs/order-export.md` throughout; the demo repository already has that file, so do not overwrite it there:

```sh
# In an ordinary project; do not run in the demo, which already has order-export.md
cp docs/specs/_template.md docs/specs/order-export.md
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

From the start of delivery, contract and spec files are protected. If implementation reveals that the contract must change, the run stops with a contract conflict (`BLOCKED.md`) rather than editing the frozen files. Changes require human approval.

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

Once the spec is approved and written (in the demo, use the existing `docs/specs/order-export.md` as-is—do not overwrite it), run `/deliver docs/specs/order-export.md` in the next chapter, [VS Code Agent UI](/copilot-deliver-guide/en/04-run-vscode-agent-ui/). Stage 0's `deliver-spec-seams` still checks the confirmed spec and frozen contract; the interview does not replace it. You can also continue with the [Local Auto-Runner](/copilot-deliver-guide/en/05-run-local-auto-runner/).
