---
title: 交接给只读验证者（Verifier Handoff）
description: 为什么停在 Pending read-only verifier、UI 和 Auto-Runner 分别怎么交接、验证不通过怎么退回。
order: 6
chapter: verifier-handoff
---

# 交接给只读验证者（Verifier Handoff）

每次交付到 Stage 3 都会守同一条安全底线：实现由一个**全新、只读、跑在不同模型上的验证者（verifier）**来审。交接这一步做对了，这条底线就在；做错了，它就被悄悄拆掉了。

## 为什么要停在 `Pending read-only verifier`

实现者对自己写了什么、为什么这么写一清二楚。让它用同一个模型自审，那是自评，不是独立证据。停在 `Pending read-only verifier` 就是为了保住三件事：

1. **全新上下文**：验证者开新会话，不继承实现者的对话。
2. **不同模型**：由另一个模型选择来审 diff 和证据。
3. **只读工具**：`deliver-verifier` 只有读取和搜索权限，不能改文件、跑 shell 命令或写提交。

所以实现者绝对不能自己报 `Verdict: APPROVE`，不能用 `runSubagent` 或后台子 agent 调 `deliver-verifier`，也不能在自己的会话或 Autopilot 里内联验证——子 agent 会继承实现者的模型，神不知鬼不觉就把跨模型保证破坏了。

## UI 模式：你亲手交接

`deliver` agent 跑到 Stage 3 末尾会报告 `Pending read-only verifier` 并停下。接下来在界面里完成交接：

1. 点聊天里的交接按钮（**Hand off to read-only deliver-verifier**），或者如果 VS Code agent 运行时弹出了 `request_agent_handoff`，确认它。
2. 确认切到 `deliver-verifier` agent。
3. 在 agent/模型选择器里选一个**和实现者不同的模型**。验证者 agent 故意不写死模型 ID，这一下就是你来选。
4. 发出验证请求。验证者会读 diff、spec 和证据清单，然后给出结构化结论。

如果没出现交接按钮，先检查是不是在普通交互模式下用的 `deliver` 自定义 agent（不是 Autopilot），以及 `chat.agentHost.handoffs.enabled` 有没开启；改完设置要新开一个聊天。实在不行就手开一个新聊天，选 `deliver-verifier`、选不同模型，让它审 diff 和证据。

## Auto-Runner：自动起新验证会话

无头模式下，Runner 自己把交接做完：

- Stage 3 开一个**全新会话**（绝不接着实现者会话继续）。
- 用 `runner.verifierModel` 调验证者，它必须和 `runner.implementerModel` 不同。
- Stage 0 之前先校验证者配置（profile），并在本次验证调用里禁掉可写工具。
- 验证前后给 worktree 做快照。如果验证者改了任何文件，Runner 会抛信任边界错误，而不是接受结果。

你这边没什么可点的：交接自动完成，结果会出现在运行结果、日志和 PR 里。

## 验证者会报告什么

验证者会输出：

- `Verdict: APPROVE` 或 `Verdict: CHANGES_REQUESTED`。
- 一张逐条对 AC 的证据表：`| AC | Test | Screenshot | Status | Notes |`。
- 按严重程度排序的发现（`blocker`、`major`、`minor`），带文件路径和行号。
- 合并风险评级和回滚建议。

哪条 AC 没有具体的通过测试或产物证据，就会被标成 `UNVERIFIED`。只要有 AC 是 `UNVERIFIED` 或失败，结论就必须是 `CHANGES_REQUESTED`。

## 验证不通过怎么办：退回实现

### UI 模式

1. **发现失败**：读验证者的结论行和发现项，重点看证据表里的 `UNVERIFIED` AC 和 `blocker` 级发现。
2. **回到实现会话**（同一份 spec 的 `deliver` agent 会话）：逐条处理发现，补测试或修测试、改业务代码、重新生成证据，再跑一遍 `copilot-deliver verify` 和 `copilot-deliver audit`。
3. **再交接给一个全新的验证会话**，还是选不同模型。别在旧的验证聊天里继续，也别让实现者自己批准自己的修改。

### Auto-Runner

- `CHANGES_REQUESTED` 会被当成阻塞处理：Runner 记录阻塞，在交付 worktree 里写 `BLOCKED.md` 并提交到交付分支，然后开一个 `[BLOCKED] ...` Draft PR，说明哪个门禁没过、验证者发现了什么。
- 你是通过 PR 正文和 `BLOCKED.md` 知道哪里没过的；运行结果或生成的日志（`copilot-deliver logs --errors`）也能提供上下文。
- 看完 Draft 分支后修问题（或者需求本身不对就改 spec），再开一次新运行或挽救这个交付分支。修完的交付必须重新经过一轮全新验证会话。

如果 Stage 3 根本没产出机器可读的结论，Auto-Runner 不会把它升级成通过：它会开一个标注 **Awaiting human verifier sign-off** 的 Draft PR，让人亲自看。

## 交接的成本差别

UI 模式的人工交接是有成本的：你得注意到停下来了、确认切换、记得选不同模型、带着足够的上下文去判断验证者的发现。就是几下点击加一小段等待（经验估算，通常几分钟），但很容易忘记换模型——而停在这里的原因就是防这个。

Auto-Runner 里整步都写进脚本了：用 `runner.verifierModel` 起全新验证会话，结论直接决定 PR 怎么开。代价是验证失败时会得到一个阻塞的 Draft PR 和 `BLOCKED.md`，而不是对话式循环，所以下一步还是人来定。

两种模式主要的时间差就在这次交接和 Stage 0 的问答循环；分阶段耗时看 [快速开始](/copilot-deliver-guide/zh/02-quickstart/) 里的经验估算表。
