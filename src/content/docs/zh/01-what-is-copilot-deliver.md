---
title: 认识 copilot-deliver：它到底帮你干什么
description: 用大白话讲清 copilot-deliver 的定位、四阶段流水线，以及它和「直接让 AI 写代码」的四个关键区别。
order: 1
chapter: what-is
---

# 认识 copilot-deliver：它到底帮你干什么

先给你一句总结：**copilot-deliver 把 GitHub Copilot Agent 的工作，变成一条有门禁（gate）的交付流水线（delivery pipeline）：规格 → 受控实现 → 只读验证 → Pull Request。**

它管的不是「AI 能不能写出代码」，而是「写出来的东西有没有按规矩来、有没有证据、能不能追溯」。你给它一份写好的规格（spec），它带着 Agent 一路走完四个阶段，每个阶段都会留下人和下一阶段能检查的东西：澄清结果、失败的验收测试、通过的验证、证据清单（evidence manifest），以及独立验证者的结论。

## 整条流水线长什么样

在四个阶段之前，还有一个**可选的准备步骤**：把一句模糊需求聊成已确认的 spec。它不在流水线里，也不替代 Stage 0：demo 仓库额外提供 `grill-spec` 技能做需求访谈；普通项目里 `init` 只生成四个交付技能，可以按同样的问题手写 spec；如果已经有获批 spec，就直接从 Stage 0 开始。具体做法见[写一份规格](/copilot-deliver-guide/zh/03-write-a-spec/)。

```text
可选访谈（demo：grill-spec；普通项目手写）
  -> spec / issue
  -> Stage 0：消除阻塞性歧义
  -> Stage 1：校验已冻结的契约并添加带 AC 标记的失败测试
  -> Stage 2：受控实现（连续 3 次相同失败 -> BLOCKED.md）
  -> Stage 3：证据 + 全新上下文、只读验证
  -> PR 追溯：AC <-> Test <-> Evidence <-> Status
```

接着我们把每个阶段拆开说。

### Stage 0：先把歧义问清楚

起点可以是 `docs/specs/` 下的一个 spec 文件，也可以是 GitHub Issue（自动 Runner 支持）。从交付一开始，spec 和契约文件就按受保护内容对待：`PreToolUse` 钩子会拦截对 `docs/specs/`、`schemas/` 等路径的写入，交付规则把 spec 和契约冻结住，后面阶段不能改，Stage 0 只读检查它们。交付启动时并不计算 SHA；spec 的 SHA-256 是后来才进记录的，即证据清单里的 `specSha256`。写代码前，Agent 先把验收标准（Acceptance Criteria，简称 AC）、UI 状态、视口和冻结契约（Frozen Contract）理一遍，再过一遍盲点：错误状态、权限、空数据这些边界情况。

- spec 清楚，Stage 0 记一个 `clear` 结论，接着往下走。
- 有阻塞歧义，就问聚焦的问题并给出推荐选项，停下来等你回答。
- spec 和冻结契约冲突，就停下来，不会自己编字段或接口。

### Stage 1：校验已冻结的契约，先写失败的测试

Stage 1 先检查已经冻结的契约和 spec 是否一致，再把每条 AC 变成失败的测试。UI 类的 AC 写 Playwright 验收测试；标了 `[logic] [sources: ...]` 的纯逻辑 AC，写完整标题里包含 `AC-n` 的单元测试或组件测试。契约文件和 spec 从交付开始就只读；如果发现契约必须改，运行会停下来走人工批准，不会自己改冻结文件。

### Stage 2：受控实现，错了三次就熔断

Agent 每次只写能让失败测试变绿的最小改动，然后跑验证和审计门禁。修复循环是有上限的：Stage 2 累计修复轮次达到 `runner.maxRepairRounds × 2`（默认 6 次），或者 `checkpoint` 记录到同一个归一化后的错误指纹（error fingerprint）连续达到上限（`runner.maxRepairRounds`，默认 3 次）、又或者碰到冻结契约冲突，就会触发熔断（breaker）：在仓库根目录写出 `BLOCKED.md`，停下来等人。它不会一直瞎试下去。

不同命令的退出码要分开看，别只盯着有没有报错：

| 命令 | 退出码与判断依据 |
| --- | --- |
| `checkpoint` | 同一个归一化错误指纹连续达到上限，或记录了 `contract_conflict`：写出 `BLOCKED.md`，退出码 `3`；正常记录成功为 `0` |
| `run` | 运行被阻塞（熔断、契约冲突、验证失败等）或出错：退出码 `1` |
| `watch` | 任意一轮处理的运行失败或被阻塞：退出码 `1`；普通输出只有一行汇总，要看每个条目的状态得用 `watch --json` |
| 等待澄清 | `run`/`watch` 可能返回 `0`，但状态是 `awaiting_clarification`；仍要读取状态和问题文件/Issue 回复，不能把 `0` 当成已完成 |

`watch` 的普通输出只是一行汇总（`Watch completed after N iteration(s), M item(s).`，结果不是 ok 时是 `Watch failed after N iteration(s), M item(s).`）。要看每个条目发生了什么，用 `watch --json` 读 `processed[].status`（`pending`、`running`、`awaiting_clarification`、`blocked`、`succeeded`、`failed`），或者读 runner 状态目录下的运行状态文件（默认 `.copilot-deliver/state/`）。汇总行和 `0` 退出码都说明不了单个条目的结果。

### Stage 3：拿证据，只读验证

这一阶段把实现整理成一份确定的证据清单，按 AC 的证据模式分开看：`ui` 任务看 Playwright 测试、截图哈希（screenshot hash）和无障碍（axe）结果；`logic` 任务看完整标题里包含 `AC-n` 的通过的单测/组件测试和覆盖率报告。每条 AC 都对应它的测试/产物、证据模式和状态。清单里还会记下 spec 的 SHA-256（`specSha256`），这样 `copilot-deliver evidence --check` 就能证明交付的 spec 就是产出这批证据时的那一份。然后交给一个**全新上下文**、**只读**的验证者（verifier）来审 diff 和证据。

清单里每条 AC 的状态是机械检查，不是达标的证明：`verified`、`failed` 或 `unverified`。`ui` 类 AC 至少有一条映射测试、且没有记录以下失败项——任一映射测试不是 `passed`、被引用的截图或 axe 产物缺失或无效、或报告了 axe 违规——就会被标成 `verified`；它并不要求必须真的有截图或 axe 来源：一条通过测试即使完全没附截图和 axe 附件，也照样可能被标成 `verified`。所以在 VS Code Agent UI 和无头运行两种模式下，都不能把 `verified` 当成达标证明：要检查真实产物（每个必需状态和视口的截图与 axe 结果），并亲自读绑定的断言。没有映射到任何 Playwright 测试的 AC 会是 `unverified`；映射测试未通过、引用的产物缺失或无效、或者报了 axe 违规时会变成 `failed`。无头运行还可能照样打印汇总，所以要读每条 AC 的状态，而不是汇总行。

在 VS Code Agent UI 里，实现会停在 `Pending read-only verifier`，由你手动交接，并在模型选择器里核对验证者用的是和实现者不同的模型；在本地自动 Runner 里，验证会话会自动起，具体模型检查见下一节。

### 模型怎么配、怎么核对

- 工具不内置任何模型 ID：`.copilot-deliver.json` 默认把 `runner.implementerModel` 和 `runner.verifierModel` 留空。
- **VS Code Agent UI 模式**不需要配置这两个字段，直接在界面里选择和切换模型。
- **无头 `run` / `watch`**（包括 `mock` 驱动）启动前会检查模型配置：缺值或只有空白会报 `ConfigError`；去掉首尾空格并忽略大小写后两个值相同，会报 `TrustBoundaryError`。
- 默认的 `vscode-agent` 驱动用 `code chat -m <mode>` 派发阶段，`-m` 指定的是 agent/模式，不是模型。所以配置校验通过只说明两个模型名已填写且不同，**不能证明 VS Code 真的切到了验证模型**；交接后要在聊天界面的模型选择器或会话信息里核对当前模型确实与实现者不同。
- 只有 `copilot-cli` 驱动会把配置值作为 `--model` 显式传给实现者和验证者。`mock` 也会做同样的配置检查，但它是离线模拟，不会真实调用模型或推送。

### PR：每一项都有出处

验证通过后，自动 Runner 会开一个 PR，正文里带逐条 AC 的追溯表：`AC <-> Test <-> Evidence <-> Status`。审的人看到的是「哪条被什么证明了」，不是一段总结。

## 它和「直接让 AI 写代码」的四个区别

1. **Fail-closed 门禁，拒绝时会解释怎么继续。** 输入有歧义或格式不对，门禁就停下来告诉你该修什么；不会瞎猜，不会跳过检查，也不会把报错降级成警告继续跑。
2. **安全不靠 Agent 自觉。** 受保护路径、冻结契约、危险的 shell 命令，是 `PreToolUse` 钩子和 CLI 强制的，不是靠提示词求 Agent「小心点」。同样的审计和验证规则也对着可信基线（base ref）生效。
3. **独立的只读验证者审证据。** 验证者在全新上下文里拿着只读工具来审；无头运行要求配置两个不同的模型，`copilot-cli` 会用 `--model` 显式传入，VS Code UI / `vscode-agent` 路径则需要你在界面里选择并核对验证模型。它可以把缺证据的 AC 标成 `UNVERIFIED` 并要求修改，实现者则被禁止自己验证。
4. **不需要 MCP server 或 VS Code 扩展。** `init` 生成的都是普通仓库资产：配置、钩子、agent、技能（skill）、spec 模板和验证脚本。VS Code Agent UI 和命令行 Runner 都靠这套东西工作。

## 两种跑法：UI 模式和自动 Runner

| | VS Code Agent UI（`vscode-ui`） | 本地自动 Runner（`vscode-agent` / `copilot-cli`） |
| --- | --- | --- |
| 入口 | 选择 `deliver`，运行 `/deliver docs/specs/order-export.md` | `copilot-deliver run docs/specs/order-export.md` 或 `watch` |
| 工作区 | 当前 checkout 与分支 | `.copilot-deliver/worktrees/` 下的隔离 worktree：从当前分支（detached HEAD 时从当前提交）创建，已存在则复用。真实开 PR 要从已推送的目标分支启动：detached HEAD 会把提交 SHA 当作 `--base`，分支推送后 PR 可能创建失败 |
| 模型配置 | 在 UI 为验证者选不同模型，交接后核对当前模型 | 配置两个不同的模型；`copilot-cli` 显式传 `--model`，`vscode-agent` 需在界面核对 |
| 交接 | 人工启动 `/deliver` 并确认验证交接 | `code chat` 调度阶段；验证器使用全新会话 |

简单说：UI 模式是你坐在 VS Code 里点按钮、手动交接验证；Auto-Runner 是命令行自动跑、自动交接，适合挂后台。两种模式流程和门禁一样，只是「谁按按钮」的区别。

自动 Runner 有两点要先知道。它**不会**帮你安装项目依赖和浏览器：运行前自己装好依赖（包括 Playwright 浏览器），否则验证和证据阶段会因为缺工具而失败。Stage 2 跑的是 copilot-deliver 自带的审计，对着基线做检查，**不会**调用仓库自带的包装脚本；所以像 demo 那样自带审计门禁的仓库，把它留在自己的 CI 里跑。

## 先给个时间预期

第一次交付通常**以小时计**（这是经验估算，不是硬承诺）：Stage 0 和 Stage 1 一般几分钟，Stage 2 看功能大小，可能几十分钟到几小时，Stage 3 几分钟。UI 模式因为要人工交接验证，会比 Auto-Runner 多出一些等待时间；同一仓库里后续交付通常会快一些。各阶段典型耗时在[快速开始](/copilot-deliver-guide/zh/02-quickstart/)那章有张表。

## 它不做什么

- 不自动合并，也不直接推 `main`。
- 本地钩子只能拦误操作；真正的生产强制还得靠 GitHub Rulesets、分支保护、`CODEOWNERS` 和 CI 检查。

## 接下来去哪

- 去 [快速开始](/copilot-deliver-guide/zh/02-quickstart/) 把 copilot-deliver 装进你的项目。
- 看 [写一份规格](/copilot-deliver-guide/zh/03-write-a-spec/)，知道一份好规格该怎么写。
- 选跑法：[VS Code Agent UI](/copilot-deliver-guide/zh/04-run-vscode-agent-ui/) 或 [本地自动 Runner](/copilot-deliver-guide/zh/05-run-local-auto-runner/)。
- 想弄清楚门禁怎么强制执行，看 [信任边界与门禁](/copilot-deliver-guide/zh/07-trust-boundaries-and-gates/)。
