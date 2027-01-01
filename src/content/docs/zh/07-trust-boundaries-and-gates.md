---
title: 信任边界与门禁：它为什么拦你、你怎么配合
description: 用教程视角过一遍六条信任边界（trust boundary）与门禁（gate）设计，完整细节看上游文档。
order: 7
chapter: trust-boundaries
---

# 信任边界与门禁：它为什么拦你、你怎么配合

只有门禁（gate）没法被「说」过去，这条流水线才有意义。这章是信任模型（trust model）的短教程摘要；完整、详尽的设计在上游仓库里：[信任边界：完整设计](https://github.com/Torres7707/copilot-deliver/blob/main/docs/trust-boundaries.md)。需要查精确规则或排边界情况时再去翻它，平时看到这一层就够。

## 1. Fail-closed 门禁

操作不确定、格式不对，或者不在白名单里，门禁就拒绝，并告诉你接下来怎么做。系统不会把含糊的请求当成许可，也不会把报错降级成警告让流水线接着跑。

**对你意味着什么：** 被拒绝或者阶段停了，消息就是在告诉你哪个输入或步骤需要改。门禁关上（closed）是预期行为，不是 bug。

## 2. 基于基线的治理（Base-ref governance）

受保护路径、配置和豁免（waivers）都按可信交付基线（`origin/main` 或 merge-base）判断，而不是只看你当前工作区。一个分支不能自己给自己发豁免，或者把 `mode` 改成 `observe` 还指望本地认账。

**对你意味着什么：** 治理文件和受保护文件的调整，走正常的人工评审流程，不要从正在交付的功能分支里改。

## 3. 不同模型、只读的验证者

Stage 3 在全新上下文里跑，只有只读工具，模型也和实现者不是一个。验证者没有写入、编辑或 shell 权限，实现者也不能自验或把验证交给会继承自己模型的子 agent。

**对你意味着什么：** UI 模式交接时必须选一个不同的模型；无头模式里 `runner.verifierModel` 必须和 `runner.implementerModel` 不同。

## 4. 不内置模型 ID

copilot-deliver 不写死模型名。可用模型因用户、提供商、订阅而异，而且一个下线的模型 ID 会让 agent 直接选不了。两个模型字段初始都是空的，无头运行前必须显式配上。

**对你意味着什么：** 从你自己可用的模型目录里选。两个选择缺了或者配成一样，无头运行会很快失败，而不是默默退回同一个模型。

## 5. PreToolUse 强制执行是确定的

`PreToolUse` 钩子用引号感知的 shell 解析器（quote-aware shell parser）和审计过的白名单（allow-list）来执行受保护路径、密钥文件读取和危险命令策略，**不是**让 LLM 去判断命令看起来安不安全。拒绝发生在工具执行之前，钩子输入格式不对也会 fail-closed。

**对你意味着什么：** 策略不靠 Agent 的善意，也不靠解析自然语言。安全的只读命令按已知模式放行；对受保护路径的修改和危险 git 操作会被拒绝。

## 6. 脱敏审计日志

本地诊断和钩子拦截记录以脱敏（redacted）JSONL 形式写盘。密钥、`.env*` 路径、bearer token 之类的敏感值在写日志前就剥掉了。可选的拒绝（deny）webhook 默认关闭。

**对你意味着什么：** 你可以查看或导出诊断报告来查拒绝，而不用把密钥贴进 Issue。具体命令看 [排查清单](/copilot-deliver-guide/zh/08-troubleshooting/)。

## 本地钩子 vs 仓库级强制

本地钩子和 CLI 能拦住交付中的意外修改。生产环境的强制还得配上 GitHub 分支保护 / Rulesets（盖在 `main` 上）、治理路径的 `CODEOWNERS` 审查，以及固定在 workflow 里的 CI 检查。`init` 生成的 CI workflow 会在 PR 上跑审计和验证门禁。

另外，仓库第一次交付 PR、基线里还没有 `.copilot-deliver.json` 时，可以用 `copilot-deliver audit --bootstrap`（别名 `--allow-missing-base-config`）把缺失基线配置降成警告，反作弊规则依然是致命的；等基线里有了它，`--bootstrap` 就自动失效。

## 一张表过一遍

| 门禁 | 靠谁执行 | 失败时怎么样 |
| --- | --- | --- |
| Fail-closed 门禁 | CLI、钩子、`checkpoint` | 带指引拒绝；停下运行 |
| 基线治理 | `audit`、`verify`、钩子 | 拒绝分支本地的覆盖 |
| 跨模型验证者 | Runner 预检、UI 交接、agent 配置 | 拒绝启动或拒绝批准 |
| 不内置模型 ID | 配置 schema 和预检 | 没配好前拒绝无头运行 |
| PreToolUse 执行 | `.github/hooks/hooks.json` + 引号感知解析器 | 执行前拒绝 |
| 脱敏审计日志 | 诊断与钩子日志器 | 写入前脱敏 |

## 想看完整细节

实现细节、边界情况和完整规则集都在上游文档里：[docs/trust-boundaries.md](https://github.com/Torres7707/copilot-deliver/blob/main/docs/trust-boundaries.md)。本页只做教程化摘要，没有搬全文。碰到拒绝也不要去改钩子或加豁免，直接看最后一章排查清单。
