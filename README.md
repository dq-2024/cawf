# controlled-agent-workflow（cawf）

一套通用的 AI 辅助软件开发工作流脚手架。它覆盖产品分析、需求分析、原型、变更提议、澄清、技术设计、任务拆解、实现、审查、持续集成、验收、归档的全过程，用来在开发效率、交付质量和人的控制权之间取得平衡。

- **对话驱动**：安装一次之后，你只用自然语言提需求，并在关口回复“批准”或修改意见。分类、定级、写文档、更新状态、留痕都由 AI 完成。
- **按需编排**：每个请求先定级，只走该级别需要的节点。改个文案不会被要求写设计文档。
- **不绑定客户端**：Claude Code、Codex、OpenCode 读取同一套仓库文件和 skills，可以随时切换客户端或模型。
- **规则只写一处**：每条规则只有一个来源，新会话读少量文件就能准确掌握上下文，不会读到互相矛盾的说法。

## 快速开始

### 1. 安装（唯一的手动步骤）

```bash
/path/to/controlled-agent-workflow/cawf init /path/to/your-project
```

CLI 使用 Node.js ≥ 20、Git 和 Bash，无需安装 npm 包。安装到已有目录后，项目内可运行 `.workflow/cawf --help`。从脚手架仓库重跑安装即可升级，已有的项目指引和配置会保留。原有 `install.sh` 入口仍可使用。

#### 可选安装项目面板

需要浏览器面板的项目，在安装或升级时加 `--with-dashboard`。

```bash
/path/to/controlled-agent-workflow/cawf init /path/to/your-project --with-dashboard
cd /path/to/your-project
.workflow/cawf dashboard
```

浏览器打开本机只读面板。**工作台**只显示随工作流变化的信息：优先处理的阻塞、待确认和停滞事项，PRD 能力的交付进度，最近的节点记录与归档，各阶段正在进行的工作与 PR。超过 7 天没有更新的工作标为停滞。点击阶段可筛选；点击变更可查看每条验收标准的任务、测试、审查与验收证据，以及节点记录。宽屏下详情显示在右侧，不遮挡看板。

**产品与决策**用于查需求、排期、原型和 ADR；**能力规格**用于查当前行为；**交付归档**用于回溯已完成变更。在任一页面按 `/` 可全局搜索标题、编号、路径或正文，例如输入某个 CI 编号能定位到归档变更的验收文件。可按类型缩小范围，点击结果后在面板内阅读高亮正文、表格和章节；页面和详情地址可收藏，浏览器支持前进后退。

默认不自动刷新，可点击刷新按钮手动更新，或选择每 15 秒、30 秒、1 分钟自动刷新。页面在后台时暂停轮询，读取失败会保留上次快照。产品资料取自本地可见的默认分支，工作详情包含分支和 worktree 中尚未提交的记录。远程分支进度取决于项目上次 Git 同步。在线时可通过 `gh` 读取打开的 PR，`--offline` 使用本地数据。

服务监听 `127.0.0.1`，也可用 `localhost` 访问，按 Ctrl+C 停止。可用 `--no-open` 只输出访问地址，或用 `--port` 指定端口。首次普通安装仅包含 CLI，已经选装面板的项目从完整脚手架升级时会同时更新面板。

#### 可选安装 Codex 与 OpenCode 适配器

在项目目录外从脚手架运行以下命令，两个选项可以单独使用，也可以与 `--with-dashboard` 一起使用。

```bash
/path/to/controlled-agent-workflow/cawf init /path/to/your-project --with-codex --with-opencode
```

| 客户端 | 编辑前 | 快速验证 | 首次启用 |
| --- | --- | --- | --- |
| 本地 Codex | `PreToolUse` 对 `apply_patch` 的每个新增、修改、删除与移动路径调用 `cawf gate` | 会话中有 `apply_patch` 编辑获准后，`Stop` 运行 `cawf verify --quick`。失败时请求一次续轮，仍然失败则显示原因 | 在 Codex 中信任目标项目，打开 `/hooks` 检查并信任 `.codex/hooks.json` 中的两条定义 |
| OpenCode V2 | 本地插件在 `edit` 权限检查中逐个核对资源，保留客户端原有权限决策。内置 plan agent 写入 `~/.opencode/plan` 不做核对 | 有编辑检查的会话进入空闲时运行 `cawf verify --quick`，失败时将结果发回该会话 | OpenCode 从 `.opencode/plugins/cawf/` 加载插件，必要时使用 `/reload` |

快速验证使用 `workflow.config.json` 中的 `commands.quick`。留空会跳过自动验证。L3 change 处于 `approved`（独立测试阶段）时也会跳过，因为这时新写的测试按设计应当失败。两个客户端均提供 `cawf-reviewer` 和 `cawf-test-first`，直接复用脚手架的审查角色和 L3 独立测试 skill。客户端钩子的覆盖范围是表中列出的编辑接口，shell 等其他写入途径的提交检查属于 P3。

钩子按会话的工作目录确定 worktree，只允许写入该 worktree。处理某个 change 时，请在该 change 的 worktree 中启动 Codex 或 OpenCode，子 agent 沿用这个目录。适配器文件需要提交到 main，之后拉出的 worktree 才会包含它们。worktree 中缺少适配器脚本时，Codex 会拒绝 `apply_patch` 编辑，并提示快速验证未运行。

已有项目的 Codex hooks 会保留。遇到同名自定义角色或插件入口时，安装器会报告具体路径。以后从完整脚手架重新安装，已选装的适配器会随之升级。Codex hook 定义变化后，需要在 `/hooks` 中重新信任。

### 2. 接入

在项目目录打开任意 AI 客户端，说：

> 接入工作流

AI 会读取仓库，填写 `AGENTS.md`（项目简介、命令、关键决策）和 `workflow.config.json`（lint/test/build 命令、高风险路径），合并已有的指引文件，然后请你确认。

### 3. 开始工作

直接描述你要做的事，例如：

| 你说 | AI 会做什么 |
| --- | --- |
| “首页标题改成‘欢迎回来’” | L0：开分支改、验证、提 PR |
| “登录后偶尔跳回登录页，修一下” | L1：写一页 change，你批准后测试先行修复，审查、归档，提 PR |
| “加一个导出订单为 CSV 的功能” | L2：写 change 和任务，有歧义先问你；你批准后实现、审查、提 PR；部署后你说“验收”，AI 收集证据请你签收，再归档 |
| “订单表加一个优惠券字段” | L3：在 L2 基础上加技术设计（迁移、回滚、安全），分两次请你批准；实现前由独立的 agent 先写测试 |
| “我想做一个面向健身教练的排课工具” | 产品流程：追问后写产品简报，你决定做不做，再写需求、原型，按能力排期；你说开始做哪项，再为它写 change |
| “继续” | 读取 change 的状态和记录，从下一个节点接着做（例如上次停在关口等你批准） |
| “项目现在什么情况” | 汇总所有进行中的 change、停在哪个节点、等谁处理、重叠与阻塞问题、产品的下一项 |

新会话收到第一个要动手的请求时，AI 会先扫描现状，用两三行告诉你与这件事相关的冲突或依赖，再开始工作。

AI 每次开始前会告诉你：级别和理由、要经过哪些节点、第一个需要你确认的地方。你不同意级别可以直接说。

## 你在什么时候需要介入

| 关口 | L0 | L1 | L2 | L3 |
| --- | --- | --- | --- | --- |
| 批准 change | — | ✓ | ✓ 连同任务 | ✓ |
| 批准技术设计 | — | — | — | ✓ 连同任务 |
| 合并 PR | ✓ | ✓ | ✓ | ✓ |
| 验收签收 | — | — | ✓ | ✓ |

请求批准时，AI 给你一屏以内的摘要。只有你明确说“批准”“通过”这类话，AI 才会继续，并把原话记入 change 的记录。需求有歧义、要改公共契约、删数据、安全取舍或级别定低了时，AI 会停下来问你。

各级别经过哪些节点（写 change、澄清、设计、任务、L3 独立测试、实现、审查、验收、归档），定级规则，以及合并后的验收与归档，多会话并行时的隔离、编号和重叠检查，都在 [workflow/flows.md](workflow/flows.md)。

## 文档放在哪里

| 位置 | 内容 |
| --- | --- |
| `product/` | 产品简报、PRD（产品意图与能力清单）、待确认问题、ADR |
| `specs/<capability>/` | 每项能力**当前**的行为，由归档更新，是行为的唯一依据 |
| `changes/NNN-<slug>/` | 进行中的改动：change（范围、验收标准、状态、记录）、设计、任务、审查、验收 |
| `changes/archive/` | 已完成的改动 |
| git 历史 | 一个 change 一个分支、一个 PR；每个任务一次提交，subject 带 change 编号 |

新会话或 agent 读 `AGENTS.md` 和 `.workflow/flows.md`，再读当前 change 和相关 spec，就能掌握上下文。可以同时开多个会话处理不同的改动，它们会各自在独立的分支或 worktree 中工作。

## 安装后项目中的文件

```
AGENTS.md                 项目唯一的指引文件，所有客户端都读它
CLAUDE.md                 一行 @AGENTS.md
workflow.config.json      验证命令、路径级别下限
.workflow/                flows.md、reviewer 角色、模板（属于脚手架，重新安装会更新）
.agents/skills/           入口 workflow、首次接入 onboard，以及各节点 skill
.claude/skills            指向 .agents/skills 的软链接（Claude Code 从这里读取）
.github/pull_request_template.md
product/  specs/  changes/archive/
```

客户端不支持 skill 时，AI 会按 `AGENTS.md` 的指引直接读取 `.agents/skills/<name>/SKILL.md` 执行。

## 本仓库结构

```
cawf                      CLI 入口
cli/                      命令、共享解析模块与集成测试
install.sh                安装脚本
skills/                   Agent Skills 标准的 SKILL.md（workflow、onboard、brief、prd、prototype、
                          propose、clarify、design、plan、test-first、apply、review、accept、archive）
workflow/
  flows.md                工作流规则的唯一来源：分类、定级、节点矩阵、关口、记录、并行
  roles/reviewer.md       独立审查角色
  templates/              各类产物模板，以及 AGENTS.md、workflow.config.json、PR 模板
dashboard/                可选安装的本机只读项目面板
docs/design.md            设计文档
```

## 在目标项目使用 CLI

从项目根目录运行 `.workflow/cawf <命令>`。每个命令都支持 `--json`，退出码 `0` 表示成功，`1` 表示检查或命令失败，`2` 表示工作流关口阻止操作。

| 命令 | 用途 |
| --- | --- |
| `status` | 刷新 Git 引用，汇总默认分支、开发分支、worktree、打开的 PR、重叠与依赖。`--offline` 只读本地引用。 |
| `new export-orders --level L2` | 从最新默认分支创建分支和编号草稿。并行开发时加 `--worktree ../orders-export`。填写草稿后按 propose skill 提交并推送占号。 |
| `check [编号]` | 检查目录和 frontmatter、路径级别、审批记录及当前阶段需要的任务、测试和验收证据。 |
| `gate src/export.js` | 判断当前分支能否编辑指定的仓库相对路径。可用 `--branch` 指定待检查的分支名。 |
| `verify [--quick]` | 运行项目配置的 lint、typecheck、test、build，或仅运行 quick。失败时返回命令输出和退出码。 |
| `trace 001` | 列出各条 AC 的任务、带 `[001-ACn]` 标记的测试文件与行号，以及验收证据。支持已归档 change。 |
| `archive 001` | 完成 spec 更新后，检查分支、审查与验收条件，写归档记录并移动目录。由 archive skill 暂存和提交。 |

安装产物应先提交到默认分支，再用 `new` 派生新分支。多个 worktree 共享本地编号锁，跨克隆占号仍按工作流推送与协调。追踪命令定位测试标记，测试结果由 `verify`、CI 和验收记录提供。

在脚手架仓库运行 `node --test cli/test/*.test.mjs` 可复测 CLI。

## 当前状态与限制

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| P0 | 模板 | 完成 |
| P1 | flows.md、Skills、安装脚本 | 完成，尚未在真实项目中用对话跑通 |
| P2 | `cawf` CLI | 已实现，临时 Git 项目集成测试通过 |
| P3 | git hooks、GitHub Actions 模板 | 未开始 |
| P4 | Claude Code 适配器（编辑前拦截、reviewer 子 agent） | 未开始 |
| P5 | 在真实项目上试跑与校准 | 未开始 |
| P6 | 本地 Codex、OpenCode V2 适配器 | 已实现，可选安装 |

目前 AI 可在编辑前调用 `gate`，在交付前调用 `check` 和 `verify`。提交与 CI 阶段自动调用这些检查属于 P3。

建议现在就在 GitHub 上开启 main 分支保护（只能通过 PR 合并），并让部署 job 依赖 CI 通过。

## 约定

- 文档、注释、提交信息用中文；代码标识符、目录、分支名用英文。
- 提交信息使用 Conventional Commits，subject 末尾带 change 编号，如 `feat(auth): 登录失败锁定 (012)`；L0 带 `[L0]`。
- 一期只支持 GitHub。

完整设计见 [docs/design.md](docs/design.md)。
