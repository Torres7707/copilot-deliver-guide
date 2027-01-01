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

```text
spec / issue
  -> Stage 0：消除阻塞性歧义
  -> Stage 1：校验契约并添加带 AC 标记的失败测试
  -> Stage 2：受控实现（连续 3 次相同失败 -> BLOCKED.md）
  -> Stage 3：证据 + 全新上下文、跨模型只读验证
  -> PR 追溯：AC <-> Test <-> Evidence <-> Status
```

接着我们把每个阶段拆开说。

### Stage 0：先把歧义问清楚

起点可以是 `docs/specs/` 下的一个 spec 文件，也可以是 GitHub Issue（自动 Runner 支持）。写代码前，Agent 先把验收标准（Acceptance Criteria，简称 AC）、UI 状态、视口和冻结契约（Frozen Contract）理一遍，再过一遍盲点：错误状态、权限、空数据这些边界情况。

- spec 清楚，Stage 0 记一个 `clear` 结论，接着往下走。
- 有阻塞歧义，就问聚焦的问题并给出推荐选项，停下来等你回答。
- spec 和冻结契约冲突，就停下来，不会自己编字段或接口。

### Stage 1：校验契约，先写失败的测试

契约对齐后，每条 AC 先变成失败的测试。UI 类的 AC 写 Playwright 验收测试；标了 `[logic] [sources: ...]` 的纯逻辑 AC，写完整标题里包含 `AC-n` 的单元测试或组件测试。从这时候起，契约文件和 spec 都当只读看待。

### Stage 2：受控实现，错了三次就熔断

Agent 每次只写能让失败测试变绿的最小改动，然后跑验证和审计门禁。修复循环是有上限的：同一个归一化后的错误指纹（error fingerprint）连续出现 3 次（可用 `runner.maxRepairRounds` 调，默认 3），或者碰到冻结契约冲突，就会触发熔断（breaker）：在仓库根目录写出 `BLOCKED.md`，以退出码 `3` 停下来等人。它不会一直瞎试下去。

### Stage 3：拿证据，换模型只读验证

这一阶段把实现整理成一份确定的证据清单：每条 AC 对应到它的测试、截图哈希（screenshot hash）、无障碍检查结果和状态。然后换一个**不同模型**、**全新上下文**、**只读**的验证者（verifier）来审 diff 和证据。

在 VS Code Agent UI 里，实现会停在 `Pending read-only verifier`，由你手动交接；在本地自动 Runner 里，验证会话会用 `runner.verifierModel` 自动起。

### PR：每一项都有出处

验证通过后，自动 Runner 会开一个 PR，正文里带逐条 AC 的追溯表：`AC <-> Test <-> Evidence <-> Status`。审的人看到的是「哪条被什么证明了」，不是一段总结。

## 它和「直接让 AI 写代码」的四个区别

1. **Fail-closed 门禁，拒绝时会解释怎么继续。** 输入有歧义或格式不对，门禁就停下来告诉你该修什么；不会瞎猜，不会跳过检查，也不会把报错降级成警告继续跑。
2. **安全不靠 Agent 自觉。** 受保护路径、冻结契约、危险的 shell 命令，是 `PreToolUse` 钩子和 CLI 强制的，不是靠提示词求 Agent「小心点」。同样的审计和验证规则也对着可信基线（base ref）生效。
3. **别的模型只读验证。** 验证者在全新上下文里、用和实现者不同的模型、拿着只读工具来审；它可以把缺证据的 AC 标成 `UNVERIFIED` 并要求修改，实现者则被禁止自己验证。
4. **不需要 MCP server 或 VS Code 扩展。** `init` 生成的都是普通仓库资产：配置、钩子、agent、技能（skill）、spec 模板和验证脚本。VS Code Agent UI 和命令行 Runner 都靠这套东西工作。

## 两种跑法：UI 模式和自动 Runner

| | VS Code Agent UI（`vscode-ui`） | 本地自动 Runner（`vscode-agent` / `copilot-cli`） |
| --- | --- | --- |
| 入口 | 选择 `deliver`，运行 `/deliver <spec>` | `copilot-deliver run <spec-or-issue>` 或 `watch` |
| 工作区 | 当前 checkout 与分支 | `.copilot-deliver/worktrees/` 下的隔离 worktree |
| 模型配置 | 在 UI 选择不同的验证模型 | 配置不同的实现模型和验证模型 |
| 交接 | 人工启动 `/deliver` 并确认验证交接 | `code chat` 调度阶段；验证器使用全新会话 |

简单说：UI 模式是你坐在 VS Code 里点按钮、手动交接验证；Auto-Runner 是命令行自动跑、自动交接，适合挂后台。两种模式流程和门禁一样，只是「谁按按钮」的区别。

## 先给个时间预期

第一次交付通常**以小时计**（这是经验估算，不是硬承诺）：Stage 0 和 Stage 1 一般几分钟，Stage 2 看功能大小，可能几十分钟到几小时，Stage 3 几分钟。UI 模式因为要人工交接验证，会比 Auto-Runner 多出一些等待时间；同一仓库里后续交付通常会快一些。各阶段典型耗时在「快速开始」那章有张表。

## 它不做什么

- 不自动合并，也不直接推 `main`。
- 本地钩子只能拦误操作；真正的生产强制还得靠 GitHub Rulesets、分支保护、`CODEOWNERS` 和 CI 检查。

## 接下来去哪

- 去 [快速开始](/copilot-deliver-guide/zh/02-quickstart/) 把 copilot-deliver 装进你的项目。
- 看 [写一份规格](/copilot-deliver-guide/zh/03-write-a-spec/)，知道好 input 长什么样。
- 选跑法：[VS Code Agent UI](/copilot-deliver-guide/zh/04-run-vscode-agent-ui/) 或 [本地自动 Runner](/copilot-deliver-guide/zh/05-run-local-auto-runner/)。
- 想弄清楚门禁怎么强制执行，看 [信任边界与门禁](/copilot-deliver-guide/zh/07-trust-boundaries-and-gates/)。
