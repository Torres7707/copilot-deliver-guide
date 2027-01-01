---
title: 写一份能交付的规格（spec）
description: 照着 docs/specs/_template.md 逐段写：验收标准、证据模式、UI 状态、视口、冻结契约和范围外事项。
order: 3
chapter: write-a-spec
---

# 写一份能交付的规格（spec）

copilot-deliver 干活前先看你的规格（spec）。spec 写得清楚，后面少绕很多弯路。这一章先用订单导出把「从一句需求到已确认规格」串起来，再照着 `init` 生成的模板，一段一段过。

## 可选访谈：把需求聊成已确认的 spec

写 spec 之前，先分清三件事：能从仓库查到的**事实**、要由业务方决定的**决策**，以及你暂时做的**假设**。需求访谈是可选的，不属于流水线 Stage 0–3，也不能替代 Stage 0。

### 两条路径

- **demo 路径：`grill-spec`**。demo 仓库额外提供一个 [`grill-spec` 技能](https://github.com/Torres7707/copilot-deliver-demo/blob/7b32e370db99f25424be187669947f0c7c84c1c1/.github/skills/grill-spec/SKILL.md)（`.github/skills/grill-spec/SKILL.md`），把 PM 或用户的一句话通过访谈变成已确认、可放进 `docs/specs/` 的 spec。普通项目跑 `copilot-deliver init` **不会**生成这个技能（只生成四个交付技能）。
- **手写路径：按同样的问题自己整理**。没有 `grill-spec` 也能做：对照 `docs/specs/_template.md` 问业务方，把回答整理成完整草稿，再手写进 `docs/specs/order-export.md`。
- **已有获批 spec**：跳过访谈，直接进 `/deliver docs/specs/order-export.md`；Stage 0 仍会检查这份已确认的 spec。

本章统一用 `docs/specs/order-export.md` 举例。demo 仓库里已经有这个文件（一份故意尚未实现的订单导出示例），**不要覆盖它**；想照示例走一遍，可以把它当参考答案，或在普通项目里写自己的同名规格。

### 用自然语言发起访谈

`grill-spec` 是靠一句普通的聊天请求触发的，不是一个直接写文件的命令。让 Copilot 先做访谈，并且在我批准草稿之前不要写任何文件：

```text
用 grill-spec 技能先访谈我这条需求，在写任何文件之前：
「把订单导出成表格。」
按编号提问，每个问题给出推荐答案；在我批准最终草稿之前，不要创建或修改任何文件。
```

技能先读仓库、再提问：能从代码里查到的事实它自己先查清，然后才发出第一轮前沿问题（编号问题 + 推荐答案）。完整草稿先在对话里贴出来；只有你明确批准之后，它才会写进 `docs/specs/`。

### 先调查，再分轮问

访谈不是一上来抛一堆问题。先自己查仓库里的事实：现有 spec、`docs/feature-map.md`、`schemas/openapi.yaml`、源码、测试、mock 场景和路由。能从仓库查清的别拿去问业务方；查不到的事实也别编，说明你查了什么再问。

把决策按依赖关系分轮：一轮只问前置条件已经定下来的问题；每个问题编号，给出**推荐答案和理由**，需求方回「同意」就等于接受推荐。等这一轮答完，再问依赖这些答案的下一轮。

下面用一个**假设的**订单导出需求演示（不是 demo 仓库现有代码的行为，推荐值和细节只是教学示例）：

> 需求方说：「把订单导出成表格。」

**第一轮**先定范围，问「导出当前页，还是所有符合筛选条件的订单？」：

> **Q1：导出当前页，还是所有符合筛选条件的订单？**
>
> - 导出当前页：屏幕上现在显示的那几行。
> - 导出所有符合筛选条件的订单：接口按当前状态筛选和搜索词返回的全部订单。
>
> **推荐：导出当前页——也就是实际渲染在屏幕上的那些订单，按显示顺序。** 理由：渲染出来的列表和接口的筛选结果不是同一批数据。`src/mocks/handlers.ts` 只是按 `status` 和 `q` 过滤静态的 `ORDERS` 样本，而 `src/App.tsx` 会把本次会话里新建的订单插到该结果前面（`[...createdOrders, ...listState.orders]`），所以新建的订单即使不符合当前筛选也会渲染出来。导出渲染出来的行，CSV 才和屏幕一致；导出接口的筛选结果，会悄悄丢掉这些行。

收到 Q1 的回答后，再追问依赖它的导出列、`email` 的范围与权限、数量上限，以及列表请求失败时的行为（仍是假设情境，具体选项和数值要由业务方拍板）：

> **Q2：CSV 包含哪些列？`email` 这一列可以导出吗？单次导出的数量上限是多少？** 超过上限是截断、拒绝并提示，还是先弹窗确认？
> **推荐：** 就导出列表行的七列——`id,customer,email,status,itemsCount,total,createdAt`——`email` 对每一行都带上，但只针对操作者本来就有权查看的订单；导出不会带来列表之外的任何权限。不设行数上限，也不截断：CSV 装下全部渲染出来的行。如果业务方后来想要上限，那是一个新决策：要拿到具体行数和超限提示方式，并在草稿定稿前敲定，不要留占位。
>
> **Q3：`GET /api/orders` 返回 403 时页面怎么处理？**
> **推荐：** 沿用订单控制台现有的 403 处理，不渲染汇总栏，也不显示导出控件（demo 现有 `order-export.md` 就是这么约定的，下面草稿的 `Error` 状态也这么写）；另一种是保留汇总栏、只把导出按钮置灰并说明无权限。
>
> **Q4：`GET /api/orders` 请求返回 500 时页面怎么处理？**
> **推荐：** 不渲染汇总栏和导出控件，走现有错误面板并提供重试。这和下面草稿里的 `Error` 状态一致（500 状态下不渲染，并使用现有错误面板和重试），AC-4 也已经把导出控件在服务端错误状态下设为不可用，所以失败行为草稿已经覆盖，不用再加一条验收标准。这个问题只管列表请求；客户端生成 CSV 本身失败怎么办是另一个决策，不在这份 spec 里。

### 两次确认再落盘

分轮问题都答完后，还有两次确认：

1. **第一次确认：复述范围与边界。** 用大白话把刚谈好的内容说回给需求方确认，例如：「导出的是屏幕上实际渲染出来的订单，按显示顺序，包括本次会话里新建的订单（控制台把它们放在接口筛选结果前面）；CSV 是七列 `id,customer,email,status,itemsCount,total,createdAt`，`email` 只针对你本来就有权查看的订单，不带来列表之外的权限；不设行数上限也不截断；不新增后端接口或字段，CSV 在客户端生成；403 时不渲染汇总栏和导出控件；500 走现有错误面板并提供重试；不做 XLSX/PDF、服务端导出或导出历史。对吗？」这一步只确认理解，不写文件。
2. **第二次确认：完整草稿和目标路径。** 把完整、符合 `docs/specs/_template.md` 的草稿贴出来，包含标题、状态、负责人、六个章节，并写明准备写入的路径（本章统一是 `docs/specs/order-export.md`），明确请需求方批准。只有对方明确批准后才写入；没批准就继续改草稿。

**未决事项绝不进草稿。** 只要还有问题没答——业务方可能还想加的数量上限、错误面板的确切文案、负责人——这份草稿就还不是最终草稿：继续分轮问，直到答案敲定，文件保持 `Status: Draft`。草稿某一段里出现「TBD」、省略号或问号，就说明这一轮还没结束；这不是把未决事项带进完整草稿的方式。

### 完整模板示例

目标路径：`docs/specs/order-export.md`。下面这份完整草稿沿用 demo 现有的同名文件，并写明这次访谈敲定的决策：导出渲染出来的行（含本次会话新建的订单）、固定七列和 `email` 的范围，以及 500 状态下使用现有错误面板并提供重试。**demo 里已经有这个文件，不要覆盖它**；普通项目手写时才写到这个路径，并确认标题、负责人和状态符合你的仓库约定（demo 现有文件写的是 `Status: Ready for delivery (not yet implemented)`、`Owner: @maintainers`）。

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

本例渲染出来的列表有两个来源：`src/mocks/handlers.ts` 按 `status` 和 `q` 过滤静态的 `ORDERS` 样本，`src/App.tsx` 把本次会话新建的订单放在该结果前面。渲染出来的行因此和接口的筛选结果不是同一批数据——这正是草稿要导出渲染行、并按显示顺序导出的原因，也是七列和 `email` 范围要写清楚、而不是默认带过的原因。这份草稿回答的就是上面 Q1–Q4 的推荐答案。

**logic AC 和 demo 的 UI AC 要分清：** demo 现有 `docs/specs/order-export.md` 的 AC-1..AC-4 全部是默认的 `ui` 证据模式（连 AC-3 的 CSV 转义也没标 `[logic]`），所以交付这份 spec 时它们要靠 Playwright 测试、截图哈希和 axe 检查来证明；但这份 spec 尚未实现，目前没有测试或证据。不要把 demo 那四条当成 logic 示例。如果你在自己的项目里把 CSV 转义写成纯逻辑 AC，可以这样声明：

```markdown
- **AC-3** [logic] [sources: src/lib/csv.ts]: CSV values containing commas, double quotes, or newlines are quoted correctly.
```

这样它需要的是完整标题里包含 `AC-3` 的单元测试和覆盖率报告，不用截图/axe；这是新规格自己的决策，不要回头改 demo 的 `order-export.md`。

### 保护规则和落盘

- `docs/specs/` 和 `schemas/` 在交付过程中受保护：`preToolUse` 钩子会拦截对 `docs/specs/` 等受保护路径的修改；spec 获批放进 `docs/specs/` 后，交付规则把它冻结住，Stage 0 只读检查，Stage 1/2 不能改，发现契约冲突就停下写 `BLOCKED.md` 并走人工批准。冻结靠的是钩子和规则，不是交付启动时就算出的哈希：spec 的 SHA-256 在证据阶段计算，并作为 `specSha256` 记进证据清单，`copilot-deliver evidence --check` 会拿它和文件比对。
- 如果钩子拦住了 agent 写入 `docs/specs/order-export.md`，不要让 agent 绕过钩子或强改权限；把已批准的草稿交给有权限的人（仓库负责人或 CODEOWNERS 审阅人）按正常审阅流程落盘，再开始 `/deliver`。
- 获批之后，由人工把 spec 和 `init` 生成的脚手架提交好，再开始交付。工作树来源和审计基线是两回事：Runner 首次会从你当前的分支（或 detached `HEAD` 时的当前提交）创建 worktree，同一 slug 已有 worktree 时则复用；它 Stage 2 的审计把当前分支名（或 detached 时的 SHA）当作基线 ref，而单独跑 `copilot-deliver audit` 默认用 `origin/main`（没有就退到 `main`）。spec 已经提交在当前分支上时，新建的 worktree 里会有它；但复用的 worktree 会保留里面已有的内容，而且对于仓库内的 spec 路径，只要 worktree 里存在这个文件，Runner 就会优先用 worktree 里的版本——哪怕它是过时的——只有 worktree 里缺这个文件时才回读源路径。启动前先检查 worktree 里的 spec 和你要交付的 spec 是否一致，这样交付过程和 `copilot-deliver evidence --check --spec <path>` 看的才是同一份文件。
- 不要覆盖 demo 已有的 `docs/specs/order-export.md`；想练手就换一个目标文件名，或在普通项目里写同名文件。访谈只产出这一份 spec，不该顺手改应用代码、测试、schema、配置或其他 spec。

## 模板在哪

spec 放在 `docs/specs/` 下。`copilot-deliver init` 会把起手模板写到你的项目里的 `docs/specs/_template.md`。这个文件是**生成**出来的，源头是上游仓库里的托管模板源码；上游仓库本身并没有一个静态的 `docs/specs/_template.md` 文件。想看或比对模板本体，看上游的 [src/init/templates.ts](https://github.com/Torres7707/copilot-deliver/blob/main/src/init/templates.ts)。

要写新功能，就把模板复制一份改个名，放到 `docs/specs/` 下；用 `cp -n` 保证已有文件永远不会被覆盖。本章示例统一用 `docs/specs/order-export.md`（普通项目里复制模板时用这个路径，demo 里已有同名示例，别覆盖）：

```sh
# 普通项目里从模板起一份新 spec；-n 遇到已有文件不会覆盖
cp -n docs/specs/_template.md docs/specs/order-export.md
```

## Summary

用 2—3 句说清用户遇到什么问题、做完以后是什么结果。别写实现细节，写「用户能看到什么」。

```markdown
## Summary

Operators can export exactly the orders currently visible after filtering and searching,
so the downloaded CSV matches what is on screen.
```

## Acceptance Criteria

这是整份 spec 的核心。每条验收标准（Acceptance Criteria，简称 AC）都要能被观察、能被测试，用编号列出来：

```markdown
## Acceptance Criteria

- **AC-1**: The summary bar shows the visible order count and total, and updates when filters change.
- **AC-2** [logic] [sources: src/csv.ts]: Fields containing commas, quotes, or newlines are quoted correctly.
```

### AC 的证据模式

每条 AC 都要声明自己靠什么证明。就两种证据模式（evidence mode）：

| 模式 | 怎么声明 | 算什么「已验证」 |
| --- | --- | --- |
| `ui`（默认） | 不用标注 | Playwright 测试通过 + 截图哈希（screenshot hash） + axe 无障碍检查零违规（zero violations） |
| `logic` | `[logic] [sources: src/your-file.ts]` | 完整测试标题里包含 `AC-n` 的通过的单测/组件测试 + 达到配置阈值的覆盖率报告 |

几个要点：

- `ui` 是默认值，适合用户能看到、能点到的东西，证据靠视觉和无障碍检查。
- `logic` 适合纯逻辑，比如解析、格式化、校验、舍入。用 `[sources: ...]` 指向这条 AC 覆盖的源文件；测试标题里必须含 `AC-n`（比如 `AC-2`），覆盖率要满足 `.copilot-deliver.json` 里的 `evidence.unit.coverageThresholds`（默认行覆盖 80%、分支覆盖 75%）。
- 证据模式属于冻结的 spec。基线（base ref）里已经是 `ui` 的标准，不能降级成 `logic` 来躲截图或 axe 检查。
- 一个碰巧标题里带相同 `AC-n` 的旧测试不算证据；断言必须真的在测这条 AC 的内容。

## UI States

做界面的功能，把四种状态写清楚：

- **Loading**：骨架屏、转圈，还是按钮置灰？
- **Empty**：没数据时展示什么文案，主按钮是什么？
- **Error**：行内提示还是顶部横幅？`401`、`403`、`5xx` 分别怎么重试？
- **Success**：成功后给什么反馈，最终渲染成什么样？

Stage 0 的盲点检查和验证者都会拿这些状态去对 AC。写具体行为，别写「正常处理错误」这种含糊话。

## Responsive Viewports

流水线的证据配置默认跑两个视口：

- `1440x900`（桌面 desktop）
- `390x844`（手机 mobile）

spec 里把适合你这个功能的视口列出来，值跟证据配置保持一致。

## Frozen Contract

把实现开始前必须定下来的接口、数据结构和共享类型写在这里，比如：

```markdown
## Frozen Contract

- `GET /api/orders` returning `OrderList`; reuse `Order` from `schemas/openapi.yaml`.
- No new endpoints, fields, or schema changes are required or permitted.
- Contract edits are frozen during automated delivery; changes require human approval.
```

交付一开始，契约和 spec 文件就是受保护的。如果实现中发现契约必须改，运行会以契约冲突停住并写出 `BLOCKED.md`，而不是去改冻结文件。真要改，得走人工批准（human approval）。

## Out of Scope

明确写清不做什么，比如：

```markdown
## Out of Scope

- Server-side export endpoints or scheduled exports.
- Additional export formats such as XLSX or PDF.
- Refactoring unrelated screens.
```

这能把实现者的改动围在范围内，也给验证者一条可执行的边界。

## 跑之前的清单

- 每条 AC 都有 `AC-n` 编号，描述的是能观察到的结果。
- 证据模式标对了：默认 `ui`，纯逻辑用 `[logic] [sources: ...]`。
- UI 状态覆盖了 loading、empty、error、success。
- 页面是响应式的，就把两个视口都写上。
- 冻结契约明确了什么不能改。
- Out of Scope 能防止顺手扩范围。

规格确认并写入后（demo 里直接用现成的 `docs/specs/order-export.md`，不要覆盖），用 `/deliver docs/specs/order-export.md` 进入下一章 [VS Code Agent UI](/copilot-deliver-guide/zh/04-run-vscode-agent-ui/)；Stage 0 的 `deliver-spec-seams` 仍会检查这份已确认的 spec 和冻结契约，访谈不能替代它。也可以看 [本地自动 Runner](/copilot-deliver-guide/zh/05-run-local-auto-runner/)。
