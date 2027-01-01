---
title: 在 VS Code Agent UI 里跑一遍交付
description: 从 Workspace Trust、选 deliver agent、发 /deliver 命令到各阶段止步点，手把手走 UI 模式。
order: 4
chapter: vscode-agent-ui
---

# 在 VS Code Agent UI 里跑一遍交付

UI 模式就是在 VS Code Chat 里用 `deliver` 自定义 agent 把整条流水线跑完。它**不需要**在 `.copilot-deliver.json` 里配模型：模型你在 VS Code 界面里选。代价是澄清问题和最后的验证交接都得你人在场。

## 开始之前

- 项目里已经跑过 `copilot-deliver init`（看 [快速开始](/copilot-deliver-guide/zh/02-quickstart/)）。
- `docs/specs/` 里已经有一份 spec（看 [写一份规格](/copilot-deliver-guide/zh/03-write-a-spec/)）。
- 你的 VS Code 开了 GitHub Copilot Chat，并支持自定义 agent。

## 第一步：打开项目并给信任

用 VS Code 打开项目文件夹。如果 VS Code 问你信不信这个文件夹的作者，点授予**工作区信任（Workspace Trust）**。交付钩子要跑仓库里的本地脚本，没信任的话它们没法正常工作。

如果钩子报找不到 `node`，试着从终端启动 VS Code（`code .`）；图形启动器有时候拿不到你 shell 里的 `PATH`。`copilot-deliver doctor` 会提醒你这个环境问题。

## 第二步：选对 agent 和模式

打开 Chat，切到 **`deliver` 自定义 Agent**，用普通交互式聊天模式。

> **不要用 Autopilot。** Autopilot 会把交互式交接按钮和 `request_agent_handoff` 压掉，而且在普通 Autopilot 里敲 `/deliver` 也不会切到 `deliver` agent。

## 第三步：开交接按钮，改完开新聊天

想要原生交接按钮，需要这个 VS Code 设置：

```json
"chat.agentHost.handoffs.enabled": true
```

改过这个设置后，记得**新开一个聊天（fresh chat）**，让新设置生效。

## 第四步：发出交付指令

选好 `deliver` agent 后，输入：

```text
/deliver docs/specs/my-feature.md
```

参数就是你的 spec 路径。忘了写也没事，agent 会先向你要 spec 路径，然后才会写代码。

## 每个阶段你会看到什么

| 阶段 | Agent 在干什么 | 能看到的输出 | 可能停在哪 |
| --- | --- | --- | --- |
| Stage 0：澄清 | 梳理 AC、UI 状态、视口、契约，检查盲点 | 结构化的 Stage 0 结论（`status` 为 `clear`、`needs_clarification` 或 `contract_conflict`）和 `checkpoint` 凭据 | 有阻塞歧义时问你一个聚焦的问题 |
| Stage 1：失败测试 | 为每条 `AC-n` 写失败的验收测试（`ui` 用 Playwright，`logic` 用单测） | 测试文件和 Stage 1 的 `checkpoint` 凭据 | 冻结契约和 spec 冲突时停下 |
| Stage 2：受控实现 | 写最小实现，然后跑 `copilot-deliver verify` 和 `copilot-deliver audit` | 门禁结果和 Stage 2 `checkpoint` 凭据；熔断时写出 `BLOCKED.md` 并退码 `3` | 退码 `3` + `BLOCKED.md` 时停 |
| Stage 3：证据 + 交接 | 生成证据清单，报告交接状态 | 证据追溯表和状态 `Pending read-only verifier` | 停下来等独立验证者 |

## 止步点出现了怎么办

- **Stage 0 澄清问题**：直接在聊天里回答。歧义或契约冲突没解决前，agent 不会写代码。
- **Stage 2 熔断（`BLOCKED.md`）**：同一个归一化错误出现三次，或者发现契约冲突，运行会立刻停住。读 `BLOCKED.md`，由人拍个方向，然后重新开始或者把 spec 拆小。细节看 [排查清单](/copilot-deliver-guide/zh/08-troubleshooting/)。
- **Stage 3 `Pending read-only verifier`**：这是实现会话的正常终点。去一个全新会话里用不同模型交接给只读验证者；agent 绝对不能自验，也不能把验证者当子 agent 调。下一步看 [交接给只读验证者](/copilot-deliver-guide/zh/06-verifier-handoff/)。

## 跑的过程中可以自查

Agent 会在集成终端里跑 CLI。你也可以自己输这些命令看状态：

```sh
copilot-deliver verify
copilot-deliver audit
copilot-deliver doctor
```

Agent 是用 `copilot-deliver checkpoint` 记阶段进展的。如果 `checkpoint` 返回退出码 `3`，意思就是 `BLOCKED.md` 已经写好了，运行不该再自动继续。

UI 模式不用在配置里写模型，模型直接在界面选；代价是人工交接会多一些等待时间（经验估算，一般几分钟，详见快速开始里的耗时表）。

## 接下来

去 [交接给只读验证者](/copilot-deliver-guide/zh/06-verifier-handoff/) 把 Stage 3 收尾，或者对比一下 [本地自动 Runner](/copilot-deliver-guide/zh/05-run-local-auto-runner/)。
