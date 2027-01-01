---
title: 用本地自动 Runner 无人值守跑交付
description: run 与 watch 的用法、两个必须不同的模型、watch 的两种来源、dry-run 的真实副作用、隔离 worktree 与 CLI 恢复示例。
order: 5
chapter: auto-runner
---

# 用本地自动 Runner 无人值守跑交付

不想一直守在 VS Code 里点按钮？那就用本地自动 Runner。它从命令行自动跑完 Stage 0–3：建一个隔离 worktree、按配置的 driver 跑流水线、到 Stage 3 再起一个全新的只读验证会话，验证通过后开 PR。

下面的例子都假定 `copilot-deliver` 已经在你的 `PATH` 上。如果你是零安装用 `npx` 跑，前缀写法看 [快速开始](/copilot-deliver-guide/zh/02-quickstart/)。本章按 copilot-deliver v0.1.2 的行为核对（这次核对的上游 main 和 demo 锁定的提交在这些文件上源码一致）。更早的版本可能不一样：比如 mock 离线运行在 v0.1.1 才修到能完整跑完，logic 证据支持及相关配置检查是 v0.1.2 才有的。

贯穿本章的例子是 `docs/specs/order-export.md`。在 demo 仓库里这个文件已经存在，**不要覆盖它**；它现有的 AC-1 到 AC-4 都是靠 Playwright 和 axe 证明的 UI 证据。后面教学里假设出来的 logic 验收条件（比如「403 时不渲染汇总和导出」）都会明确标成假设情境，不属于 demo 现有文件。

## 先把两个不同的模型配好

无头运行（headless）启动前，`.copilot-deliver.json` 里的两个模型字段必须都配好，而且必须不同：

```json
{
  "runner": {
    "implementerModel": "your-implementer-model",
    "verifierModel": "your-verifier-model"
  }
}
```

（上面是节选，实际文件里还有 `init` 生成的其他字段。）

- `runner.implementerModel`：负责 Stage 0–2。
- `runner.verifierModel`：负责 Stage 3 那个全新、只读的验证会话。
- 两个值去掉首尾空白后都必须非空，且忽略大小写和首尾空白后必须不同。缺了或留空会触发 `ConfigError`；忽略大小写后写成一样会触发 `TrustBoundaryError`。两种情况都会在 Stage 0 之前直接停下。

copilot-deliver 不内置默认模型 ID，因为每个人、每个提供商、每个订阅能用的模型目录不一样，你得从自己可用的模型里选两个。UI 模式完全不需要配这两项。mock 驱动虽然离线，但 `run` 和 `watch` 在一开始仍然会检查这两项模型配置。

### 默认驱动不会显式传入模型

默认驱动是 `vscode-agent`。Stage 0–2 调的是 `code chat -m agent`，Stage 3 调的是 `code chat -m deliver-verifier`。这里的 `-m` 选的是**模式或 agent 名**，不是模型；VS Code 驱动也不会把 `runner.implementerModel` 或 `runner.verifierModel` 当成 CLI 参数传过去。所以配置校验通过，不能证明 VS Code 里真的切换了模型。只有 `copilot-cli` 驱动会把配置的模型显式传成 `copilot --model ...`。

如果你用的是默认的 `vscode-agent`，请在 Runner 打开或复用的那个 VS Code 窗口里复核真实模型：打开 Copilot Chat，确认 Stage 3 会话用的是 `deliver-verifier` agent，再看模型选择器里选中的模型确实和实现者不同。PR 正文里写的模型名来自配置，不是对运行会话的观测结果。需要命令行强制带上 `--model` 的话，就改用 `--driver copilot-cli`。

## 跑一个 spec 或一个 Issue

```sh
# 交付本地 spec 文件
copilot-deliver run docs/specs/order-export.md

# 用可选的 Copilot CLI 驱动交付 GitHub Issue（记得给 Issue 编号加引号）
copilot-deliver run '#42' --driver copilot-cli

# 把 watch 的两种来源各轮询一轮就退出
copilot-deliver watch --once --label ready-for-ai
```

`run` 可以接 spec 路径或 Issue 编号。Issue 编号要加引号写成 `'#42'`：在 POSIX shell（`sh`、`zsh`、`bash`）里，不加引号的 `#` 会被当成注释，`copilot-deliver run #42` 会让 CLI 根本收不到 Issue 参数。

常用选项：

| 命令 | 选项 |
| --- | --- |
| `copilot-deliver run <spec-or-issue>` | `--driver <name>`、`--resume <runId>`、`--answer <text>`、`--dry-run`、`--cwd <dir>`、`--config <path>`、`--json` |
| `copilot-deliver watch` | `--once`、`--interval <seconds>`、`--label <name>`、`--specs-dir <dir>`、`--driver <name>`、`--cwd <dir>`、`--config <path>`、`--json` |

`cli` 是 `copilot-cli` 的别名。想看在当前机器上哪个驱动就绪，跑 `copilot-deliver doctor`；缺可选 CLI 不会阻塞 UI 模式。

### watch 到底盯哪两个来源

每一轮 `watch` 都会同时看**两个来源**，加了 `--label` 也不会关掉本地扫描：

- **GitHub Issue**：带配置标签的 open Issue（传了 `--label` 就用它，没传就取 `runner.issueLabel`，默认一般是 `ready-for-ai`）。只有 `gh auth status` 成功时才会轮询这个来源。
- **本地 specs 目录**：`--specs-dir` 指定目录（默认 `docs/specs`）**直接**放在里面的 Markdown 文件，排除 `_template.md`。`.md` 扩展名匹配不区分大小写，不递归扫子目录。

运行状态已经是 `succeeded`、`blocked`、`running` 或 `awaiting_clarification` 的条目会被跳过。加 `--once` 就只跑一轮然后退出；不加则每轮之间按 `runner.pollIntervalSeconds`（默认 60 秒）或 `--interval` 指定的秒数等待。一次 watch 轮询也算无头运行，所以队列为空时同样要求两个显式且不同的模型。只有每一轮处理过的运行都返回 `ok: true`，`watch` 才退出 0；有阻塞的运行会退出 1，而 `awaiting_clarification` 本身是 `ok: true`，仍要读输出或 `--json` 报告里的 status 才分得清。只想盯一个来源的话，把另一个挪开：比如把 `--specs-dir` 指到空目录来排除本地 spec，或者不登录 `gh` 让 Issue 轮询保持空闲。

### 走 GitHub 时要准备什么

真实的 GitHub 运行需要装好并登录 `gh` CLI（`gh auth status` 退出码为 0）。读 Issue、发澄清评论、开 PR 都靠 `gh`；仓库还要有 `origin` 远端和推送权限，因为 Runner 会推送 `deliver/` 分支并通过 `gh` 开 PR。如果 `gh` 没登录，`watch` 会静默跳过 Issue 轮询和 Issue 自动恢复，但本地 spec 扫描照常进行。`mock` 驱动换成了离线的 GitHub 客户端：不会真实推送、评论或开 PR，但模型检查照样执行。

## 澄清、回复与恢复

如果 Stage 0 报 `needs_clarification`，运行会暂停在 `awaiting_clarification`。`run --json` 会打印一份 JSON 报告，里面的 `state.runId` 就是运行编号，`state.questions` 列出问题；本地 spec 的问题还会写到 `.copilot-deliver/state/<runId>-questions.md`。Issue 运行则把问题发成一条 Issue 评论。

回答完本地 spec 的问题后，用 CLI 恢复。下面的运行编号是示意值，实际请从输出或状态文件里复制：

```sh
copilot-deliver run docs/specs/order-export.md --resume order-export-m3x9k2-a1b2c3 --answer "导出全部符合当前筛选条件的订单，最多 5000 行；复用 GET /api/orders 返回的当前可见订单。"
```

恢复会重新打开保存的状态、记下这次回答，然后带着之前的问题重新进入 Stage 0，所以 Stage 0 仍可能继续追问，而不是含糊回答就放行。Issue 运行可以在 Issue 里回复，也可以手动这样恢复：

```sh
copilot-deliver run '#42' --resume issue-42-order-export-m3x9k2-a1b2c3 --answer "最多 5000 行，按当前筛选结果导出。"
```

对于 Issue 触发的运行，`watch` 只有在问题评论之后出现了有权限的人类回复时才会自动恢复。默认只有 Issue 作者有权限；一旦配置了非空的 `runner.allowedAnswerAuthors`，这份名单就会**替代**默认作者，只有名单里的人能回答，Issue 作者除非也在名单里，否则同样不算数。作者匹配会去掉首尾空白并忽略大小写。本地 spec 的等澄清运行会被 `watch` 跳过，不会从评论自动恢复，所以要用上面的 CLI `--resume --answer` 方式回答。

## --dry-run 做什么、不做什么

`copilot-deliver run docs/specs/order-export.md --dry-run` 会跳过创建 worktree、提交、推送、Issue 评论和创建 PR。但它**不是**完全无副作用的预览：它仍会在**当前仓库**（不是隔离 worktree）里用 `runner.implementerModel` 调一次 Stage 0，仍会校验模型配置，输入是 Issue 时也仍会通过 `gh` 解析 Issue。Stage 0 可能在 `.copilot-deliver/logs/` 写诊断日志，可能留下钩子或 checkpoint 回执，也可能触发 driver 或 agent 去调用外部服务。把它用来检查接线和 Stage 0 行为，别当成「仓库肯定没被动过」的保证。

## 隔离 worktree 与本地状态

自动 Runner 不在你当前 checkout 上实现。它会在 `.copilot-deliver/worktrees/` 下建隔离 worktree，在 `deliver/` 前缀的分支上干活，运行状态放在 `.copilot-deliver/state/` 里（`<runId>.json` 以及澄清问题文件）。`init` 已经把 `.copilot-deliver/` 加进 `.gitignore`，所以 worktree、状态、证据输出和日志都不会进仓库历史。

大致布局长这样：

```text
.copilot-deliver/
  worktrees/   isolated worktree per delivery
  state/       run state used by --resume and watch（以及 <runId>-questions.md）
  logs/        redacted CLI and error diagnostics
  hooks/       sanitized preToolUse audit log
  evidence/    default evidence output directory
```

## 驱动（driver）怎么选

驱动控制阶段提示词怎么发给 Agent：

| 驱动 | 怎么跑 | 要求 |
| --- | --- | --- |
| `vscode-agent`（默认） | 通过 VS Code 的 `code chat` 派发各阶段 | `PATH` 上有 VS Code CLI（`code`）以及 `init` 生成的 `.github/hooks/hooks.json` |
| `copilot-cli` | 通过 Copilot CLI 跑各阶段，并显式传 `--model` | 装了 `copilot` CLI |
| `mock` | 离线模拟交付，用于测试；不调真实 agent，不真实推送 | 无 |

默认的 `vscode-agent` 靠 `code chat`，前面说过：模型配置会被校验，但不会作为 CLI 模型参数传下去。是否就绪用 `doctor` 看。mock 驱动仍然要求两个模型字段都配好且不同，也不会真实推送或开 PR。

## 跑完会发生什么

- **验证者给 `Verdict: APPROVE`**：Runner 推交付分支开 PR，PR 正文包含 AC 追溯表、配置里的模型名和门禁结果。
- **验证者给 `Verdict: CHANGES_REQUESTED`**：这次运行记为阻塞，在 worktree 里写出并提交 `BLOCKED.md`，开一个 `[BLOCKED]` Draft PR 等人审。运行结果是 `ok: false`，CLI 退出 1。
- **触发熔断**：和其他阻塞一样的流程——`BLOCKED.md` 提交到交付分支，开一个 `[BLOCKED]` Draft PR。
- **没有明确的机器可读结论**：Runner 不会把它当通过，而是开一个标题为 `[Awaiting Verifier Sign-off] ...` 的 Draft PR，正文带等人签字横幅。但这次运行仍会报告 `status: succeeded`、`ok: true`、退出 0，所以别只看成功状态，要检查 PR 和验证者摘要。

PR 永远不自动合并，合并这一步始终由人来把关。`watch` 会把各次结果汇总起来：只要有一个处理过的运行被阻塞就退出 1；只是等澄清的运行仍退出 0，需要区分时看 `--json` 或打印的 status。

## 自动跑一圈大概多久

Auto-Runner 自动衔接四个阶段，验证会话也自己起，基本无人值守。整体首次交付仍然**常常以小时计**（经验估算，不是保证）：Stage 0、Stage 1 几分钟，Stage 3 几分钟，大头在 Stage 2 的实现。跟 UI 模式比，省掉的是人工交接和 Stage 0 问答的等待时间，不是实现本身的时间。分阶段的经验估算表看 [快速开始](/copilot-deliver-guide/zh/02-quickstart/)。

跑出拒绝（deny）、熔断或者想查日志，看 [排查清单](/copilot-deliver-guide/zh/08-troubleshooting/)。想看验证会话怎么交接、验证不通过是什么样，看 [交接给只读验证者](/copilot-deliver-guide/zh/06-verifier-handoff/)。
