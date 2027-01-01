---
title: 在 VS Code Agent UI 里跑一遍交付
description: 从 Workspace Trust、选 deliver agent、/deliver 到 Stage 0 澄清、内外红绿循环、证据检查和验证交接，手把手走 UI 模式。
order: 4
chapter: vscode-agent-ui
---

# 在 VS Code Agent UI 里跑一遍交付

UI 模式就是在 VS Code Chat 里用 `deliver` 自定义 agent 把整条流水线跑完。模型在 VS Code 界面里选，所以这一模式不需要在 `.copilot-deliver.json` 里配模型；代价是 Stage 0 的澄清问题和最后的验证交接，都得你人在场。

本章命令写成裸 `copilot-deliver`，默认这个 CLI 已经能在你的 `PATH` 或项目脚本里直接调用；`npx` 前缀、安装方式和经验耗时估算看 [快速开始](/copilot-deliver-guide/zh/02-quickstart/)。

## 开始之前

你需要：

- 项目里已经跑过 `copilot-deliver init`（看 [快速开始](/copilot-deliver-guide/zh/02-quickstart/)）。标准项目首次交付前，先让人工审阅并把 `init` 资产、`.copilot-deliver.json` 和 spec 提交到可信基线，再开始交付（见 Stage 2 的首次交付说明）。
- `docs/specs/` 下已经有一份功能 spec（看 [写一份规格](/copilot-deliver-guide/zh/03-write-a-spec/)）。本章统一拿 `docs/specs/order-export.md` 举例。
- VS Code 开了 GitHub Copilot Chat，并且支持自定义 agent。

如果你用的是 demo 仓库，`docs/specs/order-export.md` 已经现成放在那里。交付时别覆盖、也别改它：它是冻结的输入，流水线把 spec 当受保护文件。demo 还多带一个可选的 `grill-spec` 技能，用来在 `/deliver` 之前把自然语言需求聊成一份确认过的 spec；标准 `init` 不包含它。已经有获批 spec 的话，直接进入交付就行——Stage 0 还是会再核对一遍 spec 和契约。

### 每个部件在什么时候用

如果还需要访谈，可选的 `grill-spec` 在最前面；下面这张表列清四个内置技能、一个 demo 扩展技能，以及两个 agent。

| 部件 | 来源 | 阶段 | 产出 |
| --- | --- | --- | --- |
| `deliver` 技能 | `init` 内置 | 通过 `/deliver` 跑全程 | VS Code 技能运行时里的 Stage 0–3 流程指令 |
| `deliver-spec-seams` 技能 | `init` 内置 | Stage 0 | 规格接缝、盲点检查，以及结构化结论：`clear`、`needs_clarification` 或 `contract_conflict` |
| `deliver-implement-guard` 技能 | `init` 内置 | Stage 1–2 | 失败验收测试、内层红绿实现循环、门禁规则、熔断器 |
| `deliver-pr-verifier` 技能 | `init` 内置 | Stage 3 验证 | 只读验证清单、`AC ↔ Test ↔ Screenshot ↔ Status`、问题清单 |
| `grill-spec` 技能 | 仅 demo，可选 | `/deliver` 之前 | 写进 `docs/specs/` 的确认版 spec 草稿 |
| `deliver` 自定义 agent | `init` 内置 | 编排器 | 在普通交互模式下跑 Stage 0–3，停在 `Pending read-only verifier` |
| `deliver-verifier` 自定义 agent | `init` 内置 | Stage 3 验证者 | 在另一个模型上做全新、只读的验证 |

同名的 `deliver` 技能和 `deliver` agent 不是一回事：技能是 `/deliver` 的流程说明，自定义 agent 是你在 Chat 里选中的编排器，原生交接按钮要靠它。完整清单可以对照 [快速开始](/copilot-deliver-guide/zh/02-quickstart/)。

### 标准 init 和 demo 仓库的区别

两边都走同一套 Stage 0–3 流程，也都针对 copilot-deliver v0.1.2；demo 只是额外定制了几样资产：

| 项目 | 标准项目（`init` 之后） | demo 仓库 |
| --- | --- | --- |
| 技能 | 上面四个内置技能 | 同样是这四个，外加可选的 `grill-spec` |
| `/deliver` 不带参数 | 先问你要 spec 路径，再写代码 | 默认指向 `docs/specs/order-export.md`，除非消息里点了别的 spec |
| Stage 2 审计入口 | `copilot-deliver audit` | `node scripts/audit-gate.mjs`（唯一官方审计入口，别再叠加第二次审计） |
| 提交后的证据检查 | `copilot-deliver evidence --check --spec docs/specs/order-export.md` | `pnpm exec copilot-deliver evidence --check --spec docs/specs/order-export.md`，另外还有 `node scripts/verify-evidence.mjs --json` |
| CLI 安装 | 按 [快速开始](/copilot-deliver-guide/zh/02-quickstart/) | 固定版本的 git devDependency（v0.1.2），`pnpm install` 时会自行构建 |

如果你的 CLI 早于 v0.1.2，复制下面的参数前先跑一下 `copilot-deliver --version` 和 `--help`。

## 第一步：打开项目并给信任

用 VS Code 打开项目文件夹。如果 VS Code 问你信不信这个文件夹的作者，只在信任仓库来源时才授予**工作区信任（Workspace Trust）**。交付钩子要跑仓库里的本地脚本，没信任的话它们没法正常工作。

如果钩子报找不到 `node`，试着从终端启动 VS Code（`code .`）；图形启动器有时候拿不到你 shell 里的 `PATH`。`copilot-deliver doctor` 会提醒你这个环境问题。

## 第二步：选对 agent 和模式

打开 Chat，切到 **`deliver` 自定义 Agent**，用普通交互式聊天模式。

> **不要用 Autopilot。** Autopilot 会把交互式交接按钮和 `request_agent_handoff` 压掉，而且在普通 Autopilot 里敲 `/deliver` 也不会切到 `deliver` agent。

## 第三步：开交接按钮，改完开新聊天

想要原生交接按钮，需要这个 VS Code 设置：

```json
{
  "chat.agentHost.handoffs.enabled": true
}
```

改过这个设置后，记得**新开一个聊天（fresh chat）**，让新设置生效。

## 第四步：发出交付指令，并从当前 HEAD 新建分支

选好 `deliver` agent 后，显式带上 spec 路径：

```text
/deliver docs/specs/order-export.md
```

显式写路径最稳妥。标准项目里，`/deliver` 不带参数会先向你问 spec 路径；demo 里不带参数则默认用 `docs/specs/order-export.md`。不管哪种情况，都别覆盖 demo 已有的 spec。

如果交付开始时你还在 `main` 上，就从当前 `HEAD` 新建一条交付分支：

```sh
git switch -c feat/order-export
# 或者：git checkout -b feat/order-export
```

钩子只允许从当前 `HEAD` 新建分支。别顺手传起点、别用这条命令切到已有分支，也别加 force/reset 之类的参数——这些都会被拦。后面的改动都留在这条交付分支上。

## 每个阶段你会看到什么

| 阶段 | Agent 在干什么 | 能看到的输出 | 可能停在哪 |
| --- | --- | --- | --- |
| Stage 0：澄清 | 梳理 AC、UI 状态、视口、契约，检查盲点 | 结构化的 Stage 0 结论（`status` 为 `clear`、`needs_clarification` 或 `contract_conflict`）和 Stage 0 回执 `.copilot-deliver/stages/<runId>-stage-0.json` | 有阻塞歧义时问你一个聚焦的问题；契约冲突时停下 |
| Stage 1：失败测试 | 为每条 `AC-n` 写失败的验收测试（`ui` 用 Playwright，`logic` 用单测） | 测试文件和 Stage 1 回执 `.copilot-deliver/stages/<runId>-stage-1.json` | 冻结契约和 spec 冲突时停下 |
| Stage 2：受控实现 | 一小片一小片写最小实现，然后跑项目门禁 | 门禁结果和 Stage 2 回执 `.copilot-deliver/stages/<runId>-stage-2.json`；熔断时写出 `BLOCKED.md` 并退码 `3` | 退码 `3` + `BLOCKED.md` 时停 |
| Stage 3：证据 + 交接 | 提交、生成并检查证据清单，报告交接状态 | 证据追溯表和状态 `Pending read-only verifier` | 停下来等独立验证者 |

Agent 负责真正干活；`copilot-deliver checkpoint` 不会替你跑测试或写代码，它把阶段回执写到 `.copilot-deliver/stages/<runId>-stage-<n>.json`。对 `clear`、`done` 和 `needs_clarification`，它只会更新已有的状态文件，不一定创建 `.copilot-deliver/state/<runId>.json`；`failed` 和 `contract_conflict` checkpoint 则会创建或更新该文件，记录错误指纹，其中 `failed` 还会累计修复轮次。

## Stage 0：澄清问题与结构化提问

Stage 0 会读 spec，梳理 AC、UI 状态、视口、冻结契约和范围外边界，再做一轮盲点检查。先起个短运行编号（比如 `order-export-20270101`），后面每个阶段都复用它。本节里的 `clear`、`needs_clarification` 和 `contract_conflict` 是供理解的不同情形，不是要按次序依次执行的命令。没有阻塞歧义时，记 `clear`：

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 0 \
  --status clear \
  --summary "AC-1 到 AC-4、UI 状态和冻结的 GET /api/orders 契约都清楚" \
  --spec docs/specs/order-export.md
```

缺关键决策时，用 `--questions-json` 记 `needs_clarification`。这个参数要的是由问题对象组成的 JSON **数组**，不是整个 verdict 对象；每个问题有 `id`、`question`、`options`（每项含 `label`、`value`，可选 `recommended: true`），以及可选的 `reason`。

### 假设情境：403 遗漏（教学示例）

假设一份 spec 只写了 401 跳转，没说列表接口返回 403 时页面怎么办。这是为了练习 Stage 0 而设的**假设情境**，不是说 demo 现有的 `docs/specs/order-export.md` 漏了 403——那份 spec 已经写明 403 状态下不渲染汇总栏和导出控件。本例的客户端仍然调用现有的冻结接口 `GET /api/orders`；CSV 导出在客户端生成，并没有单独的导出接口，所以 403 来自 `GET /api/orders`。

互斥选项：

- **显示错误状态，不渲染汇总栏和导出控件**（`error-only`，推荐）。用户看到可被辅助技术读出的权限提示和明确的下一步，页面上不会挂载汇总或导出操作。
- **显示全零汇总并禁用导出**（`zero-summary`）。看起来页面结构还在，但全零会让人以为「没有订单」，而不是「没有权限」。
- **跳转到禁止访问页面**（`redirect`）。状态是隔离了，但会丢掉当前页面上下文，用户已登录时还可能来回跳。

推荐方案要一起记下的风险：

- `error-only`：权限恢复前用户看不到汇总和导出；测试必须断言汇总栏和导出控件**没有渲染**，而不只是禁用。
- `zero-summary`：全零数字会把授权失败误表示成空数据。
- `redirect`：Playwright 里更难断言，对已登录用户也可能造成意外跳转。

用合法数组记下这个问题；你在聊天里回答后，agent 才能继续：

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 0 \
  --status needs_clarification \
  --summary "spec 没说清 GET /api/orders 返回 403 怎么办" \
  --questions-json '[{"id":"q1","question":"GET /api/orders 返回 403 时，汇总栏和 CSV 导出应该怎么处理？","options":[{"label":"显示错误状态，不渲染汇总和导出","value":"error-only","recommended":true},{"label":"显示全零汇总并禁用导出","value":"zero-summary"},{"label":"跳转到禁止访问页面","value":"redirect"}],"reason":"假设遗漏：spec 只覆盖了 401。403 时不渲染汇总和导出。"}]' \
  --spec docs/specs/order-export.md
```

`needs_clarification` 的退出码可能是 `0`，别把退出码 `0` 当成通过；要看 checkpoint 的状态，然后等你的回答。回答完问题、歧义解决后，用同一个运行编号再记一次 Stage 0 的 `--status clear`；只有在 Stage 0 变成 `clear` 后才能开始 Stage 1。Agent 在 Stage 0 的 verdict 里还会带上 `blindspots` 和 `risks`。如果 spec 直接和冻结契约冲突，就用 `contract_conflict` 搭配 `--reason`；实现阶段才发现冲突的示例放在 Stage 2 那节。

## Stage 1 和 Stage 2：外层与内层红绿循环

Stage 1 是**外层红灯**：改业务代码之前，先为每条 `AC-n` 写失败验收测试。跑一遍，确认每个测试是因为缺功能行为而失败，不是因为选择器、导入或环境写错。然后记下 Stage 1：

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 1 \
  --status done \
  --summary "为 AC-1 到 AC-4 添加了会失败的 Playwright 测试" \
  --spec docs/specs/order-export.md
```

证据模式由冻结的 spec 决定：

- `ui`（默认）用 Playwright 测试、截图和 axe 无障碍检查。demo 里 `docs/specs/order-export.md` 的 AC-1 到 AC-4 全部都是 `ui` 标准（没标 `[logic]`），所以交付这份 spec 时 CSV 转义也要走 UI 测试证明；但这份 spec 尚未实现，目前没有测试或证据，demo 现有的测试和 CI 验的是 `orders-console`。
- `logic` 用 `[logic] [sources: src/your-file.ts]` 声明，需要完整测试标题里含 `AC-n` 的单测/组件测试，再加上满足 `.copilot-deliver.json` 阈值的覆盖率报告（默认行覆盖 80%、分支覆盖 75%）。这是给你自己 spec 里的纯逻辑用的，不是把 demo 现有的 UI AC 换个标签。永远别为了躲截图或 axe 把 `ui` 标准降级成 `logic`。

Stage 2 是**内层红绿循环**：一次只推进一小片——一条失败测试，写最小实现让它变绿，改动保持集中。别一口气堆假设性的抽象，也别削弱测试。小步都完成后再跑门禁。只执行适合你项目和基线的那一块；别把标准项目和 demo 两块都跑，否则 demo 会被审计两次。

标准项目首次交付前，先让人工审阅并把 `init` 资产、`.copilot-deliver.json` 和 spec 提交到可信基线。

标准项目（基线已有 `.copilot-deliver.json`）：

```sh
copilot-deliver verify
copilot-deliver audit
```

仅限首次窗口——基线还没有 `.copilot-deliver.json`，但工作区里已经有了：

```sh
copilot-deliver audit --bootstrap
copilot-deliver verify
```

demo 仓库（CLI 用 `pnpm exec` 调，审计走官方入口，别再叠第二次审计）：

```sh
pnpm exec copilot-deliver verify
node scripts/audit-gate.mjs
```

`verify` 跑项目配置好的冻结检查链（demo 里是生成 API 漂移、typecheck、lint、单测、build、E2E）。`audit` 对比基线引用检查 diff；审计 `HEAD` 时也会把未提交改动和未跟踪文件算进去。如果基线里没有 `.copilot-deliver.json` 而工作区里已经有，普通 `copilot-deliver audit` 会报 `config-not-at-base-ref` 并失败（新添加的受保护路径文件也可能被标出来）；只在这个首次窗口里手动跑 `copilot-deliver audit --bootstrap`，再跑 `verify`。标准项目生成的 `scripts/verify.sh`、CI workflow 和自动 Runner 都不会自动加 `--bootstrap`。demo 的 `scripts/audit-gate.mjs` 会带 `--bootstrap` 调原生审计，再用上游的严重级别拆分：反作弊发现是致命的；像 `.github/`、`tests/e2e/`、`scripts/verify.sh` 被改这类治理发现（`protected-path-modified`）只报给 CODEOWNERS 审阅，不阻塞交付。这个包装脚本只用于 demo 的 UI/手动流程和 demo CI。门禁退出码是 `0` 就继续，而且 demo 里不要再用 `copilot-deliver audit` 叠一次范围不同的审计。

### 同一运行编号：失败回执和成功回执

失败时用同一个运行编号执行下面这段失败回执。如果 `checkpoint` 退出码是 `3`，立刻停下——不要改代码，也不要再记成功回执。两次回执写的是同一个 Stage 2 路径，后一条成功回执会覆盖文件；运行状态文件里保留尝试历史：

```sh
# 门禁没过，比如 AC-2 没下载到 orders.csv
copilot-deliver checkpoint --run order-export-20270101 --stage 2 \
  --status failed \
  --error "AC-2: Export CSV 没有下载 orders.csv" \
  --spec docs/specs/order-export.md
# 回执：.copilot-deliver/stages/order-export-20270101-stage-2.json（status=failed）
```

修好原因、重跑 `verify` 和审计入口并且都通过（两者退出码都是 `0`）之后，才用下面单独的一块记成功。不要在失败后紧接着记 `done`：

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 2 \
  --status done \
  --summary "AC-1 到 AC-4 全绿；verify 和审计都通过" \
  --spec docs/specs/order-export.md
# 回执：.copilot-deliver/stages/order-export-20270101-stage-2.json（status=done）
```

`checkpoint` 会把错误文本归一化成一个指纹。同一个归一化错误连续出现三次（`maxRepairRounds` 默认就是 3），或者出现 `contract_conflict`，它就会在仓库根写出 `BLOCKED.md` 并以退出码 `3` 结束。这时立刻停下，读 `BLOCKED.md`，交给人决定下一步；细节看 [排查清单](/copilot-deliver-guide/zh/08-troubleshooting/)。

如果实现阶段发现冻结契约拦住了需求（例如必须新增服务端导出接口或改 schema），用 `contract_conflict` 配 `--reason` 记下来：

```sh
copilot-deliver checkpoint --run order-export-20270101 --stage 2 \
  --status contract_conflict \
  --reason "导出需要新增服务端接口，超出冻结的 GET /api/orders 契约" \
  --spec docs/specs/order-export.md
```

它同样会写出 `BLOCKED.md` 并退码 `3`。停下来让人批准改契约或者把 spec 收窄，别自己改冻结的 spec 或 schema。

## Stage 3：提交、证据和验证交接

先在交付分支上提交业务代码和测试，**再**生成最终证据，这样 manifest 绑定的才是真实提交 SHA。生成证据只会读取磁盘上已有的报告文件，不能证明它们来自这次提交，所以旧报告也能绑定到新的 `HEAD`。最终提交后，先重跑相关测试（Playwright；logic AC 还要重跑单测和覆盖率）生成新报告，再生成并检查 manifest。如果某个自动流程或钩子在证据生成之后才提交，manifest 就可能落后——提交后要重建证据并重新检查。

证据怎么来，取决于证据模式：

- `ui` 标准：标准项目必须配置一个 `evidence` 能解析的 Playwright reporter，例如 `copilot-deliver/playwright-reporter` 并设置 `outputFile: ".copilot-deliver/evidence/playwright-raw.json"`（这是 `evidence` 默认自动查找的路径；否则用 `--playwright-report` 指定）。通过测试标题或 `ac` annotation 把测试映射到 `AC-n`（demo 会标 `ac`、`state`、`route` 和 `viewport`），并附上真实的截图文件，以及名称含 `axe`、JSON 里带 `violations` 数组或 `violationCount` 的 axe 报告附件。reporter 会记录这些附件，生成证据时再对截图文件算哈希。
- 你自己 spec 里的 `logic` 标准：先跑 `.copilot-deliver.json` 里 `evidence.unit` 配置的单测和覆盖率命令，再用同一条命令生成证据；默认报告位置对不上时，用 `--test-report` / `--coverage-report` 指定。

最终提交后，生成并检查 manifest。只执行你项目对应的那一块。

通用 / 标准项目（最终提交后，先跑项目自己的 E2E 命令，让 Playwright 报告是新的）：

```sh
copilot-deliver evidence --spec docs/specs/order-export.md --json
copilot-deliver evidence --check --spec docs/specs/order-export.md
```

demo 仓库（最终提交后再跑；CLI 用 `pnpm exec` 调）：

```sh
pnpm test:e2e
pnpm exec copilot-deliver evidence --spec docs/specs/order-export.md --json
pnpm exec copilot-deliver evidence --check --spec docs/specs/order-export.md
node scripts/verify-evidence.mjs --json
```

`copilot-deliver evidence` 会写出 `.copilot-deliver/evidence/evidence.json` 和追溯表 `pr-evidence-table.md`。确认每条 AC 都是 `VERIFIED`，`failed: 0`、`unverified: 0`。`evidence --check --spec` 要求 spec 已经提交在 `HEAD` 上，并且和提交版本完全一致；没提交或工作区里改过 spec 都会让检查失败。它还会拿 manifest 的提交 SHA 对 `HEAD`，检查截图是否存在且 SHA-256 哈希一致，并在有 logic 证据时按已提交的 spec 重新推导；demo 的 `scripts/verify-evidence.mjs` 还会检查 summary 里 `failed` 和 `unverified` 为 0。修完或新提交后又出现检查失败，就先解决原因、重跑测试、重新提交、重建证据，再检查一遍，然后才交接。

### 机械检查与 UI 证据要求

`copilot-deliver evidence` 在一条 `ui` AC 至少有一个映射测试、且没有记录以下失败时，会把它标成 `verified`：任一映射测试不是 `passed`、引用到的截图缺失、引用到的 axe 附件缺失或无效，或者 axe 报了违规。它不要求必须存在截图附件或 axe 来源——一个通过但没有截图、也没有 axe 附件的映射测试，同样可能被标成 `verified`。对 UI 证据来说，`evidence --check --spec` 只会重新哈希 manifest 里已经列出的截图；它不能证明 UI 截图或 axe 结果确实存在、真实可信，也不能证明断言覆盖了这条验收标准。

把 `VERIFIED` 当成机械检查，而不是完整的 UI 证据要求。交接前逐条人工审阅：读绑定的断言，打开每个要求的状态和视口对应的截图，并检查真实的 axe 结果而不是只看标签。实现者应该先做这轮自查，独立验证者必须再确认一遍。

全部绿了以后，Stage 3 会停在 **`Pending read-only verifier`**。就停在这里，别自报 `APPROVE`，也别用子 agent 或同模型会话调 `deliver-verifier`。去一个全新会话里选 `deliver-verifier` agent，并换一个不同的模型完成交接；具体步骤和 `UNVERIFIED` / `CHANGES_REQUESTED` 怎么退回实现，看 [交接给只读验证者](/copilot-deliver-guide/zh/06-verifier-handoff/)。如果修复或新提交让提交 SHA 与验证者审阅过的不一致，就必须重新独立交接给另一个模型上的全新验证者会话，不能复用之前的审阅。

## 接下来

去 [交接给只读验证者](/copilot-deliver-guide/zh/06-verifier-handoff/) 把 Stage 3 收尾，或者对比一下 [本地自动 Runner](/copilot-deliver-guide/zh/05-run-local-auto-runner/)。
