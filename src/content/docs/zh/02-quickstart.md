---
title: 快速开始：把 copilot-deliver 装进你的项目
description: 前置条件、三档安装方式、init 和 doctor 怎么跑、init 生成了什么，以及一次交付大概要多久。
order: 2
chapter: quickstart
---

# 快速开始：把 copilot-deliver 装进你的项目

这章我们一步步来：先确认环境，再选一种安装方式，然后在项目目录里跑 `init`，最后用 `doctor` 看看各模式就绪没有。

## 先准备两样东西

你需要 Node.js `>= 22` 和 Git。先开个终端确认一下：

```sh
node -v      # 应显示 v22 或更高
git --version
```

版本不够的话，先升级 Node 再来。

## 选一种安装方式

三档任选其一，行为是一样的。

### 方式一：npx，零安装（推荐）

不用先装到全局或者项目里，直接进你的项目目录跑：

```sh
cd /path/to/your-app
npx copilot-deliver init
```

### 方式二：全局安装

```sh
npm install -g copilot-deliver
cd /path/to/your-app
copilot-deliver init --yes
```

### 方式三：装成项目的 devDependency

想让团队共用同一个版本，就装成项目依赖：

```sh
npm install -D copilot-deliver
npx copilot-deliver init
```

如果你想用还没发布的最新 `main`：

```sh
pnpm add -D github:Torres7707/copilot-deliver
```

## 跑 init：就在项目目录里直接来

`--cwd` 默认就是当前目录，所以你在项目根目录里直接 `npx copilot-deliver init` 就行。只有从别的地方运行才需要显式传，比如：

```sh
npx copilot-deliver init --cwd /path/to/your-app
```

几个常用选项：

- `--dry-run`：只预览计划生成哪些文件，先不写盘。
- `--yes`：跳过交互确认，直接应用。
- `--force`：覆盖已有的托管文件。
- `--json`：输出 JSON 报告，方便脚本处理。

放心，`init` 不会帮你装项目依赖，也不会覆盖你自己定制过的 `.vscode/settings.json`。

## 用 doctor 确认就绪

接着跑一下：

```sh
copilot-deliver doctor
```

它会按模式报告就绪情况。注意：**缺了可选 CLI 不会阻塞 UI 模式**，所以看到某项 `NOT READY` 先别慌，看清楚是哪个模式、哪个依赖。要机读结果就加 `--json`：

```sh
copilot-deliver doctor --json
```

## init 都生成了什么

跑完你会看到这些：

| 生成物 | 作用 |
| --- | --- |
| `.copilot-deliver.json` | 项目配置，运行器、证据、模型都从这里读 |
| `.github/hooks/hooks.json` | 治理钩子（hook），拦截危险操作 |
| `.github/agents/`、`.github/skills/`、`.github/prompts/` | `deliver` 和 `deliver-verifier` agent、技能、`/deliver` 提示词与指令文件 |
| `docs/specs/_template.md` | 规格（spec）模板 |
| `docs/feature-map.md` | 功能地图 |
| `scripts/verify.sh` | 可执行的完整验证门禁 |
| `.github/workflows/copilot-deliver-ci.yml` | 在 PR 上跑审计和验证门禁的 CI workflow |
| `.github/CODEOWNERS` | 受保护路径的归属占位 |
| `.gitignore` | 把 `.copilot-deliver/` 运行目录加进去 |
| 推荐 VS Code 设置 | 已有自定义 `.vscode/settings.json` 会保留，推荐配置另存一份 |

大部分文件是 copilot-deliver 托管的。交付过程中，把 `.github/hooks/`、`.github/workflows/`、`scripts/verify.sh`、`.copilot-deliver.json` 和 `docs/specs/` 当受保护内容看待。

## 一次交付大概要多久

动手前先有个心理预期。下面的表是**经验估算**，不是保证；实际时间跟功能大小、仓库复杂度、选的模型、要澄清的歧义数量关系很大：

| 阶段 | 典型耗时（经验估算） | 说明 |
| --- | --- | --- |
| Stage 0：澄清歧义 | 几分钟 | 要等人回答阻塞问题时会更久 |
| Stage 1：契约 + 失败测试 | 几分钟 | AC 和 UI 状态越多，花得越久 |
| Stage 2：受控实现 | 几十分钟到几小时 | 大致跟功能规模和修复轮数成正比 |
| Stage 3：证据 + 验证 | 几分钟 | 验证是只读的，验证者审 diff 和证据 |
| 一次完整交付 | 首次常以小时计 | 同一仓库里后续交付通常会快一些 |

两种跑法主要差在交接时间（同样是经验估算）：

- **VS Code Agent UI**：会在 Stage 0 提问、熔断、`Pending read-only verifier` 三处暂停，所以要加上你回问题、确认交接、选另一个验证模型的时间。
- **本地自动 Runner**：Stage 0 到 Stage 3 自动衔接，验证会话也自己起；人主要只管看最终 PR，或者处理被阻塞的运行。

## 接下来怎么跑

- [VS Code Agent UI](/copilot-deliver-guide/zh/04-run-vscode-agent-ui/)：用自定义 agent 交互跑，手动交接验证。
- [本地自动 Runner](/copilot-deliver-guide/zh/05-run-local-auto-runner/)：在隔离 worktree 里用 `run` / `watch` 无头跑。

跑之前先按 [写一份规格](/copilot-deliver-guide/zh/03-write-a-spec/) 写或改一份 spec。
