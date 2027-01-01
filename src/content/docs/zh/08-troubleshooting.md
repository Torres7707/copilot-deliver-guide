---
title: 出问题了怎么办：deny、熔断和日志排查
description: 读懂拒绝、退出码和运行 status，分别处理澄清、契约冲突和验证失败，找到并导出脱敏日志，以及常见设置问题和 --force 覆盖风险。
order: 8
chapter: troubleshooting
---

# 出问题了怎么办：deny、熔断和日志排查

copilot-deliver 里大多数「停下来」都是故意的。这章教你读懂这些信号、找到证据，然后判断是该调整自己的做法，还是把误拦（false positive）反馈给上游。下面的命令和退出码按 copilot-deliver v0.1.2 核对（demo 仓库固定的也是这个版本，本页核对过的上游源码与它一致）。

## 工具动作或编辑被拒绝（deny）

被 `PreToolUse` 钩子或门禁拒绝了，按这个顺序处理：

1. **认真读拒绝消息。** 它会写清工具、路径或命令、原因，通常还有下一步怎么做。常见原因是改了受保护路径（`docs/specs/`、`schemas/`、`.github/`、`scripts/verify.sh`、`.copilot-deliver.json`）、读 `.env*`、或者跑了危险的 git 命令。
2. **用 CLI 查错误日志。**

   ```sh
   copilot-deliver logs --errors
   ```

   想看最近的 `preToolUse` 拦截记录，**另外执行一条命令**：

   ```sh
   copilot-deliver logs --hooks
   ```

   想调显示条数，就在对应命令后面加 `--limit 50`（默认 30）。非导出模式下 `--errors` 和 `--hooks` 是互斥的，不能拼在一起；同时传这两个参数又没加 `--export` 会被 CLI 以 `ConfigError` 拒绝。想把两股日志放在一份报告里看，用 `--export`。
3. **导出脱敏报告做深入排查。**

   ```sh
   copilot-deliver logs --export
   ```

   报告会汇总最近的错误、CLI 时间线和钩子拦截，已经脱敏，能直接贴 Issue。要存成文件：

   ```sh
   copilot-deliver logs --export -o copilot-deliver-report.md
   ```

4. **确实是误拦，就去上游修规则。** 不要削弱本地门禁、不要改 `.github/hooks/hooks.json`、也不要在正在交付的分支上加豁免。带上脱敏报告去上游 copilot-deliver 项目提 Issue 或修规则，让所有人都受益。

按规则拒绝不是要你绕过的错误，而是提醒你换个做法（比如 spec 走人工评审路径改，而不是从实现者会话里改）。

## 先看清退出码和 status 再动手

退出码要按命令看，不能看到 `run` 退出码 `0` 就当成功了。

| 情况 | 退出码 / 看什么 |
| --- | --- |
| `verify` 或原生 `audit` 失败 | `1`（通过是 `0`）。看 `--json` 报告（`ok`、失败阶段、findings）。 |
| `checkpoint --status failed`，同一个归一化错误指纹连续达到 `runner.maxRepairRounds`（默认 **3**）次；或 `--status contract_conflict` | `3`。写出 `BLOCKED.md`，状态记为 `blocked`。 |
| 其他 `checkpoint` 结果（`clear`、`needs_clarification`、`done`、`blocked`，以及未达上限的 `failed`） | `0`。看 checkpoint 文件；如果是 run，还要看 run 的 `status`。 |
| `run` 走自动 Runner 的正常阻塞流程（Stage 2 连续/累计上限、契约冲突、Stage 3 验证失败） | `1`。交付 worktree 里写出 `BLOCKED.md`；适用时 Runner 会提交并推送，并尝试开一个 `[BLOCKED]` Draft PR（mock 模式下只是模拟）。配置/模型预检报错、`--dry-run` 预览、调用失败等其他失败也可能退出 `1`，但不一定写出 `BLOCKED.md`，也不开 PR。 |
| `run` 在等澄清 | 可能是 `0`。要看 `status`（`awaiting_clarification`），别把退出码 `0` 当成完成。 |
| `watch` 处理到至少一个失败项 | `1`（只有所有处理过的项都 `ok` 才是 `0`）。 |

`checkpoint` 的状态和参数：

- `clear` 和 `done` 记录进展；对有状态文件的 run 来说，它们会把已存错误指纹清零。
- `needs_clarification` 必须带非空的问题数组：用 `--questions-json` 传 JSON 数组，或用 `--questions-file` 指向包含该数组的文件。数组缺失或格式不对会被拒绝，具体原因看 CLI 的报错信息。
- `contract_conflict` 配 `--reason`，一定会写出 `BLOCKED.md` 并以退出码 `3` 结束。
- `failed` 配 `--error` 或 `--error-file`，按归一化指纹计数，只有同一指纹达到上限才退出码 `3`。
- `blocked` 只记录阻塞，本身不会触发独立熔断。

Run 的 `status` 有 `pending`、`running`、`awaiting_clarification`、`blocked`、`succeeded`、`failed`。`run --json` 的输出里有 `status` 和 `state.runId`（等澄清时还有 `state.questions`），自动 Runner 的状态存在 `.copilot-deliver/state/` 下，文件名就是运行编号，比如 `.copilot-deliver/state/order-export-m3x9k2-a1b2c3.json`。UI 模式下单独跑的 `checkpoint` 不一定留下状态文件。

**两套修复上限别弄混：** 独立的 `checkpoint` 熔断看的是「同一指纹连续失败次数」（`runner.maxRepairRounds`，默认 3，允许范围 1—10）；自动 Runner 的 Stage 2 另外还有累计上限 `maxRepairRounds × 2` 轮（默认 **6**）。触发累计上限时是自动 Runner 把运行标成阻塞、`run` 退出码 `1`，不是 `checkpoint` 的退出码 `3`。

## 退出码 3，或者 run 阻塞写出了 BLOCKED.md

这就是熔断（circuit breaker）。对独立的 `checkpoint` 命令来说，退出码 `3` 表示同一个归一化错误指纹（normalized error fingerprint）连续重复 `runner.maxRepairRounds` 次（默认 **3**），或者记录了冻结契约冲突。`BLOCKED.md` 写在仓库根目录（自动 Runner 跑时在交付 worktree 里），适用时会提交到交付分支，`checkpoint` 命令以退出码 `3` 结束。自动 Runner 的阻塞也走同一份报告，但 `run` 命令本身是以退出码 `1` 结束。只有走自动 Runner 正常阻塞流程的阻塞才会写出 `BLOCKED.md` 并尝试开 Draft PR；配置/模型预检错误（`ConfigError`、`TrustBoundaryError`）、`--dry-run` 预览，以及这条流程之外的失败，也可能退出 `1` 却既没有 `BLOCKED.md` 也没有 PR——先看报错和 `status` 再判断。

怎么办：

1. **先停下自动循环。** 别用同一个提示词一直重试，同样指纹会再跳一次；看到退出码 `3` 或运行已阻塞，不要再自动往下跑。
2. **读 `BLOCKED.md`。** 里面记了阶段、问题类型、错误输出、尝试了几轮修复、影响了哪些 AC，以及给人工的两个决策选项。
3. **交给人类拍板。** 从选项里选个方向，或者确认需求/spec 要慎重修改；改冻结契约需要人工批准（human approval）。
4. **换个思路。** 看错误到底是缺需求、spec 和契约对不上，还是环境问题。修根因，别把同样的话再叮嘱一遍；修完重跑门禁，并且要带上 `audit`：标准 `init` 项目用 `./scripts/verify.sh`（先 audit 再 verify），demo 里把 `copilot-deliver verify --json` 和 `node scripts/audit-gate.mjs` 当两道独立门禁跑。
5. **必要时把任务拆小。** 把 spec 拆成更小的 AC 或更小的功能，分几次交付。小的、可验证的增量很难跑到熔断。

**旧阻塞记录会让审计一直红。** `enforce` 模式下，非空的 `BLOCKED.md` 会让 `audit` 报 `blocked-file-present`（错误级），所以除非有有效的活动豁免，或被审计的文件树里已经没有这个文件，否则下一次审计会失败。自动 Runner 会把同一个 slug 映射到同一棵 worktree（`.copilot-deliver/worktrees/<slug>`）和分支 `deliver/<slug>`，只切换源分支避不开它：重跑时还是那条旧分支、那份旧 `BLOCKED.md`。先让人确认根因确实解决了，再按正常流程处理旧记录——把交付 worktree 里那份旧的 `BLOCKED.md` 删掉或清空（只有非空文件才被报告）——然后重跑门禁。如果要重来，先移除复用的同 slug worktree 和 `deliver/<slug>` 分支（或换一个 spec slug），再从批准过的干净基线开始；只切换源分支仍然会复用旧 worktree。

把 `runner.maxRepairRounds` 调大（允许范围 1—10）不能代替弄明白错误，只会把同样的停往后拖。

自动 Runner 走正常阻塞流程时，还会尝试开一个 Draft 的 `[BLOCKED]` PR（mock 模式下是模拟的）：看那个分支和 `BLOCKED.md`，然后仔细决定怎么继续。在 VS Code Agent UI 里，agent 会停下来问你下一步。

## 三类处置示例：等澄清、契约冲突、验证失败

下面的例子统一用 `docs/specs/order-export.md`。UI/手动方式的 checkpoint 用手写的运行编号 `feat-order-export`；UI 模式是人在聊天里回答 agent，不走 `--resume`。只有自动 Runner 的运行才用 `--resume` 恢复：自动 Runner 会生成自己的运行编号，比如 `order-export-m3x9k2-a1b2c3`，恢复时从它的 `--json` 输出里读 `state.runId` 并用那个值。`docs/specs/order-export.md` 在 demo 仓库里已经存在，别覆盖它；它的客户端基于 `GET /api/orders`，Error 状态写明 403 时不渲染汇总和导出控件。

### 1. 等澄清（不是失败）

先看这几点：下面用的 403 提问只是假设——demo spec 已经写明 403 的行为（不渲染汇总、不渲染导出控件），所以在 demo 里不会真的遇到这个问题。要看以前的运行，直接读 `.copilot-deliver/state/` 下的状态文件；`run --json` 是启动一次新的交付。只有状态确实是 `awaiting_clarification` 的运行才需要 `--resume`。

**自动 Runner 模式：`run --json` 会启动一次交付，并输出这次交付的结果。** 它不是查看旧任务的命令，CLI 也没有单独的 status 子命令。

```sh
copilot-deliver run docs/specs/order-export.md --json
```

结果可能是 `"status": "awaiting_clarification"`，退出码却是 `0`。从 JSON 里读 `state.runId` 和 `state.questions`；本地 spec 的问题还会写到状态文件旁边，文件名带真实运行编号（比如 `.copilot-deliver/state/order-export-m3x9k2-a1b2c3-questions.md`），Issue 触发的问题会贴在 Issue 评论里。恢复这次运行时，用 JSON 里读到的那个运行编号：

```sh
copilot-deliver run docs/specs/order-export.md --resume order-export-m3x9k2-a1b2c3 \
  --answer "GET /api/orders 返回 403 时不渲染汇总和导出，和 spec 的 Error 状态一致。"
```

`--resume` 是自动 Runner 的恢复方式：它会按运行编号读取保存好的状态文件，所以请传自动 Runner 在 `--json` 输出里给出的 `state.runId`。UI 模式不需要 `--resume`，直接回到聊天里回答 agent。

**UI/手动模式：人在聊天里回答 agent。** 这种模式下 Agent 用 `checkpoint` 记下澄清回执和问题数组，例如：

```sh
copilot-deliver checkpoint --run feat-order-export --stage 0 --status needs_clarification \
  --summary "403 时页面怎么处理还不明确" \
  --questions-json '[{"id":"q-403","question":"GET /api/orders 返回 403 时，页面怎么处理汇总和导出？","options":[{"label":"不渲染汇总和导出","value":"hide","recommended":true},{"label":"渲染空汇总并禁用导出","value":"empty"}]}]' \
  --spec docs/specs/order-export.md
```

这条 `checkpoint` 调用只记录回执和问题；你读完问题后在聊天里回复 agent，agent 在当前会话里继续。`--resume` 只用于自动 Runner 的运行，UI 模式回到聊天即可。手写的 UI 编号只用于这份 checkpoint 回执。

（演示情境：假设 Stage 0 对 403 状态发问，问题里列互斥选项、推荐项和风险：推荐「不渲染汇总和导出」，和 demo spec 的 Error 状态一致；另一项是「渲染空汇总并禁用导出」。）

读懂问题、把歧义答掉：自动 Runner 模式按上面的方式用 `--resume` 恢复，UI 模式则在聊天里回复 agent。

自动 Runner 模式下，`--resume` 配 `--answer` 会记录答复并**重新从 Stage 0 开始**，提示里会带上之前的问题和你的回答；Stage 0 仍可能判断还需要再问一轮。Issue 触发的运行由 `watch` 自动接澄清回复，默认只认 Issue 作者；`runner.allowedAnswerAuthors` 非空时会**替代**这个默认规则：只认名单里的作者，Issue 作者不在名单里就不再被接受。其他人的评论一律忽略。

### 2. 冻结契约冲突

用 `checkpoint` 配 `--reason` 记录冲突：

```sh
copilot-deliver checkpoint --run feat-order-export --stage 2 --status contract_conflict \
  --reason "导出需要一个新的服务端字段，但冻结的 GET /api/orders 契约里没有" \
  --spec docs/specs/order-export.md
```

这条命令会写出问题类型为 `contract-conflict` 的 `BLOCKED.md`，把这次运行记为 `blocked`，并以退出码 `3` 结束。上面的理由只是示例；demo spec 的 Frozen Contract 写明不新增也不允许改接口、字段或 schema，CSV 生成完全在客户端完成。

`BLOCKED.md` 会给人工两个方向：一是走契约负责人和人工评审更新冻结的 API/schema 契约，二是把 spec 缩小到现有契约支持的行为。两个都得由人来拍板：不要从实现者会话或交付分支里改 `schemas/openapi.yaml` 或 `docs/specs/`。自动 Runner 在 Stage 0、1、2 检测到 `CONTRACT_CONFLICT:` 时也走同一套阻塞流程：worktree 里写 `BLOCKED.md`、提交到交付分支、开 `[BLOCKED]` Draft PR，`run` 退出码 `1`。

### 3. 验证失败和修复循环

Stage 2 的 `verify` 或 `audit` 失败时，用 `--error` 或 `--error-file` 记录：

```sh
copilot-deliver checkpoint --run feat-order-export --stage 2 --status failed \
  --error "verify: AC-2 期望导出的 CSV 包含当前可见的订单行" \
  --spec docs/specs/order-export.md
```

未达上限的第一次失败退出码是 `0`，会记下指纹和尝试过的修复。同一个归一化指纹连续达到 `runner.maxRepairRounds`（默认 3）时，`checkpoint` 退出码 `3` 并写出 `BLOCKED.md`。自动 Runner 的 Stage 2 循环里，不同的失败还会累计到上限（`maxRepairRounds × 2`，默认 6）；到顶后运行阻塞，`run` 退出码 `1`。

Stage 3 里，确定性证据检查失败、验证者调用失败，或者验证者返回 `CHANGES_REQUESTED`，都会变成 `verification-error` 阻塞：worktree 里写出 `BLOCKED.md`，开一个阻塞的 `[BLOCKED]` Draft PR，`run` 退出码 `1`。如果验证者没有给出明确的机器可读结论（`UNKNOWN`），Runner 不会开正式 PR，而是开一个标注 `Awaiting human verifier sign-off` 的 Draft PR。即使运行显示成功，也要检查 Draft PR 里的验证结论；缺少明确的 `Verdict: APPROVE`，就必须人工确认后才能当成交付已验证。

修完根因后重跑门禁，并且要把 `audit` 算进去：标准 `init` 项目跑 `./scripts/verify.sh`，它先跑 `copilot-deliver audit` 再跑 `copilot-deliver verify`；demo 里两道门禁分开跑——`copilot-deliver verify --json` 加 `node scripts/audit-gate.mjs`（demo 在 UI 运行、手动运行和 demo CI 里的审计入口；自动 Runner 用原生审计）。然后基于新提交重新生成证据，再交给一个全新、不同模型的只读验证者。修完后重跑通常几十秒到几分钟（经验估算，取决于测试套件大小）。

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

日志在写入前就脱敏了。用 `copilot-deliver logs`（CLI 时间线）、`copilot-deliver logs --errors`、`copilot-deliver logs --hooks` 分开查看，或用 `copilot-deliver logs --export` 导出完整报告（会合并错误日志、CLI 时间线和钩子拦截；`-o` 存成文件）。加 `--limit` 改显示条数（默认 30），加 `--json` 拿机读输出。注意非导出模式下 `--errors` 和 `--hooks` 是两条独立命令，硬拼在一起会报 `ConfigError`。

## 第一次交付：基线里还没有配置时

脚手架文件（`.github/`、`scripts/verify.sh`、`.copilot-deliver.json`）和 spec 只有经过评审的改动才会进入可信基线，所以先把它们落上去、让人评审。基线里还没有配置文件的那段时间，自己显式跑 bootstrap 审计再跑验证：

```sh
copilot-deliver audit --bootstrap
copilot-deliver verify
```

没人会替你做这件事：标准 `scripts/verify.sh`、生成的 CI workflow 和自动 Runner 跑的都是原生 `copilot-deliver audit`，第一次交付的治理类发现（`config-not-at-base-ref`、新添加的受保护路径文件）在那里照样算失败。demo 里 `node scripts/audit-gate.mjs` 是按严重级别分流的那个 wrapper，用于 demo 的 UI 运行、手动运行和 demo CI；自动 Runner 始终用原生审计。

## 常见设置问题速查

| 现象 | 先查什么 |
| --- | --- |
| `doctor` 报缺 VS Code agent 资产 | 在项目里跑 `copilot-deliver init`，或用 `--force` 刷新托管文件（先看下面的覆盖风险提醒） |
| `doctor` 说 VS Code CLI 或 `code chat --mode` 不可用 | 装 `code` 命令或升级 VS Code；就算没有，UI 模式也能用 |
| 从图形启动器打开 VS Code 时钩子报 `node: not found` | 从终端启动（`code .`），或让图形环境能看到 `node` 的 `PATH`；`doctor` 会提醒 |
| VS Code 里没出现交接按钮 | 用普通交互模式下的 `deliver` 自定义 agent（不是 Autopilot）；开 `chat.agentHost.handoffs.enabled`，改完开新聊天 |
| 无头 `run` 拒绝启动 | 把 `.copilot-deliver.json` 里的 `runner.implementerModel` 和 `runner.verifierModel` 配成两个不同的模型。缺失/为空扔 `ConfigError`；去掉首尾空格、忽略大小写后相同扔 `TrustBoundaryError`。UI 模式不用配模型。 |
| 配置校验和 `doctor` 都过了，VS Code 里还是实现者的模型 | `vscode-agent` 驱动只用 `code chat -m` 选聊天模式/agent，不会传 `--model`。先在实现聊天里看模型选择器，再在全新的 `deliver-verifier` 聊天里选一个不同模型；只有 `copilot-cli` 路径会显式传 `--model`。 |
| `audit` 在 `.github/`、`scripts/verify.sh` 或 `tests/e2e/` 上失败 | 分清反作弊和治理发现。第一次交付要先人工评审把脚手架落到可信基线，再显式跑 `copilot-deliver audit --bootstrap`；demo 里用 `node scripts/audit-gate.mjs`（demo 的 UI 运行、手动运行和 demo CI 用它，只有治理发现时只报告、不致命）。自动 Runner 走原生审计，治理类发现会让这次运行失败。新加的 `tests/e2e/` 测试只有在特定条件下才豁免 `protected-path-modified`，条件看 [信任边界与门禁](/copilot-deliver-guide/zh/07-trust-boundaries-and-gates/)。别再叠第二个不同基线口径的审计。 |
| `audit` 报 `blocked-file-present` | `enforce` 模式下，被审计的文件树里（工作区或 `HEAD`）还留着非空的 `BLOCKED.md`；没有有效的活动豁免时审计会失败。先让人确认阻塞已解决，再把那个文件删掉或清空并重跑门禁；自动 Runner 对同一个 slug 会复用同一个 worktree，只切换源分支也避不开。 |
| `verify` 报零测试或禁用写法 | 去掉 `--passWithNoTests`、`\|\| true`、`--no-verify`；CI 里去掉 `SKIP_TESTS`、`SKIP_E2E`、`SKIP_LINT`、`SKIP_VERIFY`、`SKIP_TYPECHECK`、`NO_VERIFY`、`HUSKY=0`；把测试命令修到真的跑测试。不要跳过测试去糊门禁。 |
| 验证者报 `UNVERIFIED`，或 Draft PR 还在等签收 | 逐条 AC 检查清单里的测试和证据，修完重新生成证据，再换一个不同模型的全新验证者。即使 `run` 显示成功，也要检查 Draft PR 的验证结论。 |
| 没信任的文件夹里钩子或 CLI 行为异常 | 先确认这个文件夹确实来自你信任的来源；确认之后再在 VS Code 里授予 Workspace Trust，再跑 `copilot-deliver doctor` |

### 用 `init --force` 之前

`--force` 会把所有已存在的托管文件整份覆盖成新模板，包括 `.copilot-deliver.json`（模型配置、豁免、受保护路径、Runner 选项会被重置）、`.github/hooks/hooks.json`、生成的 agent / 指令 / 技能 / prompt、`.github/workflows/copilot-deliver-ci.yml`、`.github/CODEOWNERS`、`docs/specs/_template.md`、`docs/feature-map.md` 和 `scripts/verify.sh`。它不会覆盖你现有的 `.vscode/settings.json`（推荐安全设置会写到 `.vscode/settings.copilot-deliver.recommended.json`），会合并 `.gitignore`，并且只刷新 `.github/copilot-instructions.md` 里那个受管的 fenced block、保留周围内容。跑 `--force` 之前先用 `copilot-deliver init --force --dry-run --json` 预览强制覆盖计划：在 `init --dry-run` 给出的全新安装计划之外，还会列出 `--force` 将要覆盖的文件。预览不写任何项目文件，但诊断日志开着时 CLI 仍会往 `.copilot-deliver/logs/cli.jsonl` 里追加自己的诊断条目。并把本地改过的配置和文件提交或备份。`init` 还要求目标目录里有 `package.json`。

## 小结

其他情况先跑 `copilot-deliver doctor --json` 和 `copilot-deliver logs --export`，这两份输出通常已经包含定位问题需要的事实；要反馈的话，也可以带着脱敏报告去上游 [copilot-deliver 仓库](https://github.com/Torres7707/copilot-deliver) 提 Issue。门禁细节和模型检查看 [信任边界与门禁](/copilot-deliver-guide/zh/07-trust-boundaries-and-gates/)。
