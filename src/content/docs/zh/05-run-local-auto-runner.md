---
title: 用本地自动 Runner 无人值守跑交付
description: run、watch、隔离 worktree、驱动选择和两个必须不同的模型配置，一步步跑起来。
order: 5
chapter: auto-runner
---

# 用本地自动 Runner 无人值守跑交付

不想一直守在 VS Code 里点按钮？那就用本地自动 Runner。一条命令把四个阶段自动跑完，验证阶段也会自动起新会话交接。这一章带你把它跑起来。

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

- `runner.implementerModel`：负责 Stages 0—2。
- `runner.verifierModel`：负责 Stage 3 那个全新、只读的验证会话。
- 两个都必须非空且互不相同；比较时忽略大小写和空白。缺一个或者写成一样，会在 Stage 0 之前直接失败，报信任边界错误（`TrustBoundaryError`）。

copilot-deliver 不内置默认模型 ID，因为每个人、每个提供商、每个订阅能用的模型目录不一样，你得从自己可用的模型里选两个。UI 模式完全不需要配这两项。

## 跑一个 spec 或一个 Issue

```sh
# 交付本地 spec 文件
copilot-deliver run docs/specs/my-feature.md

# 用可选的 Copilot CLI 驱动交付 GitHub Issue
copilot-deliver run '#42' --driver copilot-cli

# 轮询带标签的 Issue，跑一轮就退出
copilot-deliver watch --once --label ready-for-ai
```

> **小坑提醒**：在 POSIX shell（bash、zsh 等）里，`#` 开头会被当成注释，直接写 `copilot-deliver run #42` 的话 `#42` 会被 shell 吃掉，CLI 根本收不到 issue 编号；所以要像上面那样加引号写成 `'#42'`。

`run` 可以接 spec 路径或 Issue 编号；`watch` 轮询带指定标签（默认 `ready-for-ai`）的 GitHub Issue，或者本地 specs 目录（默认 `docs/specs`，可用 `--specs-dir` 改）。已经成功、已阻塞、正在跑、在等澄清的 spec 会被跳过。

常用选项：

| 命令 | 选项 |
| --- | --- |
| `copilot-deliver run <spec-or-issue>` | `--driver <name>`、`--resume <runId>`、`--answer <text>`、`--dry-run`、`--cwd <dir>`、`--config <path>`、`--json` |
| `copilot-deliver watch` | `--once`、`--interval <seconds>`、`--label <name>`、`--specs-dir <dir>`、`--driver <name>`、`--cwd <dir>`、`--config <path>`、`--json` |

如果 Stage 0 问了澄清问题，运行会暂停在等澄清的状态。接着跑的时候这样写：

```sh
copilot-deliver run docs/specs/my-feature.md --resume <runId> --answer "Your answer"
```

对于 Issue 触发的运行，`watch` 只会自动接 Issue 作者（或配置了 `runner.allowedAnswerAuthors` 时，接名单里的作者）的澄清回复，其他人的评论会忽略。`--dry-run` 可以预览流水线而不执行会改动东西的动作。

## 隔离 worktree：不弄脏你的工作区

自动 Runner 不在你当前 checkout 上实现。它会在 `.copilot-deliver/worktrees/` 下建一个隔离 worktree（worktree），在 `deliver/` 前缀的分支上干活，运行状态放在 `.copilot-deliver/state/` 里。

`init` 已经把 `.copilot-deliver/` 加进 `.gitignore`，所以 worktree、状态、证据输出和日志都不会进仓库历史。大致布局长这样：

```text
.copilot-deliver/
  worktrees/   isolated worktree per delivery
  state/       run state used by --resume and watch
  logs/        redacted CLI and error diagnostics
  hooks/       sanitized preToolUse audit log
  evidence/    default evidence output directory
```

## 驱动（driver）怎么选

驱动控制阶段提示词怎么发给 Agent：

| 驱动 | 怎么跑 | 要求 |
| --- | --- | --- |
| `vscode-agent`（默认） | 通过 VS Code 的 `code chat` 派发各阶段 | `PATH` 上有 VS Code CLI（`code`）以及 `init` 生成的 `.github/hooks/hooks.json` |
| `copilot-cli` | 通过 Copilot CLI 跑各阶段 | 装了 `copilot` CLI |
| `mock` | 离线模拟交付，用于测试 | 无 |

`cli` 是 `copilot-cli` 的别名。默认用 `vscode-agent`，它靠的是 `code chat`。想跑 `copilot-deliver doctor` 可以看本机哪个驱动就绪；缺可选 CLI 不会阻塞 UI 模式。

## 跑完会发生什么

- **验证者给 `Verdict: APPROVE`**：Runner 推交付分支开 PR，PR 正文包含 AC 追溯表、模型名和门禁结果。
- **验证者给 `Verdict: CHANGES_REQUESTED`**：这次运行记为阻塞，在 worktree 里写出并提交 `BLOCKED.md`，开一个 Draft PR 等人审。它不会静默合并任何东西。
- **触发熔断**：和其他阻塞一样的流程——`BLOCKED.md` 提交到交付分支，开一个 `[BLOCKED]` Draft PR。
- **没有明确的机器可读结论**：Runner 不会把它当通过，而是开一个标注「Awaiting human verifier sign-off」的 Draft PR，等人签字。

PR 永远不自动合并，合并这一步始终由人来把关。

## 自动跑一圈大概多久

Auto-Runner 自动衔接四个阶段，验证会话也自己起，基本无人值守。整体首次交付仍然**常常以小时计**（经验估算），大头在 Stage 2 的实现：Stage 0、Stage 1 几分钟，Stage 3 几分钟。跟 UI 模式比，省掉的是人工交接和 Stage 0 问答的等待时间，不是实现本身的时间。

跑出拒绝（deny）、熔断或者想查日志，看 [排查清单](/copilot-deliver-guide/zh/08-troubleshooting/)。想看验证会话怎么交接的，看 [交接给只读验证者](/copilot-deliver-guide/zh/06-verifier-handoff/)。
