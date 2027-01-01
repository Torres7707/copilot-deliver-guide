---
title: 快速开始：把 copilot-deliver 装进你的项目
description: 前置条件、安装方式、init 和 doctor 怎么跑、init 生成了哪些技能和 agent，以及一次交付大概要多久。
order: 2
chapter: quickstart
---

# 快速开始：把 copilot-deliver 装进你的项目

这章我们一步步来：先确认环境，再选一种安装方式，然后在项目目录里跑 `init`，接着用 `doctor` 看看各模式就绪没有，最后说清生成的五个技能和两个 agent 各自什么时候用。

## 先准备三样东西

- **Node.js `>= 22`**：先确认 `node -v` 显示 v22 或更高。
- **Git**：用 `git --version` 确认。
- **项目根目录已有 `package.json`**：`init` 发现没有 `package.json` 会拒绝初始化，也不会帮你创建或安装项目依赖。

本章以及后面章节的命令约定：**裸写 `copilot-deliver ...` 表示「你的安装方式下能用的 CLI」**。如果你没有全局安装，就按下面换成 `npx copilot-deliver ...`、`./node_modules/.bin/copilot-deliver ...` 或 `pnpm exec copilot-deliver ...`；安装方式和对应写法见本节表格。

## 选一种安装方式

`copilot-deliver` v0.1.2 已经发布到 npm，下面表格里的 npx、全局安装和项目 devDependency 三种方式都能照写。它们跑的是同一个 CLI，但 `doctor`、后文命令的写法和 hooks 能不能找到 CLI 不一样：

| 方式 | 安装 / 初始化 | 之后怎么跑 `doctor` 和后文命令 | hooks 可用性 |
| --- | --- | --- | --- |
| npx 临时运行（不长期安装） | `cd /path/to/your-app` 后跑 `npx copilot-deliver init` | `npx copilot-deliver doctor`；后文 CLI 命令前加 `npx` | 临时 npx 没有把 CLI 装进项目或全局 PATH；生成的 hooks 找不到本地二进制时可能无法调用 |
| 全局安装 | `npm install -g copilot-deliver`，再 `cd /path/to/your-app` 后跑 `copilot-deliver init --yes` | 直接 `copilot-deliver doctor`；后文裸命令直接可用 | hooks 最后会回退到全局 `copilot-deliver`，需确认 VS Code 进程的 PATH 能找到它 |
| 项目 devDependency | `npm install -D copilot-deliver`，再跑 `npx copilot-deliver init` | `npx copilot-deliver doctor`，或 `./node_modules/.bin/copilot-deliver doctor` / 包管理器 `exec`；后文用同样前缀 | hooks 优先用 `./node_modules/.bin/copilot-deliver`，适合团队固定版本 |

### 关于版本：npm v0.1.2 与 demo 的固定 git 依赖

要已发布的版本，就从 npm 安装：按上表用 `npx`、全局安装或项目 devDependency。

demo 仓库则从 git 安装，固定到提交 `59f3d9a`：

```sh
pnpm add -D github:Torres7707/copilot-deliver#59f3d9a0d7cb782a819f0fdbe51e3505c329c862
```

从 git 装完后，二进制在 `node_modules/.bin/copilot-deliver`，所以 demo 里的命令写 `./node_modules/.bin/copilot-deliver init`、`./node_modules/.bin/copilot-deliver doctor`，后文也用这个路径或 `pnpm exec copilot-deliver`。v0.1.1+ 自带 `prepare`，安装时会把 CLI 构建出来；demo 在 `pnpm-workspace.yaml` 里允许它构建。

如果要紧跟上游 `main` 分支而不是固定提交，装分支头即可：

```sh
pnpm add -D github:Torres7707/copilot-deliver
```

区别在安装和调用方式：demo 消费的是固定 git 依赖，命令一律写 `./node_modules/.bin/copilot-deliver`；上面的方式则从 npm 安装已发布的 CLI。

### 让 hooks 真能用到 CLI

生成的 `.github/hooks/hooks.json` 会按这个顺序找 CLI：项目里的 `./node_modules/.bin/copilot-deliver` → `pnpm exec copilot-deliver` → `npx --no-install copilot-deliver` → 全局 `copilot-deliver`。`--no-install` 不会临时下载，所以只跑过一次 `npx` 不等于长期可用；真要跑交付，优先选全局安装或项目 devDependency（或像 demo 那样固定 git 依赖）。

## 跑 init：就在项目目录里直接来

`--cwd` 默认就是当前目录，所以你在项目根目录里直接跑 `init` 就行，例如 `npx copilot-deliver init`。只有从别的地方运行才需要显式传，比如：

```sh
npx copilot-deliver init --cwd /path/to/your-app
```

几个常用选项：

- `--dry-run`：只预览计划生成或修改哪些文件，不写任何脚手架；但这次调用本身仍会在 `.copilot-deliver/logs/` 下记一条诊断日志。
- `--yes`：跳过交互确认，直接应用（脚本或非交互终端需要它）。
- `--force`：用最新模板**覆盖**已存在的托管文件。
- `--contract generated-from-schema`：选择契约策略（还可选 `type-shared`、`manual` 或 `none`）。
- `--json`：输出 JSON 报告，方便脚本处理。

`init` 不会帮你装项目依赖，也不会覆盖你自己定制过的 `.vscode/settings.json`；已有自定义设置时，推荐的自动批准配置会另存到 `.vscode/settings.copilot-deliver.recommended.json`，由你手动合并。

**第一次 `init`：先把脚手架纳入可信基线。** 脚手架属于受保护内容：`.copilot-deliver.json`、生成的 `.github/` 文件和 `scripts/verify.sh` 在 `audit` 默认的 `protectedPaths` 里；`docs/specs/`（包括 spec 模板）则是由 `PreToolUse` 钩子的内置受保护路径兜底，不在 `audit` 默认的 `protectedPaths` 里。仓库第一次交付时，受审计保护的这些脚手架文件在基线上还不存在，所以普通的 `copilot-deliver audit` 会报 `config-not-at-base-ref`，并给每个新增的治理文件一条受保护路径发现——而生成的 CI workflow、生成的脚本和自动 Runner 都不会替你把这个开关打开：它们跑审计时都不带 `--bootstrap`。所以正确顺序是：人工评审这些生成的文件，提交到基线分支，再开始交付。基线规则和 `--bootstrap` 什么时候该用，见[信任边界与门禁](/copilot-deliver-guide/zh/07-trust-boundaries-and-gates/)。

**`--force` 的覆盖风险**：它会把 `.copilot-deliver.json`、`.github/` 下生成物（agents、skills、prompts、hooks、workflows、CODEOWNERS 等）、`scripts/verify.sh`、`docs/specs/_template.md` 和 `docs/feature-map.md` 这些托管文件重置成模板内容，你对 hooks、配置或验证脚本做过的修改会丢；自定义 `.vscode/settings.json` 仍保留，但推荐配置副本会被刷新，`.github/copilot-instructions.md` 只刷新受管区块。已有的功能 spec（例如 demo 里的 `docs/specs/order-export.md`）不在托管列表里，不会被 `--force` 覆盖。用前先提交或备份，并用 `copilot-deliver init --force --dry-run --json` 预览覆盖计划；普通 `init` 对已存在的托管文件是跳过，不覆盖。

## 用 doctor 确认就绪

按你的安装方式跑对应命令：

```sh
# 全局安装
copilot-deliver doctor
```

```sh
# npx 或项目 devDependency
npx copilot-deliver doctor
```

```sh
# demo / 固定 git devDependency
./node_modules/.bin/copilot-deliver doctor
```

`doctor` 会逐项打印检查结果，再按模式报告就绪情况：`vscode-ui`、`vscode-agent`、`copilot-cli`。要机读结果就加 `--json`，例如 `npx copilot-deliver doctor --json`（全局安装写成 `copilot-deliver doctor --json`）。

注意：**缺了可选 CLI 不会阻塞 UI 模式**，所以看到某项 `NOT READY` 先别慌，看清楚是哪个模式、哪个依赖。另外，`doctor` 的 hooks 检查只看 `.github/hooks/hooks.json` 的结构和 UI 资产是否存在，不会真的用里面的命令执行一次；如果只用临时 npx，`vscode-ui` 可能看起来就绪，实际 hooks 仍可能找不到 CLI，所以安装方式要保证 CLI 在项目或全局可用。

## init 都生成了什么

跑完你会看到这些：

| 生成物 | 作用 |
| --- | --- |
| `.copilot-deliver.json` | 项目配置：受保护路径、命令、契约模式、运行器、证据和模型配置 |
| `.github/copilot-instructions.md` | 给 Copilot 的仓库护栏和命令摘要 |
| `.github/instructions/deliver-protected.instructions.md` | 受保护路径的指令文件 |
| `.github/agents/deliver.agent.md` | Stage 0–3 编排 agent |
| `.github/agents/deliver-verifier.agent.md` | 只读验证 agent，不写死模型 ID |
| `.github/prompts/deliver.prompt.md` | 旧版 VS Code 的提示词入口 |
| `.github/skills/deliver/SKILL.md` | 新版 VS Code 的 `/deliver` 斜杠命令入口 |
| `.github/skills/deliver-spec-seams/SKILL.md` | Stage 0 澄清与接口/数据/状态转化检查 |
| `.github/skills/deliver-implement-guard/SKILL.md` | Stage 1–2 受控实现与三轮熔断 |
| `.github/skills/deliver-pr-verifier/SKILL.md` | Stage 3 只读 PR 验证清单 |
| `.github/hooks/hooks.json` | `preToolUse` 拦截和静默 `stop` 信号，按本地优先查找 CLI |
| `.vscode/settings.json` | 推荐的终端安全设置（已有自定义文件会保留） |
| `docs/specs/_template.md` | 规格（spec）模板 |
| `docs/feature-map.md` | 功能地图 |
| `scripts/verify.sh` | 可执行的完整验证门禁 |
| `.github/workflows/copilot-deliver-ci.yml` | 在 PR 上跑审计和验证门禁的 CI workflow |
| `.github/CODEOWNERS` | 受保护路径的归属占位 |
| `.gitignore` | 把 `.copilot-deliver/` 运行目录加进去 |

大部分文件是 copilot-deliver 托管的。交付过程中，把 `.github/hooks/`、`.github/workflows/`、`scripts/verify.sh`、`.copilot-deliver.json` 和 `docs/specs/` 当受保护内容看待；`init` 不会生成 `grill-spec`。

### 五个技能：什么时候用哪个

`init` 只生成**四个**交付技能；第五个 `grill-spec` 只在 demo 仓库里额外提供。

| 技能 | 来源 | 阶段 / 什么时候用 | 产出什么 |
| --- | --- | --- | --- |
| `deliver` | `init` 内置（`.github/skills/deliver/SKILL.md`，配合 `deliver` agent 与 prompt） | 在 VS Code Agent UI 里运行 `/deliver docs/specs/order-export.md`，串起 Stage 0–3，停在 `Pending read-only verifier` 并交接 | 阶段 checkpoint、实现、证据和 PR；VS Code 1.151+ 用技能入口，旧版用 `.github/prompts/deliver.prompt.md` |
| `deliver-spec-seams` | `init` 内置 | Stage 0：读**已经写好的** spec，查 AC/UI 状态/视口/冻结契约/范围外是否完整，映射接口、数据和状态转换，跑盲点检查 | `clear`、`needs_clarification`（附结构化问题）或 `contract_conflict`；它不替你在交付前做需求访谈 |
| `deliver-implement-guard` | `init` 内置 | Stage 1–2：逐条 AC 先写失败测试并确认失败原因，再分小步最小实现、跑验证和审计门禁，遇熔断就停 | 失败的验收测试、最小实现、阶段 checkpoint；不改冻结 spec 和已有测试断言 |
| `deliver-pr-verifier` | `init` 内置 | Stage 3：只读验证清单，检查改动范围、工作树、测试断言、逐条 AC 的证据追溯、合并风险和回滚步骤 | 把缺证据的 AC 标成 `UNVERIFIED`，最后给出 `APPROVE` 或 `CHANGES_REQUESTED` |
| `grill-spec` | **仅 demo 额外提供**（`.github/skills/grill-spec/SKILL.md`，`init` 不生成） | 交付前（可选）：把 PM/用户的一句话通过调查仓库事实、分轮推荐问题、两次确认变成已确认的 spec | 完整草稿；需求方明确批准后才写入 `docs/specs/`；不能替代 Stage 0。详见[写一份规格](/copilot-deliver-guide/zh/03-write-a-spec/) |

### 两个 agent 怎么分工

- **`deliver` agent**（`.github/agents/deliver.agent.md`）：Stage 0–3 的编排者，负责拿 spec 跑流程、在 `Pending read-only verifier` 停下并交接。要在 VS Code 里用普通交互模式选它，**不要用 Autopilot**；启用 `chat.agentHost.handoffs.enabled` 后新开一个会话。注意 `deliver` 同名技能是 `/deliver` 斜杠命令入口，`deliver` agent 才带着交接配置，两者不是一回事。
- **`deliver-verifier` agent**（`.github/agents/deliver-verifier.agent.md`）：是 Stage 3 的独立验证者，按 `deliver-pr-verifier` 清单执行，只有 `read`、`search` 只读工具（`strict-tools-list: true`），不写死模型 ID（`model-policy: required`），要求在新会话、用与实现者不同的模型运行，输出 `APPROVE` 或 `CHANGES_REQUESTED`。它通过界面交接、全新验证会话或无头 Runner 的 `runner.verifierModel` 触发，**不要**用子 agent、`Autopilot` 或在实现者会话里内联执行验证。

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

- **VS Code Agent UI**：会在 Stage 0 提问、熔断、`Pending read-only verifier` 三处暂停，所以要加上你回问题、确认交接、核对验证模型与实现者不同的时间。
- **本地自动 Runner**：Stage 0 到 Stage 3 自动衔接，验证会话也自己起；人主要只管看最终 PR，或者处理被阻塞的运行。

## 接下来怎么跑

- [VS Code Agent UI](/copilot-deliver-guide/zh/04-run-vscode-agent-ui/)：用自定义 agent 交互跑，手动交接验证。
- [本地自动 Runner](/copilot-deliver-guide/zh/05-run-local-auto-runner/)：在隔离 worktree 里用 `run` / `watch` 无头跑。

跑之前先按 [写一份规格](/copilot-deliver-guide/zh/03-write-a-spec/) 写或改一份 spec。
