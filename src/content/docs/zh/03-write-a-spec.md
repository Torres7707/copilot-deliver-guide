---
title: 写一份能交付的规格（spec）
description: 照着 docs/specs/_template.md 逐段写：验收标准、证据模式、UI 状态、视口、冻结契约和范围外事项。
order: 3
chapter: write-a-spec
---

# 写一份能交付的规格（spec）

copilot-deliver 干活前先看你的规格（spec）。spec 写得清楚，后面少绕很多弯路。这一章我们照着 `init` 生成的模板，一段一段过。

## 模板在哪

spec 放在 `docs/specs/` 下。`copilot-deliver init` 会把起手模板写到你的项目里的 `docs/specs/_template.md`。这个文件是**生成**出来的，源头是上游仓库里的托管模板源码；上游仓库本身并没有一个静态的 `docs/specs/_template.md` 文件。想看或比对模板本体，看上游的 [src/init/templates.ts](https://github.com/Torres7707/copilot-deliver/blob/main/src/init/templates.ts)。

要写新功能，就把模板复制一份改个名，放到 `docs/specs/<feature>.md`，比如 `docs/specs/my-feature.md`。

## Summary

用 2—3 句说清用户遇到什么问题、做完以后是什么结果。别写实现细节，写「用户能看到什么」。

## Acceptance Criteria

这是整份 spec 的核心。每条验收标准（Acceptance Criteria，简称 AC）都要能被观察、能被测试，用编号列出来：

```markdown
- **AC-1**: The dashboard renders the summary table.
- **AC-2** [logic] [sources: src/money.ts]: Currency amounts are rounded half-up.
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

交付一旦开始，契约和 spec 文件就是受保护的。如果实现中发现契约必须改，运行会以契约冲突停住并写出 `BLOCKED.md`，而不是去改冻结文件。真要改，得走人工批准（human approval）。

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

接下来就把它跑起来：[VS Code Agent UI](/copilot-deliver-guide/zh/04-run-vscode-agent-ui/) 或 [本地自动 Runner](/copilot-deliver-guide/zh/05-run-local-auto-runner/)。
