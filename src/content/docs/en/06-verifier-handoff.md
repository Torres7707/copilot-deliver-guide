---
title: "Verifier Handoff"
description: "Understand the Pending read-only verifier stop, UI and auto-runner handoffs and how to confirm the real model, evidence requirements versus mechanical checks, failed-verification fixes, and demo audit differences."
order: 6
chapter: verifier-handoff
---

# Verifier Handoff

Every delivery ends Stage 3 with the same intent: the implementation is reviewed by a **fresh, read-only verifier**, configured to run on a model of its own rather than the implementer's. The handoff is where that intent is either preserved or accidentally defeated—and with the default driver, the model that actually ran is something you have to confirm before you trust the verdict.

The running example is `docs/specs/order-export.md`. In the demo repository that file already exists and must not be overwritten; it is an unimplemented UI spec (`Status: Ready for delivery (not yet implemented)`), so it has no tests or evidence yet. Its AC-1 through AC-4 are UI criteria that a delivery would check with Playwright and axe, and the order-export evidence shown in this chapter is hypothetical; the demo's existing tests and CI verify the orders console (`orders-console`), not `order-export`, and their AC numbers cannot be reused for it. The logic-evidence example below uses a separate new spec for a pure function and is explicitly for a new project, not a change to the demo spec.

## Why implementation stops at `Pending read-only verifier`

The implementer has full context of what it wrote and why. Asking it to verify its own work on the same model is self-review, not independent evidence. Stopping at `Pending read-only verifier` exists to establish three things:

1. **Fresh context** — the verifier starts a new session and does not inherit the implementer's conversation.
2. **Different model** — the verifier must run on a model other than the implementer's. In UI mode you pick it in the model picker; in headless mode the runner only checks that the configured pair differs, so someone still has to confirm the model the session really used.
3. **Read-only tools** — `deliver-verifier` only has read and search access; it cannot edit files, run shell commands, or write commits.

For these reasons, the implementer must never self-report `Verdict: APPROVE`, must never invoke `deliver-verifier` via `runSubagent` or a background subagent, and must never run verification inline inside its own session or an Autopilot run. A subagent inherits the implementer's model, which silently defeats the distinct-model property. Likewise, do not ask the read-only verifier to run shell commands or evidence commands: the implementer runs tests, gates, and evidence generation before the handoff, and the verifier only reads the spec, diff, manifest, and test files.

## Handoff in VS Code Agent UI

When the `deliver` agent reaches the end of Stage 3, it reports `Pending read-only verifier` and stops. Complete the handoff in the UI:

1. Use the handoff button (**Hand off to read-only deliver-verifier**) in the chat, or accept the `request_agent_handoff` prompt if the VS Code agent runtime offers it.
2. Confirm the switch to the `deliver-verifier` agent.
3. In the agent/model picker, select a **different model** from the one the implementer used and confirm the picker now shows it. The verifier profile deliberately pins no model id, so this selection is yours to make; the UI selection is what actually takes effect.
4. Send the verification request. The verifier reads the diff, the spec, the evidence manifest, and the bound test files, then emits a structured verdict.

If no handoff button appears, check that you are running the `deliver` custom agent in normal interactive mode (not Autopilot) and that `chat.agentHost.handoffs.enabled` is enabled; after changing that setting, open a new chat. As a fallback, open a fresh chat, select `deliver-verifier`, choose a different model, and ask it to review the diff and evidence.

## Handoff in the Local Auto-Runner

In headless mode the runner performs the handoff itself:

- It starts a **fresh session** for Stage 3 (never resuming the implementer session).
- It invokes the verifier with `runner.verifierModel`, which must differ from `runner.implementerModel`; that pair is validated before Stage 0 (`ConfigError` when missing, `TrustBoundaryError` when equal ignoring case and surrounding whitespace). That check is a precondition, not proof: the default driver still does not forward the model to VS Code.
- Stage 3 runs in this order: generate deterministic evidence and block if it is not all verified; check the verifier profile **only when the driver is `vscode-agent`**; snapshot the worktree; invoke the verifier read-only; snapshot the worktree again and reject any change.
- A `CHANGES_REQUESTED` verdict becomes a blocked outcome; a missing machine-readable verdict becomes a draft PR awaiting human sign-off.

### Profile check and snapshot guard

Only the `vscode-agent` driver runs the profile check, and it runs inside Stage 3 before verification (not before Stage 0). It requires `.github/agents/deliver-verifier.agent.md` in the worktree, rejects it if it differs from the base ref, validates the YAML frontmatter (`strict-tools-list: true`, `model-policy: required`), allows only `read` and `search` in `tools`, and rejects a pinned `model` equal to the implementer model. The `copilot-cli` and `mock` drivers skip this profile check; `copilot-cli` receives `--deny-tool` flags for write and shell tools, while `mock` is only a simulation.

Before and after the verifier call, the runner snapshots the worktree's git status entries, ignored-file list, and the content hashes of those paths. The handshake directories `.copilot-deliver/stages/`, `.copilot-deliver/signals/`, `.copilot-deliver/state/`, `.copilot-deliver/logs/`, and `.copilot-deliver/hooks/` are excluded so the runner's own coordination files do not trip the comparison. Other changed or ignored paths in those lists—including `.copilot-deliver/evidence/` when present—are compared, and any difference raises `TrustBoundaryError` instead of accepting the result. This is a snapshot of status, changes, and ignored files, not a full filesystem monitor.

As in Chapter 05, remember that the default `vscode-agent` driver sends `code chat -m deliver-verifier` (mode/agent, not model) and does not pass the configured model as a CLI flag. The configured pair is validated and recorded in the PR body, but that alone does not prove the model switched. Confirm the actual model in the VS Code chat used for the run, or use `--driver copilot-cli`, which passes `--model` explicitly.

There is nothing to click: the handoff is automatic, and the outcome appears in the run result, logs, and pull request. What stays manual is the model: with the default driver, confirm which model the verifier session actually used before you treat its verdict as independent. If Stage 3 produced no machine-readable verdict at all, the run still reports `status: succeeded` and exits 0, but it opens a **draft** PR titled `[Awaiting Verifier Sign-Off] ...` with an awaiting-human-sign-off banner. Success means the pipeline finished, not that approval was granted; inspect the PR and verifier summary.

## What the verifier reports

The verifier emits:

- `Verdict: APPROVE` or `Verdict: CHANGES_REQUESTED` (as a verdict line or JSON).
- An evidence table mapping every acceptance criterion: `| AC | Test | Screenshot | Status | Notes |`.
- A minimal visual summary of at most five short bullets covering scope and changed behavior, plus a concise flow or file-impact map when helpful.
- Findings ranked by severity (`blocker`, `major`, `minor`) with file paths and line references.
- A merge danger rating (`LOW`, `MEDIUM`, or `HIGH`) with reasons, and rollback guidance.

A criterion without concrete passing test or artifact evidence is marked `UNVERIFIED`. If any criterion is `UNVERIFIED` or failed, the verdict must be `CHANGES_REQUESTED`. The verifier also checks scope, working-tree cleanliness, and the **test assertions** themselves: a test whose title merely contains `AC-n` but does not assert the criterion's behavior is not evidence. This is why the verifier is read-only and needs no shell: the implementer supplies the spec, the diff, and the finished evidence manifest.

## Evidence and its integrity check

Evidence mode comes from the frozen spec. A `ui` criterion (the default) needs a passing Playwright test, screenshots with recorded SHA-256 hashes (the demo runs desktop 1440x900 and mobile 390x844), and zero axe violations. The demo's `docs/specs/order-export.md` is exactly this kind of UI-only spec, with no logic criteria.

Keep the requirement and the mechanical check apart. The requirement is what the project owes: the Playwright run has to go through a reporter that records the test, its AC mapping, its screenshots, and its axe result. The demo wires `copilot-deliver/playwright-reporter` into `playwright.config.ts`, and the AC id comes from the test title or an `ac` annotation. The mechanical check in `src/evidence/index.ts` only looks at what the report actually carries: an AC is `verified` when it has at least one mapped test and no failure is recorded—a mapped test that is not `passed`, a referenced screenshot that is missing, a referenced axe artifact that is missing or invalid, or reported axe violations. A test that attaches no screenshot and no axe source therefore still comes out `verified`, with no screenshot recorded and no axe count—and the `evidence.requireAxe` flag does not change that. A green evidence step is therefore not proof that the screenshots and the axe run exist; check the assertions, the screenshots, and the axe result yourself, or leave it to the independent review.

A `logic` criterion is declared with `[logic] [sources: ...]` (see [Write a Spec](/copilot-deliver-guide/en/03-write-a-spec/)) and needs a passing unit test whose full title contains `AC-n`, plus a coverage report meeting the configured line and branch thresholds. The following is a **new-project** example only; do not add it to the demo's `order-export.md` or overwrite that file. Suppose a new project has `docs/specs/amount-rounding.md` with an AC such as `- **AC-1** [logic] [sources: src/money.ts]: Amounts in cents round half-up to two decimals.`, a unit test whose full title contains `AC-1`, and this `evidence.unit` configuration:

```json
{
  "evidence": {
    "unit": {
      "runner": "vitest",
      "reportFormat": "jest-json",
      "reportCommand": "vitest run --reporter=json --outputFile=.copilot-deliver/unit-results.json --coverage --coverage.reporter=json-summary --coverage.reportsDirectory=.copilot-deliver/coverage",
      "reportPath": ".copilot-deliver/unit-results.json",
      "coverageFormat": "istanbul-json-summary",
      "coverageReportPath": ".copilot-deliver/coverage/coverage-summary.json",
      "coverageThresholds": { "lines": 80, "branches": 75 }
    }
  }
}
```

Run the configured `evidence.unit.reportCommand` first so both files exist, then point the evidence command at them (`reportPath` and `coverageReportPath` resolve to the same two files):

```sh
copilot-deliver evidence --spec docs/specs/amount-rounding.md \
  --test-report .copilot-deliver/unit-results.json \
  --coverage-report .copilot-deliver/coverage/coverage-summary.json
```

For the demo's UI evidence (and for any spec), run evidence generation after the tests and gates, before the handoff:

```sh
copilot-deliver evidence --spec docs/specs/order-export.md
```

This writes `.copilot-deliver/evidence/evidence.json` and `pr-evidence-table.md` (or the configured `evidence.outputDir`), prints the AC table, and exits 0 only when `failed` and `unverified` are both zero. The manifest binds `specSha256`, the commit SHA, screenshot hashes, and—when logic evidence exists—archived unit-test and coverage report hashes.

Then verify the manifest independently:

```sh
copilot-deliver evidence --check --spec docs/specs/order-export.md
```

`--check` compares the manifest's `commitSha` with `HEAD` (or an explicit `--commit-sha "$(git rev-parse HEAD)"`), checks every screenshot path stays inside the repository and still hashes to the recorded value, and for logic evidence re-parses the archived unit and coverage reports to recompute test counts, bound test names, coverage percentages, thresholds, scope, evidence mode, and status from the spec and config. A pinned `--spec` must be committed at `HEAD` and match the working file. The command exits 0 only when all checks pass, and it only re-hashes the screenshots that are already in the manifest: it does not re-run the tests, re-read the assertions, or require an AC to carry a screenshot at all. The demo also ships `node scripts/verify-evidence.mjs`, which independently re-checks commit SHA, screenshots, and summary counts; the native `--check` adds the logic evidence recomputation.

### The final commit SHA trap

In auto-runner mode, Stage 3 generates evidence **before** the runner's final commit. If the worktree has uncommitted changes, the runner commits them after verification (`feat(deliver): ...`), so the manifest's `commitSha` can point to the previous `HEAD`, not the final delivery commit. After the run, use the delivery branch/worktree, confirm the final commit, regenerate evidence on that commit, and run `--check` again:

```sh
copilot-deliver evidence --spec docs/specs/order-export.md --commit-sha "$(git rev-parse HEAD)"
copilot-deliver evidence --check --spec docs/specs/order-export.md --commit-sha "$(git rev-parse HEAD)"
```

Do not hand-edit `evidence.json` to fix the SHA. Regenerate it from the real reports so hashes and counts stay consistent with the final commit. Evidence output lives under gitignored `.copilot-deliver/`, so it is not committed with the change; the PR body carries the table.

Those same commands will also happily re-bind an older report to a newer commit, because the evidence step trusts the report you hand it and `--check` only re-hashes the screenshots already recorded. The safe route is to re-run the relevant tests on the final commit so the reports describe that commit, confirm the assertions, the screenshots, and the axe result, then rebuild the manifest and run `--check`. And if the commit the evidence is bound to differs from the one the reviewer actually looked at, hand off again to an independent verifier instead of reusing the old verdict.

## When verification fails: returning to implementation

### In VS Code Agent UI

1. **Discover the failure:** read the verifier's verdict line and findings. Look for `UNVERIFIED` acceptance criteria and `blocker` findings in the evidence table.
2. **Return to the implementation session** (the `deliver` agent session for the same spec). Address each finding: add or fix tests and production code, then re-run the gates and check their reports. Commit the fix, regenerate evidence on the final commit, and run `copilot-deliver evidence --check --spec docs/specs/order-export.md` before handing off again.
3. **Hand off again to a fresh verifier session** on a different model. Do not continue in the old verifier chat, and do not ask the implementer to approve its own fix.

### In the Local Auto-Runner

- A `CHANGES_REQUESTED` verdict is treated as a blocked outcome: the runner records the blocker, writes `BLOCKED.md` in the delivery worktree, commits it to the delivery branch, and opens a draft PR (`[BLOCKED] ...`) describing the failed gate and verifier finding. A failed deterministic evidence check in Stage 3 also blocks this way.
- The PR body and `BLOCKED.md` are how you discover what failed. Inspect the run result or the generated logs (`copilot-deliver logs --errors`) for context; see [Troubleshooting](/copilot-deliver-guide/en/08-troubleshooting/) for log details.
- Review the draft branch, fix the findings (or adjust the spec through human review if the requirement itself was wrong), and start a new run or revive the delivery branch. A fixed delivery must go through a fresh verifier session again.
- The same slug reuses the same worktree, so a previous blocker file is still in it. Switching your source branch does not avoid it: the worktree path `.copilot-deliver/worktrees/<slug>` and branch `deliver/<slug>` are keyed by the spec slug. In `enforce` mode, the native audit reports a non-empty `BLOCKED.md` as an error finding read from the worktree and fails the round unless a valid active waiver from the trusted base config covers it. Confirm the blocker is really resolved, then handle the old record the normal way—remove it and commit that removal, or remove the reused same-slug worktree and `deliver/<slug>` branch and start over from a clean approved baseline—before you run the gates again.

### Fix loop in both modes

1. Fix the failing behavior in the implementation context; add the missing acceptance test or evidence instead of weakening existing tests, adding skips, or editing frozen specs and contracts without human approval.
2. Re-run the gates. Run `copilot-deliver verify` for the configured commands and `copilot-deliver audit` for the baseline diff audit. That is exactly what the runner's Stage 2 does natively, and it requires `report.ok`; the demo's own entry point below is for the demo's UI and manual runs and for CI, not for the runner.
3. Commit the fix, regenerate evidence on the final commit, and run `copilot-deliver evidence --check --spec docs/specs/order-export.md`. Confirm the manifest's `commitSha` equals `git rev-parse HEAD` and the hashes pass.
4. Hand off to a new, fresh read-only verifier on a different model (or let the auto-runner run a fresh Stage 3). Never reuse the old verifier conversation, and never merge while the verdict is `CHANGES_REQUESTED` or missing.

### Demo audit differs from a plain project

In a plain project, the fix loop runs `copilot-deliver verify` and `copilot-deliver audit`. In the demo, the only official audit entry point is:

```sh
node scripts/audit-gate.mjs
```

That script is the demo's entry point for its UI and manual runs and for CI; the runner never calls it, and its gate is looser than the one Stage 2 applies. It runs the native `copilot-deliver audit --bootstrap --json` and applies upstream's own `evaluateAuditGate(report, { allowGovernanceOnly: true })`: anti-cheat findings are fatal, while governance-only findings such as `protected-path-modified` on `.github/` or `tests/e2e/` are printed for CODEOWNERS review and do not block a legitimate delivery. The native audit the runner uses instead reports those governance-only findings as errors, so its `report.ok` is false and the Stage 2 round fails. Do not also run `copilot-deliver audit` or `./scripts/verify.sh` on top of it—`scripts/verify.sh` itself runs `audit` then `verify`, so stacking them performs a second audit. For the demo, run `copilot-deliver verify` plus `node scripts/audit-gate.mjs`, then evidence generation and `--check`.

## Counterexample: one `UNVERIFIED` AC is enough

For this walkthrough, assume the order-export delivery has a summary bar and a client-side CSV export built on `GET /api/orders`. Playwright passes for every UI AC, the gates pass, and the evidence step passes mechanically: AC-2 even has desktop and mobile screenshots and zero axe violations. But when the independent verifier opens the test bound to AC-2, the assertions only check that the "Export CSV" button exists and is enabled; they never trigger a download or check the `orders.csv` rows. The verifier marks AC-2 `UNVERIFIED` and reports:

```markdown
Verdict: CHANGES_REQUESTED

| AC | Test | Screenshot | Status | Notes |
| --- | --- | --- | --- | --- |
| AC-1 | AC-1 summary bar shows visible totals | ac1-summary-desktop.png, ac1-summary-mobile.png | VERIFIED | 0 axe violations |
| AC-2 | AC-2 export downloads visible orders | ac2-export-desktop.png, ac2-export-mobile.png | UNVERIFIED | assertions only check the button exists and is enabled; CSV contents and visible rows are not asserted |
| AC-3 | AC-3 CSV quoting handles commas and newlines | ac3-quoting.png | VERIFIED | 0 axe violations |
| AC-4 | AC-4 export disabled when no rows are visible | ac4-empty.png | VERIFIED | 0 axe violations |

Findings:
- blocker: AC-2 assertions do not verify the CSV download contents or that the exported rows match the visible orders (tests/e2e/order-export.spec.ts:22, src/components/ExportButton.tsx:14).
- major: the download flow has no behavioral test.

Merge danger: MEDIUM - client-side export only, no schema or data migration; rollback by reverting the delivery commit or closing the PR.

Summary (at most 5 bullets):
- Adds a summary bar above the order list using GET /api/orders.
- Adds client-side CSV export of currently visible rows.
- Screenshots and axe pass mechanically, but AC-2 assertions only check the button; marked UNVERIFIED.
- Scope stays inside the spec; no contract or schema changes.
- Needs assertions on the downloaded CSV content and a fresh verifier pass before merge.
```

Because the independent review marks AC-2 `UNVERIFIED`, the verdict must be `CHANGES_REQUESTED` even though the gates and the mechanical evidence checks passed and the app may work manually. The fix is to have the implementer strengthen the test to assert the downloaded `orders.csv` content and visible rows, re-run the gates, commit, regenerate evidence on the final commit, run `--check`, and hand off again. Do not tell the read-only verifier to run shell commands to prove it.

## The cost of manual handoff vs. automation

In UI mode, the handoff has a human cost: you must notice the stop, confirm the switch, remember to select a different model, and carry enough context to judge the verifier's findings. It is a few clicks and a short wait (experience estimate, usually minutes), but it is easy to skip the model switch—which is exactly what the stop exists to prevent.

In Auto-Runner mode, the step is scripted: the runner starts a fresh verifier session and the verdict drives the PR outcome. What it does not do is pick the model for you—with the default `vscode-agent` driver the configured `runner.verifierModel` is never passed to VS Code, so confirm the model in the chat before you trust the verdict, or run with `--driver copilot-cli`. The other trade-off is that a failed verification produces a blocked draft PR and `BLOCKED.md` rather than a conversational loop, so a human still decides how to proceed.

The main time difference between modes is this handoff; the Stage 0 question loop costs the same wall-clock time in both, because the run keeps waiting until a human answers. See the duration estimates in [Quickstart](/copilot-deliver-guide/en/02-quickstart/).
