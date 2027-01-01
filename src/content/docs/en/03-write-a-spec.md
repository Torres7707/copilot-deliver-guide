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

- **Demo path: `grill-spec`.** The demo repository adds a [`grill-spec` skill](https://github.com/Torres7707/copilot-deliver-demo/blob/7b32e370db99f25424be187669947f0c7c84c1c1/.github/skills/grill-spec/SKILL.md) at `.github/skills/grill-spec/SKILL.md`, which interviews a PM or user and turns a one-line request into a confirmed spec ready for `docs/specs/`. Running `copilot-deliver init` in an ordinary project does **not** create this skill (it creates four delivery skills).
- **Hand-write path: ask the same questions yourself.** Without `grill-spec`, use `docs/specs/_template.md` as a guide, ask the business side, turn the answers into a complete draft, and write it to `docs/specs/order-export.md` by hand.
- **Already have an approved spec?** Skip the interview and go straight to `/deliver docs/specs/order-export.md`; Stage 0 still reviews that confirmed spec.

This chapter uses `docs/specs/order-export.md` as its running example. The demo repository already contains that file (a deliberately unimplemented order-export example), so **do not overwrite it**; use it as a reference or write your own spec at that path in an ordinary project.

### Ask for the interview in plain language

`grill-spec` is triggered by an ordinary chat request, not by a command that writes files. Ask Copilot to run the interview and to hold off on any file write until you approve the draft:

```text
Use the grill-spec skill to interview me about this request before writing anything:
"Let me export orders as a spreadsheet."
Ask me numbered questions with a recommended answer, and do not create or modify any file until I approve the final draft.
```

The skill reads the repository first and asks second: it settles the facts it can find in the code, and only then sends the first frontier round of numbered questions with their recommended answers. It presents the complete draft in chat and writes to `docs/specs/` only after you approve that draft explicitly.

### Investigate first, then ask in rounds

An interview is not a pile of questions up front. Investigate repository facts yourself first: existing specs, `docs/feature-map.md`, `schemas/openapi.yaml`, source code, tests, mock scenarios, and routes. Do not ask the business side for facts the repository already answers, and do not invent missing ones—say what you checked, then ask.

Order decisions as a dependency tree and ask in rounds: ask only questions whose prerequisites are settled. Number each question and give a **recommended answer with a reason**; a stakeholder reply of "yes" accepts the recommendation. Wait for that round's answers before asking the follow-up round that depends on them.

The example below is a **hypothetical** order-export request (not behavior of existing demo code; the recommended answers and details are teaching examples):

> Stakeholder: "Let me export orders as a spreadsheet."

**Round 1** settles scope by asking whether to export the current page or every order matching the filter:

> **Q1: Export the current page, or every order matching the filter?**
>
> - Current page: the rows on screen right now.
> - Every order matching the filter: all orders the API returns for the active status filter and search term.
>
> **Recommended: the current page—the orders actually rendered on screen, in display order.** Reason: the rendered list is not the same set as the API's filtered result. `src/mocks/handlers.ts` filters the static `ORDERS` sample by `status` and `q`, but `src/App.tsx` puts orders created in this browser session in front of that result (`[...createdOrders, ...listState.orders]`), so a newly created order is rendered even when the active filter would not match it. Exporting the rendered rows keeps the CSV equal to the screen; exporting the API's filtered set would silently drop those rows.

After the answer to Q1, ask the dependent round about the exported columns, the permission to include them, the row limit, and what happens when the list request fails (still hypothetical; the business side owns the final choices and numbers):

> **Q2: Which columns does the CSV contain, may the `email` column be exported, and is there a row limit?** Above the limit, should we truncate, reject with a message, or confirm first?
> **Recommended:** export exactly the seven columns of a list row—`id,customer,email,status,itemsCount,total,createdAt`—with `email` included for every exported row, and only for rows the operator is already allowed to see; the export grants no access beyond the list. Add no row limit and no truncation: the CSV holds every rendered row. If the business later wants a cap, that is a new decision—get the exact row count and the over-limit message, and settle it before the draft is finalized instead of leaving a placeholder.
>
> **Q3: What should the page do when `GET /api/orders` returns 403?**
> **Recommended:** follow the order console's existing 403 behavior—do not render the summary bar or the export control (the demo's existing `order-export.md` already chooses this, and so does the draft's `Error` state below); the alternative is to keep the summary bar and disable only the export button with a no-permission explanation.
>
> **Q4: What should the page do when the `GET /api/orders` request returns 500?**
> **Recommended:** do not render the summary bar or export control and use the existing error panel with retry. That matches the draft's `Error` state below (unavailable in the 500 state, with the existing error panel and retry), and AC-4 already makes the export control unavailable in the server-error state, so the failure behavior is covered and needs no extra acceptance criterion. Keep this question scoped to the list request: how a client-side CSV generation fails is a separate decision and stays out of this spec.

### Two confirmations before writing

Once the rounds are done, ask for two confirmations:

1. **First confirmation: restate scope and boundaries.** Put the agreed outcome back in plain language and ask the stakeholder to confirm, for example: "We export the orders currently rendered on screen, in display order, including orders created in this session, which the console puts in front of the API's filtered list; the CSV has the seven columns `id,customer,email,status,itemsCount,total,createdAt`, with `email` included for rows you may already see and no access beyond the list; no row limit and no truncation; no new backend endpoints or fields, and CSV generation stays on the client; on 403 the summary bar and export control are not rendered; on a 500 we use the existing error panel with retry; no XLSX/PDF, server-side export, or export history. Did I get that right?" This step confirms shared understanding only; nothing is written yet.
2. **Second confirmation: complete draft and target path.** Show the complete, template-shaped draft with its title, status, owner, all six sections, and the target path (here `docs/specs/order-export.md`), and ask explicitly for approval. Write only after explicit approval; otherwise keep revising the draft.

**An open decision never enters the draft.** If a question is still unanswered — a row cap the business might still want, the exact copy of the error panel, an owner — the draft is not the final draft: keep asking in rounds until the answer is settled, and keep the file at `Status: Draft`. A placeholder such as "TBD", an ellipsis, or a question mark in a draft section means a round is still open; it is not a way to carry an undecided item into the complete draft.

### Complete template example

Target path: `docs/specs/order-export.md`. The draft below follows the demo's existing file of the same name and records the decisions this interview settled: export the rendered rows (including orders created in this session), fix the seven columns and the scope of `email`, and spell out the 500 state's existing error panel with retry. **The demo already has this file—do not overwrite it**; write to this path only when hand-writing in an ordinary project, and adjust the title, owner, and status to your repo conventions (the demo file uses `Status: Ready for delivery (not yet implemented)` and `Owner: @maintainers`).

```markdown
# Order Export

> Status: Draft
> Owner: @your-org/maintainers

## Summary

Operators can see an aggregate summary of the orders rendered in the list and export exactly those
rows to a CSV file, in display order. The export follows the rendered rows rather than the API's
filtered result, so orders created in this session are included as well.

## Acceptance Criteria

- **AC-1**: A summary bar above the order list shows the visible order count, summed order total, and summed item count, updating when the status filter or search term changes.
- **AC-2**: An "Export CSV" control downloads `orders.csv` with header `id,customer,email,status,itemsCount,total,createdAt`; data rows contain exactly the orders rendered in the list, in display order, including orders created in this session, and carry the email address of every exported row.
- **AC-3**: CSV values containing commas, double quotes, or newlines are quoted and escaped so each value stays in one column.
- **AC-4**: When the list renders no orders, the export control is disabled with an accessible explanation; in loading, forbidden, and server-error states it is unavailable.

## UI States

- **Loading**: the summary bar and export control render as disabled placeholders until the list resolves.
- **Empty**: the summary bar shows zero counts; the export control is disabled with an accessible explanation.
- **Error**: in the 403 and 500 states the summary bar and export control are not rendered; the 500 state uses the existing error panel with retry.
- **Success**: the summary bar shows live aggregates; the export control downloads the rendered rows.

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
- Exporting orders or customer fields the operator may not see.
```

In this example the rendered list has two sources: `src/mocks/handlers.ts` filters the static `ORDERS` sample by `status` and `q`, and `src/App.tsx` puts orders created in this session in front of that result. The rendered rows are therefore not the same set as the API's filtered result, which is why the draft exports what is rendered, in display order, and why the seven columns and the scope of `email` are settled explicitly instead of being assumed. The draft answers Q1–Q4 as they were recommended above.

**Keep logic ACs distinct from the demo's UI ACs:** all four ACs in the demo's existing `docs/specs/order-export.md` use the default `ui` evidence mode (even AC-3 for CSV escaping is not tagged `[logic]`), so a delivery of that spec would prove them by Playwright tests, screenshot hashes, and axe checks; the spec is not implemented yet, so it has no tests or evidence yet. Do not treat the demo's four ACs as a logic example. If your own project classifies CSV escaping as a pure-logic AC, declare it like this:

```markdown
- **AC-3** [logic] [sources: src/lib/csv.ts]: CSV values containing commas, double quotes, or newlines are quoted correctly.
```

It then needs a unit test whose full title contains `AC-3` plus a coverage report instead of screenshots/axe. That is a decision for your new spec, not a reason to edit the demo's `order-export.md`.

### Protection rules and writing the spec

- `docs/specs/` and `schemas/` are protected during delivery: the `preToolUse` hook blocks writes to protected paths such as `docs/specs/`, and the delivery rules freeze an approved spec in `docs/specs/` for the run. Stage 0 reads it, Stages 1–2 cannot edit it, and a contract conflict stops with `BLOCKED.md` for human approval. The freeze is enforced by the hook and the rules, not by a hash taken at delivery start: the spec's SHA-256 is computed in the evidence stage and recorded in the manifest as `specSha256`, where `copilot-deliver evidence --check` compares it against the file.
- If the hook blocks the agent from writing `docs/specs/order-export.md`, do not bypass the hook or loosen permissions. Hand the approved draft to someone authorized (the repo owner or the relevant CODEOWNERS reviewer) to commit through the normal review process, then start `/deliver`.
- After the approval, a human commits the spec and the `init` scaffolding before the delivery starts. Keep the worktree source and the audit baseline separate: the runner creates a fresh worktree from your current branch (or the current commit on a detached `HEAD`) and reuses an existing one for the same slug; its Stage 2 audit passes that current branch name (or detached SHA) as the base ref, while a standalone `copilot-deliver audit` defaults to `origin/main`, falling back to `main`. If the spec is committed on the current branch, a fresh worktree contains it; but a reused worktree keeps what it already has, and for a repo-local spec path the runner uses the worktree copy whenever that file exists there—even if it is stale—falling back to the source path only when the file is missing in the worktree. Before starting, check that the spec in the worktree matches the spec you intend to deliver, so the delivery and `copilot-deliver evidence --check --spec <path>` judge the same file.
- Do not overwrite the demo's existing `docs/specs/order-export.md`; practice on a different target filename or in an ordinary project. The interview produces this one spec and should not touch application code, tests, schemas, config, or other specs.

## Where specs live and where the template comes from

Feature specs live under `docs/specs/` with one file per feature, for example `docs/specs/order-export.md`.

`copilot-deliver init` writes the starting template to `docs/specs/_template.md`. That file is **generated** from the managed template source in the upstream repository; the upstream repository does not ship a static `docs/specs/_template.md` file. If you want to read or compare the template source, see [`src/init/templates.ts`](https://github.com/Torres7707/copilot-deliver/blob/main/src/init/templates.ts) in the copilot-deliver repository.

Copy the template to your feature file and edit it. Use `cp -n` so an existing file is never overwritten. This chapter uses `docs/specs/order-export.md` throughout; the demo repository already has that file, so do not overwrite it there:

```sh
# In an ordinary project; -n refuses to overwrite an existing file
cp -n docs/specs/_template.md docs/specs/order-export.md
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
