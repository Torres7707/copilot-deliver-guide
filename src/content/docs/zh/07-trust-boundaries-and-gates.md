---
title: 信任边界与门禁：它为什么拦你、你怎么配合
description: 用教程视角过一遍 copilot-deliver 的信任边界与门禁：模型配置和实际切换的区别、verify/audit 检查什么、bootstrap 范围、测试保护和钩子强制执行。
order: 7
chapter: trust-boundaries
---

# 信任边界与门禁：它为什么拦你、你怎么配合

只有门禁（gate）没法被「说」过去，这条流水线才有意义。这章是信任模型（trust model）的短教程摘要，按 copilot-deliver v0.1.2 核对（demo 仓库固定的也是这个版本，本页核对过的上游源码与它一致）。完整、详尽的设计在上游仓库里：[信任边界：完整设计](https://github.com/Torres7707/copilot-deliver/blob/main/docs/trust-boundaries.md)。需要查精确规则或排边界情况时再去翻它，平时看到这一层就够。

## 1. Fail-closed 门禁

操作不确定、格式不对，或者不在白名单里，门禁就拒绝，并告诉你接下来怎么做。系统不会把含糊的请求当成许可，也不会把报错降级成警告让流水线接着跑。

**对你意味着什么：** 被拒绝或者阶段停了，消息就是在告诉你哪个输入或步骤需要改。门禁关上（closed）是预期行为，不是 bug。

## 2. 基于基线的治理（Base-ref governance）与 bootstrap

三个门禁读配置的来源并不一样，所以它们判的规则不一定相同：

- **`audit`** 的权威配置（以及带期限的豁免）来自基线引用的 merge-base。一个分支不能自己给自己发豁免，或者把 `mode` 改成 `observe` 还指望本地认账。
- **`verify`** 依次从 `origin/main`、`main` 读取要执行的检查命令，两处都没有才回退到工作区。
- **`PreToolUse` 钩子**按你当前的检出来判断：它总是保护内置路径，再加上它在仓库根目录或当前目录找到的 `.copilot-deliver.json` 里的 `protectedPaths`；那里找不到配置就回退到默认受保护路径。钩子不读基线。

对 `audit` 来说，如果基线里还没有配置文件，工作区里的豁免和 `mode: observe` 都不作数，默认受保护路径始终生效。

**第一次交付时 `--bootstrap` 管到哪：** 仓库第一次交付 PR 时，基线里可能还没有 `.copilot-deliver.json`。`copilot-deliver audit --bootstrap`（别名 `--allow-missing-base-config`）就是为这个窗口准备的：

- 只在基线缺少配置时生效。一旦基线里已经有 `.copilot-deliver.json`，`--bootstrap` 自动失效（no-op）。
- 它会把两类治理发现降成警告：`config-not-at-base-ref`，以及新添加（状态 `A`）的受保护路径文件，比如 `init` 生成的 `.github/` 资产、`scripts/verify.sh` 和配置本身。
- 它不放松反作弊规则。删改或削弱测试、篡改配置、手改生成物仍然是致命错误；修改或删除基线里已经存在的受保护文件也仍然是错误。
- `audit` 会把发现分成 `anti-cheat` 和 `governance` 两类（`--json` 里有 `antiCheatOk`、`governanceOk`、`findingsByClass`）。只有 `config-not-at-base-ref` 和 `protected-path-modified` 算治理类，其余都算反作弊。

**第一次交付的顺序。** 脚手架文件（`.github/`、`scripts/verify.sh`、`.copilot-deliver.json`）和 spec 只有经过评审的改动才会进入可信基线，所以先把它们落上去、让人评审。基线里还没有配置文件的那段时间，自己显式跑 bootstrap 审计再跑验证：`copilot-deliver audit --bootstrap`，然后 `copilot-deliver verify`。标准 `scripts/verify.sh`、生成的 CI workflow 和自动 Runner 调的都是不带 `--bootstrap` 的原生 `copilot-deliver audit`，都不会替你把第一次交付的那些发现降级。

**对你意味着什么：** 治理文件和受保护文件的调整，走正常的人工评审流程，不要从正在交付的功能分支里改。`--bootstrap` 只用于第一次交付的窗口，不要把它当长期消音器。

## 3. 不同模型、只读的验证者

Stage 3 的设计是：在全新上下文里跑、只有只读工具、模型和实现者不同。验证者没有写入、编辑或 shell 权限，实现者也不能自验，或把验证交给会继承自己模型的子 agent。跨模型是需要你自己安排的前提，不是 Runner 能证明的结果——默认的 `vscode-agent` 驱动启动验证者时不带模型 ID，所以要在界面里核实真正选中的模型（见第 4 节）。

只在 `vscode-agent` 驱动下，这个 profile 检查发生在 Stage 3 内部：确定性证据检查通过之后、调用验证者之前，Runner 会拿基线校验 `.github/agents/deliver-verifier.agent.md`。文件必须声明 `strict-tools-list: true`、只读 `tools`（只能是 `read`、`search`）和 `model-policy: required`。验证者 agent 故意不写死 `model:`；如果哪天写了，也必须和实现模型不同。这个检查只针对 agent 配置文件，不代表 VS Code 里实际选中的模型，所以交接时仍要在界面里确认不同的模型（见第 4 节）。

**对你意味着什么：** UI 模式交接时必须选一个不同的模型；无头模式里要把 `runner.verifierModel` 和 `runner.implementerModel` 都配好且互不相同，预检才会通过，但在 `vscode-agent` 下配置本身不会切换模型——只有 `copilot-cli` 会传 `--model`。别用 `runSubagent` 或 Autopilot 做验证，那会继承实现者的模型，悄悄把跨模型检查废掉。

## 4. 不内置模型 ID：配置校验和实际用的模型是两回事

copilot-deliver 不写死模型名。可用模型因用户、提供商、订阅而异，而且一个下线的模型 ID 会让 agent 直接选不了。两个模型字段初始都是空的，无头运行前必须显式配上。

### 无头运行前的预检到底查什么

- `runner.implementerModel` 或 `runner.verifierModel` 缺失/为空：在 Stage 0 之前抛 `ConfigError`。
- 两个值去掉首尾空格、忽略大小写后相同：在 Stage 0 之前抛 `TrustBoundaryError`。
- 这个预检对 `copilot-deliver run` 和 `watch` 的每种驱动（包括 mock）都生效，`--dry-run` 也一样。mock 驱动同样要求配好两套模型（而且不会真的推送或发评论）。

这些预检只校验配置值，不能证明 VS Code 聊天里实际选了哪个模型。

### 配好的模型实际怎么传给 agent

- **`copilot-cli` 路径：** 调 Copilot CLI 时会显式拼上 `--model` 参数，配好的模型会真的传给工具。它是唯一传模型参数的驱动；mock 驱动同样会过两套模型预检，但只是离线模拟交付，不会调用真实模型，也不会真的推送。
- **`vscode-agent` 路径：** 派发用的是 `code chat -m`，比如 `code chat -m agent` 或 `code chat -m deliver-verifier`。这里的 `-m` 选的是聊天模式/自定义 agent，不是模型 ID；这条驱动根本不会传 `--model`。所以预检通过只能证明配置存在且互不相同，不能证明 VS Code 里实际选了哪个模型。PR 正文会记录配置里的模型名，但在这条驱动下那只是元数据，不是实际切换的证据。
- **纯 UI 模式：** `.copilot-deliver.json` 里两项都可以不配，模型在 VS Code 里选。

### 在 VS Code 里怎么复核模型有没有真的切换

1. 发 `/deliver` 之前，打开聊天里的模型选择器，记下实现会话用的是哪个模型。
2. Agent 停在 `Pending read-only verifier` 后，通过交接按钮或新开聊天启动一个全新的 `deliver-verifier` 会话。打开它的模型选择器，明确选一个和实现者不同的模型，并确认聊天标题栏显示的就是这个模型。
3. 保持验证会话是全新且只读的。不要留在实现聊天里内联验证，也不要用 Autopilot 或子 agent。
4. 如果没法确认换成了不同模型，就切换模型、重开一个全新的验证会话，别把之前那次审查当成有效结论。

`copilot-deliver doctor` 会报告 `runner-models` 配置状态，但 `doctor` 或配置校验通过，都不等于界面里真的切了模型。

**对你意味着什么：** 从你自己可用的模型目录里选；UI 模式要在界面里确认切换。两个选择缺了或者配成一样，无头运行会很快失败，而不是默默退回同一个模型；`copilot-cli` 会把配置值通过 `--model` 传下去，而 `vscode-agent` 预检通过不等于界面里的模型真的换了。

## 5. PreToolUse 强制执行是确定的

`PreToolUse` 钩子用引号感知的 shell 解析器（quote-aware shell parser）和审计过的白名单（allow-list）来执行受保护路径、密钥文件读取和危险命令策略，**不是**让 LLM 去判断命令看起来安不安全。拒绝发生在工具执行之前，拒绝时退出码是 `2`，钩子输入格式不对也会 fail-closed。对受保护路径的纯 git 读取只要每一段命令都是只读就放行；修改受保护路径、`git push`、强制/硬重置、`.env*` 读取（`.env.example` 除外）以及写进受保护路径的重定向会被拒绝。把输出重定向到仓库外（比如 `/tmp`）是允许的；如果同一条命令还读取了受保护路径，写进仓库的重定向也会被拒绝。新建/追加 `tests/e2e/` 新测试文件的小例外下面单独讲。

**对你意味着什么：** 策略不靠 Agent 的善意，也不靠解析自然语言。安全的只读命令按已知模式放行；对受保护路径的修改和危险 git 操作会在执行前被拒绝。

## 6. 脱敏审计日志

本地诊断和钩子拦截记录以脱敏（redacted）JSONL 形式写盘。密钥、`.env*` 路径、bearer token 之类的敏感值在写日志前就剥掉了。只要存在 `.copilot-deliver.json` 或 `.copilot-deliver/`，日志就自动开启；可选的拒绝（deny）webhook 默认关闭。

**对你意味着什么：** 你可以查看或导出诊断报告来查拒绝，而不用把密钥贴进 Issue。具体命令和日志流规则看 [排查清单](/copilot-deliver-guide/zh/08-troubleshooting/)。

## `verify` 和 `audit` 到底查什么

这两个命令是你手动跑、CI 也会钉住的本机门禁。它们回答的不是同一个问题，通过时退出码 `0`，失败时退出码 `1`。

### `copilot-deliver verify`

`verify` 跑的是 `.copilot-deliver.json` 里配置的检查命令（配置优先从 `origin/main` 或 `main` 读取，那里没有才读工作区）。它按顺序跑配置里的阶段：`apiGen`（契约类型是 generated-from-schema 时）、`typecheck`、`lint`、`test`、`build`、`e2e`。

- 配置命令里出现假绿/绕过写法会直接失败：`--passWithNoTests`、`|| true`、`--no-verify`。
- 在 CI 环境（`CI=1` 或 `CI=true`）里，会拒绝绕过类环境变量：`SKIP_TESTS`、`SKIP_E2E`、`SKIP_LINT`、`SKIP_VERIFY`、`SKIP_TYPECHECK`、`NO_VERIFY`、`HUSKY=0`。
- 测试命令退出码是 `0`，但输出显示实际跑了零条测试，也会失败。
- `apiGen` 成功后，如果生成物在工作区被改动过，失败。
- `--canary`（可配 `--canary-file`）会往一个合适的 `src/` 源文件里塞一段必然报错的代码，重跑测试命令，期望它非零退出，然后精确恢复原字节和权限。测试套件要是还绿着，`verify` 就失败。
- 加 `--json` 会返回 `ok`、`stages`、`configSource`、`testsRun`。

### `copilot-deliver audit`

`audit` 是零配置的反作弊差异审计。它拿基线（默认 `origin/main`，没有就退到 `main`，可用 `--base` 指定）的 merge-base 和 `HEAD`（可用 `--head` 指定）做对比。默认 `head` 就是 `HEAD`，所以未提交的工作区改动和未跟踪文件都会算进去。

它检查受保护路径改动、测试指标变化、配置削弱、spec 证据模式降级、生成物漂移、非空的 `BLOCKED.md` 以及豁免。权威配置从 merge-base 读，分支没法给自己改规则。

### 该跑哪个脚本

- **`init` 生成的标准项目：** `scripts/verify.sh` 会先跑 `copilot-deliver audit`，再跑 `copilot-deliver verify "$@"`。你可以直接 `./scripts/verify.sh`，也可以把参数透传过去，比如 `./scripts/verify.sh --canary`。
- **demo 仓库（`copilot-deliver-demo`）：** 唯一官方审计入口是 `node scripts/audit-gate.mjs`，CI 也是拿它和 `copilot-deliver verify --json` 搭配跑的。这个脚本内部已经调了原生的 `copilot-deliver audit --bootstrap --json`，再按上游的严重级别分类：反作弊发现会让门禁失败，只有治理类发现时只打印出来交给 `CODEOWNERS` 审阅，不拦交付（退出码 `0`）。**不要**再叠一个口径不同的审计，比如 `copilot-deliver audit --base origin/main`；两个口径不同的审计会让下一步判断很混乱。demo 的 `scripts/verify.sh` 里也带了一次原生 audit，所以在 demo 里两道门禁分别跑 `copilot-deliver verify` 和 `node scripts/audit-gate.mjs` 就好，别叠审计。这个 wrapper 是 demo 仓库自己的约定，用于 demo 的 UI 运行、手动运行和 demo CI；自动 Runner 始终跑原生 `copilot-deliver audit`，不会调用这个 wrapper，所以 demo 里由 Runner 驱动的交付按原生审计判定，治理类发现照样算失败。

### 测试保护、新 E2E 测试和跳过测试的禁令

- **既有验收测试不能削弱。** 不要去改现有测试来削弱断言、跳过用例、删用例，也不要把测试文件删掉或改名挪走。对测试文件来说，钩子的硬保护只覆盖匹配 `protectedPaths` 的路径（比如默认配置里的 `tests/e2e/`）；不在 `protectedPaths` 里的测试文件，编辑时不会被钩子自动拦，但 `audit` 仍然会检查所有变更的测试文件并报反作弊错误，比如 `test-file-deleted`、`test-cases-decreased`、`test-skips-increased`、`test-only-present`、`test-todo-increased`、`test-assertions-decreased`、`suppression-comments-increased`。
- **配置削弱也会被拦。** 放松 `tsconfig` 严格度、削弱或关掉 ESLint 规则、扩大 ESLint ignore、加测试重试次数、降低或删掉覆盖率阈值、关掉覆盖率、开 `passWithNoTests`、删改关键 `package.json` 脚本，都会被判为反作弊。
- **新 E2E 测试可以在限制内迭代。** 相对交付基线还不存在的 `tests/e2e/` 测试文件，实现期间可以创建并反复编辑：先落盘，再 `git add tests/e2e/order-export.spec.ts`（文件还不存在时可以用 `git add --dry-run` 探测；真正 `git add` 要求文件已经在盘上）。shell 重定向（`>` / `>>`，含带引号的 heredoc）也只能创建或追加这类新测试文件。要享受 `protected-path-modified` 豁免，文件必须是新添加（状态 `A`）、位于 `tests/e2e/` 且是测试文件，并且匹配它的每一条 `protectedPaths` 规则都是 E2E 目录规则（`tests/e2e` 或 `tests/e2e/**`）。如果你还保护了更宽的目录（比如 `tests/`），新加的 E2E 测试按设计仍会被拦。受保护路径里基线已有的测试仍严格禁止编辑/删除/改名/移动，新 E2E 文件照样会过 AST 检查，看有没有 skip、focus、todo 和抑制注释；不在 `protectedPaths` 里的测试靠 `audit` 的测试指标兜底，而不是钩子硬拦。
- **跳过测试是禁令。** 不要加 `.skip`、`.fixme`、`.only`、`.todo`，不要削弱断言，也不要在配置命令里用 `--passWithNoTests`、`|| true`、`--no-verify`。CI 里 `verify` 会拒绝 `SKIP_*` / `NO_VERIFY` / `HUSKY=0` 绕过变量，跑了零条测试也直接失败。

### 订单导出示例里的证据模式

贯穿示例的 spec `docs/specs/order-export.md` 在 demo 仓库里已经存在，别覆盖它。它尚未实现，目前没有测试或证据。它的四条验收标准默认都是 UI 证据，所以交付时要靠 Playwright 测试、截图哈希和 axe 检查来证明。只有当 spec 明确把某条标成逻辑证据（例如 `[logic] [sources: src/lib/format.ts]`）时，才切到单测加覆盖率的证据方式。不要为了躲截图，把基线里已经是 UI 的 AC 降级成 logic；`audit` 会报 `ac-evidence-mode-downgraded`。

**跑一遍门禁大概要多久（经验估算）：** `audit` 是差异和 AST 扫描，通常几秒级；`verify` 主要耗在你配置的检查上，小项目常见几十秒到几分钟，E2E 套件大就更久。实际时间取决于仓库、测试套件和机器。

## 本地钩子 vs 仓库级强制

本地钩子和 CLI 能拦住交付中的意外修改。生产环境的强制还得配上 GitHub 分支保护 / Rulesets（盖在 `main` 上）、治理路径的 `CODEOWNERS` 审查，以及固定在 workflow 里的 CI 检查。`init` 生成的 CI workflow 会在 PR 上跑审计和验证门禁。

## 一张表过一遍

| 门禁 | 靠谁执行 | 失败时怎么样 |
| --- | --- | --- |
| Fail-closed 门禁 | CLI、钩子、`checkpoint` | 带指引拒绝；停下运行 |
| 基线治理 | `audit`（merge-base）、`verify`（`origin/main` → `main` → 工作区）、钩子（本地配置 + 内置保护路径） | 拒绝分支本地覆盖；`--bootstrap` 只在基线没有配置时生效 |
| 跨模型验证者 | Stage 3 内的验证者配置校验（`vscode-agent`）、UI 交接 | 需要你自己安排的前提：交接时换一个模型，并在界面里核实 |
| 不内置模型 ID | 配置 schema、预检、UI 模型选择器 | 没配好前拒绝无头运行；UI 里在界面确认切换 |
| `verify` | 基线配置命令、CI 绕过检查、零测试和 canary 检查 | 任一阶段失败或出现禁用写法就退出码 `1` |
| `audit` | merge-base 差异、AST/测试规则、受保护路径、豁免 | 反作弊发现致命；治理规则按 bootstrap/mode 处理 |
| PreToolUse 执行 | `.github/hooks/hooks.json` + 引号感知解析器 | 执行前拒绝（退出码 `2`） |
| 脱敏审计日志 | 诊断与钩子日志器 | 写入前脱敏 |

## 想看完整细节

实现细节、边界情况和完整规则集都在上游文档里：[docs/trust-boundaries.md](https://github.com/Torres7707/copilot-deliver/blob/main/docs/trust-boundaries.md)。本页只做教程化摘要，没有搬全文。碰到拒绝也不要去改钩子或加豁免，直接看最后一章排查清单：[排查清单](/copilot-deliver-guide/zh/08-troubleshooting/)。
