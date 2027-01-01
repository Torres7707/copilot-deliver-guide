---
title: 出问题了怎么办：deny、熔断和日志排查
description: 被门禁拒绝的处理顺序、三轮熔断写出 BLOCKED.md 后怎么办、日志在哪、怎么导出脱敏报告。
order: 8
chapter: troubleshooting
---

# 出问题了怎么办：deny、熔断和日志排查

copilot-deliver 里大多数「停下来」都是故意的。这章教你读懂这些信号、找到证据，然后判断是该调整自己的做法，还是把误拦（false positive）反馈给上游。

## 工具动作或编辑被拒绝（deny）

被 `PreToolUse` 钩子或门禁拒绝了，按这个顺序处理：

1. **认真读拒绝消息。** 它会写清工具、路径或命令、原因，通常还有下一步怎么做。常见原因是改了受保护路径（`docs/specs/`、`schemas/`、`.github/`、`scripts/verify.sh`、`.copilot-deliver.json`）、读 `.env*`、或者跑了危险的 git 命令。
2. **用 CLI 查错误日志。**

   ```sh
   copilot-deliver logs --errors
   ```

   想看最近的 `preToolUse` 拦截记录，加 `--hooks`；想调显示条数用 `--limit <n>`（默认 30）。
3. **导出脱敏报告做深入排查。**

   ```sh
   copilot-deliver logs --export
   ```

   报告已经脱敏，能直接贴 Issue。要存成文件：

   ```sh
   copilot-deliver logs --export -o copilot-deliver-report.md
   ```

4. **确实是误拦，就去上游修规则。** 不要削弱本地门禁、不要改 `.github/hooks/hooks.json`、也不要在正在交付的分支上加豁免。带上脱敏报告去上游 copilot-deliver 项目提 Issue 或修规则，让所有人都受益。

按规则拒绝不是要你绕过的错误，而是提醒你换个做法（比如 spec 走人工评审路径改，而不是从实现者会话里改）。

## 退出码 3，写出了 BLOCKED.md

这就是熔断（circuit breaker）。同一个归一化错误指纹（normalized error fingerprint）重复 `runner.maxRepairRounds` 次（默认 **3**），或者记录了冻结契约冲突，它就会触发。`BLOCKED.md` 写在仓库根目录（自动 Runner 跑时在交付 worktree 里），适用时会提交到交付分支，命令以退出码 `3` 结束。

怎么办：

1. **先停下自动循环。** 别用同一个提示词一直重试，同样指纹会再跳一次。
2. **读 `BLOCKED.md`。** 里面记了阶段、问题类型、错误输出、尝试了几轮修复、影响了哪些 AC，以及给人工的两个决策选项。
3. **交给人类拍板。** 从选项里选个方向，或者确认需求/spec 要慎重修改；改冻结契约需要人工批准（human approval）。
4. **换个思路。** 看错误到底是缺需求、spec 和契约对不上，还是环境问题。修根因，别把同样的话再叮嘱一遍。
5. **必要时把任务拆小。** 把 spec 拆成更小的 AC 或更小的功能，分几次交付。小的、可验证的增量很难跑到熔断。

把 `runner.maxRepairRounds` 调大（允许范围 1—10）不能代替弄明白错误，只会把同样的停往后拖。

在自动 Runner 里，阻塞还会表现为一个 Draft 的 `[BLOCKED]` PR：看那个分支和 `BLOCKED.md`，然后仔细决定怎么继续。在 VS Code Agent UI 里，agent 会停下来问你下一步。

## 日志在哪、怎么控制

- `.copilot-deliver/logs/cli.jsonl`：CLI 时间线（启动、结束、错误、耗时）。
- `.copilot-deliver/logs/errors.jsonl`：错误条目，包括 CLI 记录的失败。
- `.copilot-deliver/hooks/pre-tool.jsonl`：脱敏后的 `preToolUse` 钩子决策。

只要存在 `.copilot-deliver.json` 或 `.copilot-deliver/` 目录，日志就自动开启。

| 环境变量 | 效果 |
| --- | --- |
| `COPILOT_DELIVER_LOG=0` | 强制关闭诊断日志 |
| `COPILOT_DELIVER_LOG=1` | 强制开启诊断日志 |
| `COPILOT_DELIVER_HOOK_LOG=0` | 关闭 `preToolUse` 审计日志 |
| `COPILOT_DELIVER_HOOK_LOG=1` | 强制开启 `preToolUse` 审计日志 |

日志在写入前就脱敏了。用 `copilot-deliver logs`、`copilot-deliver logs --errors`、`copilot-deliver logs --hooks` 查看，或用 `copilot-deliver logs --export` 导出完整报告；加 `--json` 拿机读输出。

## 常见设置问题速查

| 现象 | 先查什么 |
| --- | --- |
| `doctor` 报缺 VS Code agent 资产 | 在项目里跑 `npx copilot-deliver init`，或用 `--force` 刷新托管文件 |
| `doctor` 说 VS Code CLI 或 `code chat --mode` 不可用 | 装 `code` 命令或升级 VS Code；就算没有，UI 模式也能用 |
| 从图形启动器打开 VS Code 时钩子报 `node: not found` | 从终端启动（`code .`），或让图形环境能看到 `node` 的 `PATH`；`doctor` 会提醒 |
| VS Code 里没出现交接按钮 | 用普通交互模式下的 `deliver` 自定义 agent（不是 Autopilot）；开 `chat.agentHost.handoffs.enabled`，改完开新聊天 |
| 无头 `run` 拒绝启动 | 把 `.copilot-deliver.json` 里的 `runner.implementerModel` 和 `runner.verifierModel` 配成两个不同的模型 |
| 没信任的文件夹里钩子或 CLI 行为异常 | 在 VS Code 里授予 Workspace Trust，再跑 `copilot-deliver doctor` |

## 小结

其他情况先跑 `copilot-deliver doctor --json` 和 `copilot-deliver logs --export`，这两份输出通常已经包含定位问题需要的事实；要反馈的话，也可以带着脱敏报告去上游 [copilot-deliver 仓库](https://github.com/Torres7707/copilot-deliver) 提 Issue。
