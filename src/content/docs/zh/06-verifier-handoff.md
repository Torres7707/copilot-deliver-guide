---
title: 交接给只读验证者（Verifier Handoff）
description: 为什么停在 Pending read-only verifier、UI 和 Auto-Runner 怎么交接、怎么核实真实模型、证据要求与机械检查的差别、最终 SHA、验证失败怎么修，以及 demo 审计入口的差别。
order: 6
chapter: verifier-handoff
---

# 交接给只读验证者（Verifier Handoff）

每次交付到 Stage 3 都要守住同一条底线：实现由一个**全新、只读的验证者（verifier）**来审，配置上它应该跑在和实现者不同的模型上。交接这一步做对了，这条底线就在；做错了，它就被悄悄拆掉了——而且用默认驱动时，实际跑的是哪个模型得你自己确认，才能采信它的结论。

贯穿例子还是 `docs/specs/order-export.md`。demo 仓库里这个文件已经存在，**不要覆盖**；它是一份尚未实现的 UI 规格（`Status: Ready for delivery (not yet implemented)`），目前没有测试或证据。它的 AC-1 到 AC-4 是 UI 验收条件，交付时要靠 Playwright 和 axe 检查，本章中出现的 order-export 证据都是假设示例；demo 现有的测试和 CI 验的是订单控制台（`orders-console`），不是 `order-export`，两者的 AC 编号不能复用。下面的 logic 证据示例用的是另一份新 spec 里的纯函数，明确只面向新项目，不是改 demo 的 spec。

## 为什么要停在 `Pending read-only verifier`

实现者对自己写了什么、为什么这么写一清二楚。让它用同一个模型自审，那是自评，不是独立证据。停在 `Pending read-only verifier` 就是为了保住三件事：

1. **全新上下文**：验证者开新会话，不继承实现者的对话。
2. **不同模型**：验证者必须跑在和实现者不同的模型上。UI 模式由你在模型选择器里挑；无头模式 Runner 只校验配置里的这对模型不一样，实际用了哪个模型仍然要有人去确认。
3. **只读工具**：`deliver-verifier` 只有读取和搜索权限，不能改文件、跑 shell 命令或写提交。

所以实现者绝对不能自己报 `Verdict: APPROVE`，不能用 `runSubagent` 或后台子 agent 调 `deliver-verifier`，也不能在自己的会话或 Autopilot 里内联验证——子 agent 会继承实现者的模型，神不知鬼不觉就把跨模型这条底线破坏了。同样，别让只读验证者去跑 shell 命令或证据命令：测试、门禁和证据生成由实现者在交接前做完，验证者只读 spec、diff、证据清单和绑定的测试文件。

## UI 模式：你亲手交接

`deliver` agent 跑到 Stage 3 末尾会报告 `Pending read-only verifier` 并停下。接下来在界面里完成交接：

1. 点聊天里的交接按钮（**Hand off to read-only deliver-verifier**），或者如果 VS Code agent 运行时弹出了 `request_agent_handoff`，确认它。
2. 确认切到 `deliver-verifier` agent。
3. 在 agent/模型选择器里选一个**和实现者不同的模型**，并确认选择器已经显示这个模型。验证者配置故意不写死模型 ID，这一下就是你选，界面选中的才是实际生效的。
4. 发出验证请求。验证者会读 diff、spec、证据清单和绑定的测试文件，然后给出结构化结论。

如果没出现交接按钮，先检查是不是在普通交互模式下用的 `deliver` 自定义 agent（不是 Autopilot），以及 `chat.agentHost.handoffs.enabled` 有没开启；改完设置要新开一个聊天。实在不行就手开一个新聊天，选 `deliver-verifier`、选不同模型，让它审 diff 和证据。

## Auto-Runner：自动起新验证会话

无头模式下，Runner 自己把交接做完：

- Stage 3 开一个**全新会话**（绝不接着实现者会话继续）。
- 用 `runner.verifierModel` 调验证者，它必须和 `runner.implementerModel` 不同；这对模型在 Stage 0 之前就校验（缺值报 `ConfigError`，忽略大小写和首尾空白后重名报 `TrustBoundaryError`）。这项校验只是前提，不是证明：默认驱动依然不会把模型传给 VS Code。
- Stage 3 的顺序是：先生成确定性证据，证据不是全部 verified 就直接阻塞；**只有 driver 是 `vscode-agent` 时**才校验验证者配置（profile）；给 worktree 做快照；用只读方式调验证者；再快照一次，有任何变化都拒绝接受。
- `CHANGES_REQUESTED` 结论会变成阻塞结果；没有机器可读结论则变成等人工签字的 Draft PR。

### Profile 校验与快照防线

只有 `vscode-agent` 驱动会跑 profile 校验，而且是在 Stage 3 里、调验证者之前（不是 Stage 0 之前）。它会检查 worktree 里的 `.github/agents/deliver-verifier.agent.md`：文件存在、和基线一致（不一致就拒绝），YAML frontmatter 必须有 `strict-tools-list: true` 和 `model-policy: required`，`tools` 只允许 `read` 和 `search`，如果写了 `model` 就不能和实现者模型相同。`copilot-cli` 和 `mock` 不走这项 profile 检查；`copilot-cli` 通过 `--deny-tool` 禁用写入和 shell 工具，`mock` 只是模拟。

调验证者前后，Runner 会对 worktree 的 git 状态条目、忽略文件列表和这些路径的内容哈希做快照。握手目录 `.copilot-deliver/stages/`、`.copilot-deliver/signals/`、`.copilot-deliver/state/`、`.copilot-deliver/logs/` 和 `.copilot-deliver/hooks/` 会被排除，免得 Runner 自己的协调文件触发误报。列表里其他变更或 ignored 文件（包括出现的 `.copilot-deliver/evidence/`）会参与比较，有差异就抛 `TrustBoundaryError`，而不是接受结果。这是对状态、变更和 ignored 文件的快照，不是监控整个文件系统。

和第 5 章一样要记住：默认的 `vscode-agent` 驱动发的是 `code chat -m deliver-verifier`（`-m` 是模式/agent 名，不是模型），不会把配置的模型作为 CLI 参数传下去。配置里的两个模型会被校验并写进 PR 正文，但这本身不能证明实际切换了模型。请在这次运行使用的 VS Code 聊天里确认实际模型，或者改用会把 `--model` 显式传下去的 `--driver copilot-cli`。

你这边没什么可点的：交接自动完成，结果会出现在运行结果、日志和 PR 里。仍然要你亲手做的是模型这件事：用默认驱动时，先确认验证会话实际用的是哪个模型，再决定要不要采信它的结论。如果 Stage 3 根本没产出机器可读的结论，这次运行仍会报告 `status: succeeded` 并退出 0，但它开的是一个标题为 `[Awaiting Verifier Sign-Off] ...` 的 **Draft** PR，正文带等人签字横幅。成功只表示流水线跑完了，不等于批准；一定要检查 PR 和验证者摘要。

## 验证者会报告什么

验证者会输出：

- `Verdict: APPROVE` 或 `Verdict: CHANGES_REQUESTED`（结论行或 JSON）。
- 一张逐条对 AC 的证据表：`| AC | Test | Screenshot | Status | Notes |`。
- 不超过五条短句的最小可视化摘要，说明范围和改动行为，必要时附一段简短流程或文件影响图。
- 按严重程度排序的发现（`blocker`、`major`、`minor`），带文件路径和行号。
- 合并风险评级（`LOW`、`MEDIUM` 或 `HIGH`）和理由，以及回滚建议。

哪条 AC 没有具体的通过测试或产物证据，就会被标成 `UNVERIFIED`。只要有 AC 是 `UNVERIFIED` 或失败，结论就必须是 `CHANGES_REQUESTED`。验证者还会检查范围、工作树是否干净，以及**测试断言本身**：测试标题里只带 `AC-n`、断言却没覆盖这条 AC 的行为，不算证据。这也是验证者保持只读、不需要 shell 的原因：spec、diff 和做好的证据清单都由实现者提供。

## 证据从哪里来、怎么核验

证据模式由冻结的 spec 决定。`ui` 验收条件（默认）需要通过的 Playwright 测试、带 SHA-256 哈希的截图（demo 跑桌面 1440x900 和手机 390x844 两个视口），以及 axe 零违规。demo 的 `docs/specs/order-export.md` 就是这种纯 UI 的 spec，没有 logic 验收条件。

要把「证据要求」和「机械检查」分开看。证据要求是项目该交出来的东西：Playwright 这一跑必须经过能记录测试、AC 映射、截图和 axe 结果的 reporter；demo 在 `playwright.config.ts` 里接的是 `copilot-deliver/playwright-reporter`，AC id 来自测试标题或 `ac` 注解。`src/evidence/index.ts` 里的机械检查只看报告里实际带了什么：至少有一条映射测试、且没有记录以下失败——任一映射测试不是 `passed`、被引用的截图缺失、被引用的 axe 产物缺失或无效、或报告了 axe 违规——这条 AC 就是 `verified`。所以一个既没附截图、也没有 axe 来源的测试照样会被判成 `verified`，清单里既没有截图也没有 axe 计数——配置里的 `evidence.requireAxe` 开关改变不了这一点。也就是说证据步骤变绿，并不能证明截图和 axe 真的跑过；断言、截图和 axe 结果要么你自己核，要么交给独立评审去核。

`logic` 验收条件用 `[logic] [sources: ...]` 声明，写法看 [写一份规格](/copilot-deliver-guide/zh/03-write-a-spec/)，需要完整测试标题里含 `AC-n` 的通过单测，还要有达到配置行/分支阈值的覆盖率报告。下面这段**仅是新项目**示例，不要加到 demo 的 `order-export.md` 里，也不要覆盖那个文件。假设新项目有一份 `docs/specs/amount-rounding.md`，里面有一条 AC：`- **AC-1** [logic] [sources: src/money.ts]: Amounts in cents round half-up to two decimals.`，还有一条完整标题含 `AC-1` 的单测，并配置了这样的 `evidence.unit`：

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

先运行配置的 `evidence.unit.reportCommand` 让两个报告文件生成，再把路径显式传给证据命令（上面的 `reportPath` 和 `coverageReportPath` 指向的就是这两个文件）：

```sh
copilot-deliver evidence --spec docs/specs/amount-rounding.md \
  --test-report .copilot-deliver/unit-results.json \
  --coverage-report .copilot-deliver/coverage/coverage-summary.json
```

demo 的 UI 证据（以及其他 spec）在测试和门禁跑完之后、交接之前生成：

```sh
copilot-deliver evidence --spec docs/specs/order-export.md
```

它会写出 `.copilot-deliver/evidence/evidence.json` 和 `pr-evidence-table.md`（或配置里的 `evidence.outputDir`），打印 AC 表；只有 `failed` 和 `unverified` 都为 0 才退出 0。清单会绑定 `specSha256`、提交 SHA、截图的哈希；有 logic 证据时还绑定归档的单测报告和覆盖率报告哈希。

然后独立核验这份清单：

```sh
copilot-deliver evidence --check --spec docs/specs/order-export.md
```

`--check` 会把清单里的 `commitSha` 和 `HEAD`（或显式传的 `--commit-sha "$(git rev-parse HEAD)"`）对比，检查每张截图路径都在仓库内且内容哈希仍等于记录值；有 logic 证据时还会重新解析归档的单测和覆盖率报告，按 spec 和配置重算测试数、绑定测试名、覆盖率百分比、阈值、范围、证据模式和状态。显式钉住的 `--spec` 必须在 `HEAD` 里有提交，而且和工作区文件一致。所有检查都过才退出 0。它只对清单里已有的截图重新算哈希：不会重跑测试、不会重读断言，也不要求某条 AC 必须带截图。demo 里还有 `node scripts/verify-evidence.mjs`，独立复查提交 SHA、截图和汇总计数；原生的 `--check` 额外做 logic 证据重算。

### 最终提交 SHA 的坑

自动 Runner 里，Stage 3 是在 Runner 做**最终提交之前**生成证据的。如果 worktree 还有未提交改动，Runner 会在验证之后才提交（`feat(deliver): ...`），所以清单里的 `commitSha` 可能指向上一个 `HEAD`，而不是最终交付提交。跑完之后，去交付分支/worktree 确认最终提交，在这个提交上重新生成证据，再跑一次 `--check`：

```sh
copilot-deliver evidence --spec docs/specs/order-export.md --commit-sha "$(git rev-parse HEAD)"
copilot-deliver evidence --check --spec docs/specs/order-export.md --commit-sha "$(git rev-parse HEAD)"
```

不要手改 `evidence.json` 来凑 SHA。用真实报告重新生成，哈希和计数才会和最终提交一致。证据输出在 gitignore 的 `.copilot-deliver/` 下，不随改动提交，PR 正文里带的是证据表。

同样这两条命令也能把旧报告重新绑到新的提交上——证据步骤只信你递给它的报告，而 `--check` 只会对清单里已有的截图重新算哈希。稳妥做法是：在最终提交上重跑相关测试，让报告描述的就是这个提交；核对断言、截图和 axe 结果；然后重建清单并跑 `--check`。如果证据绑定的提交和评审当时实际看的那份不是同一个，就重新独立交接一次，别复用旧结论。

## 验证不通过怎么办：退回实现

### UI 模式

1. **发现失败**：读验证者的结论行和发现项，重点看证据表里的 `UNVERIFIED` AC 和 `blocker` 级发现。
2. **回到实现会话**（同一份 spec 的 `deliver` agent 会话）：逐条处理发现，补测试或修测试、改业务代码，重跑门禁并检查报告；然后提交修复，在最终提交上重新生成证据，跑 `copilot-deliver evidence --check --spec docs/specs/order-export.md`，再重新交接。
3. **再交接给一个全新的验证会话**，还是选不同模型。别在旧的验证聊天里继续，也别让实现者自己批准自己的修改。

### Auto-Runner

- `CHANGES_REQUESTED` 会被当成阻塞处理：Runner 记录阻塞，在交付 worktree 里写 `BLOCKED.md` 并提交到交付分支，然后开一个 `[BLOCKED] ...` Draft PR，说明哪个门禁没过、验证者发现了什么。Stage 3 的确定性证据检查没过也会这样阻塞。
- 你是通过 PR 正文和 `BLOCKED.md` 知道哪里没过的；运行结果或生成的日志（`copilot-deliver logs --errors`）也能提供上下文，日志细节看 [排查清单](/copilot-deliver-guide/zh/08-troubleshooting/)。
- 看完 Draft 分支后修问题（或者需求本身不对，走人工评审改 spec），再开一次新运行或挽救这个交付分支。修完的交付必须重新经过一轮全新验证会话。
- 同一个 slug 会复用同一棵 worktree，所以上一轮留下的 `BLOCKED.md` 还在里面；只切换源分支也避不开它：worktree 路径 `.copilot-deliver/worktrees/<slug>` 和分支 `deliver/<slug>` 都按 spec 的 slug 固定映射。`enforce` 模式下，原生审计会把非空的 `BLOCKED.md` 当成 error 级发现（直接从 worktree 里读），没有来自可信基线配置的有效豁免时这一轮就会失败。先确认阻塞确实解决了，再按正常流程处理旧记录——删掉它并提交这次删除，或者移除复用的同 slug worktree 和 `deliver/<slug>` 分支、从干净且已批准的基线重新开始——然后再去跑门禁。

### 两种模式共用的修复闭环

1. 在实现上下文里修失败的行为；缺验收测试或证据就补上，不要弱化已有测试、加 skip，或在没有人工批准时改冻结的 spec 和契约。
2. 重跑门禁：`copilot-deliver verify` 跑配置里的检查，`copilot-deliver audit` 审计基线差异。Runner 的 Stage 2 做的正是这件事，而且要求 `report.ok`；下面的 demo 入口是给 demo 的 UI/手动运行和 CI 用的，不是给 Runner 用的。
3. 提交修复，在最终提交上重新生成证据，再跑 `copilot-deliver evidence --check --spec docs/specs/order-export.md`，确认清单里的 `commitSha` 等于 `git rev-parse HEAD` 且哈希都通过。
4. 换一个全新的、不同模型的只读验证者重新交接（或者让自动 Runner 重新跑一轮全新 Stage 3）。别复用旧的验证对话；结论是 `CHANGES_REQUESTED` 或没有结论时，绝不合并。

### demo 的审计入口不一样

普通项目的修复闭环跑 `copilot-deliver verify` 和 `copilot-deliver audit`。demo 里唯一的官方审计入口是：

```sh
node scripts/audit-gate.mjs
```

这个脚本是 demo 给 UI/手动运行和 CI 用的入口，Runner 从来不调用它，而且它的门禁比 Stage 2 的更宽松。它会跑原生的 `copilot-deliver audit --bootstrap --json`，再套用上游自己的 `evaluateAuditGate(report, { allowGovernanceOnly: true })`：反作弊发现是致命的，而 `protected-path-modified`（改到 `.github/`、`tests/e2e/` 之类）这种治理类发现只打印出来给 CODEOWNERS 审阅，不阻塞合法交付。Runner 用的原生审计则把这些治理类发现算成 error，`report.ok` 为假，这一轮就不过。别在它上面再叠 `copilot-deliver audit` 或 `./scripts/verify.sh`——`scripts/verify.sh` 自己就跑了 `audit` 再跑 `verify`，叠上去等于做第二次审计。demo 里跑 `copilot-deliver verify` 加 `node scripts/audit-gate.mjs`，然后生成证据并 `--check`。

## 反例：一条 `UNVERIFIED` 就够拒了

假设这次订单导出交付有汇总栏和基于 `GET /api/orders` 的客户端 CSV 导出。Playwright 每条 UI 验收条件都过了，门禁也过了，证据步骤在机械检查上也通过：AC-2 甚至有桌面和手机截图、axe 零违规。但独立验证者打开绑定到 AC-2 的测试后发现，断言只检查「Export CSV」按钮存在且可用，从没触发下载，也没检查 `orders.csv` 的内容。于是验证者把 AC-2 标成 `UNVERIFIED`，报告大致长这样：

```markdown
Verdict: CHANGES_REQUESTED

| AC | Test | Screenshot | Status | Notes |
| --- | --- | --- | --- | --- |
| AC-1 | AC-1 summary bar shows visible totals | ac1-summary-desktop.png, ac1-summary-mobile.png | VERIFIED | 0 axe violations |
| AC-2 | AC-2 export downloads visible orders | ac2-export-desktop.png, ac2-export-mobile.png | UNVERIFIED | 断言只检查按钮存在且可用，没有断言 CSV 内容和可见订单行 |
| AC-3 | AC-3 CSV quoting handles commas and newlines | ac3-quoting.png | VERIFIED | 0 axe violations |
| AC-4 | AC-4 export disabled when no rows are visible | ac4-empty.png | VERIFIED | 0 axe violations |

发现：
- blocker：AC-2 的断言没有验证 CSV 下载内容，也没有验证导出行与当前可见订单一致（tests/e2e/order-export.spec.ts:22，src/components/ExportButton.tsx:14）。
- major：下载流程没有行为测试。

合并风险：MEDIUM——只涉及客户端导出，没有 schema 或数据迁移；回滚方式是 revert 交付提交或关闭 PR。

摘要（最多 5 条）：
- 用 GET /api/orders 在订单列表上方加汇总栏。
- 客户端导出当前可见行的 CSV。
- 截图和 axe 机械通过，但 AC-2 的断言只查了按钮，标为 UNVERIFIED。
- 改动在 spec 范围内，没有改契约或 schema。
- 合并前需要补上下载 CSV 内容断言，并重新过一轮全新验证。
```

因为独立评审把 AC-2 标成 `UNVERIFIED`，结论必须是 `CHANGES_REQUESTED`，即使门禁和机械证据检查都过了、手动点一下也许多半能用。修复办法是让实现者加强测试，断言下载的 `orders.csv` 内容和可见订单行，重跑门禁、提交、在最终提交上重新生成证据、跑 `--check`，再重新交接。不要反过来让只读验证者执行 shell 命令去证明。

## 交接的成本差别

UI 模式的人工交接是有成本的：你得注意到停下来了、确认切换、记得选不同模型、带着足够的上下文去判断验证者的发现。就是几下点击加一小段等待（经验估算，通常几分钟），但很容易忘记换模型——而停在这里的原因就是防这个。

Auto-Runner 里这步写进脚本了：Runner 起一个全新验证会话，结论直接决定 PR 怎么开。但它不会替你选模型——默认 `vscode-agent` 驱动不会把配置里的 `runner.verifierModel` 传给 VS Code，所以要先在聊天里确认实际模型再采信结论，或者改用 `--driver copilot-cli`。另一个代价是验证失败时会得到一个阻塞的 Draft PR 和 `BLOCKED.md`，而不是对话式循环，所以下一步还是人来定。

两种模式主要的时间差就在这次交接；Stage 0 的问答循环两种模式花的时间一样，因为运行会一直等到有人回答。分阶段耗时看 [快速开始](/copilot-deliver-guide/zh/02-quickstart/) 里的经验估算表。
