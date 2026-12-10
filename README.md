# controlled-agent-workflow（cawf）

一套通用的 AI 辅助软件开发工作流脚手架。它覆盖产品分析、需求分析、原型、变更提议、澄清、技术设计、任务拆解、实现、审查、持续集成、验收、归档的全过程，用来在开发效率、交付质量和人的控制权之间取得平衡。

- **对话驱动**：安装一次之后，你只用自然语言提需求，并在关口回复“批准”或修改意见。分类、定级、写文档、更新状态、留痕都由 AI 完成。
- **按需编排**：每个请求先定级，只走该级别需要的节点。改个文案不会被要求写设计文档。
- **不绑定客户端**：Claude Code、Codex、OpenCode 读取同一套仓库文件和 skills，可以随时切换客户端或模型。
- **规则只写一处**：每条规则只有一个来源，新会话读少量文件就能准确掌握上下文，不会读到互相矛盾的说法。

## 快速开始

### 1. 安装（唯一的手动步骤）

```bash
/path/to/controlled-agent-workflow/install.sh /path/to/your-project
```

脚本只补缺失的文件，不覆盖项目中已有的 `AGENTS.md`、`CLAUDE.md` 等；`.workflow/` 和 `.agents/skills/` 下的脚手架文件每次运行都会更新到最新版本，重新运行即升级。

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
install.sh                安装脚本
skills/                   Agent Skills 标准的 SKILL.md（workflow、onboard、brief、prd、prototype、
                          propose、clarify、design、plan、test-first、apply、review、accept、archive）
workflow/
  flows.md                工作流规则的唯一来源：分类、定级、节点矩阵、关口、记录、并行
  roles/reviewer.md       独立审查角色
  templates/              各类产物模板，以及 AGENTS.md、workflow.config.json、PR 模板
docs/design.md            设计文档
```

## 当前状态与限制

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| P0 | 模板 | 完成 |
| P1 | flows.md、Skills、安装脚本 | 完成，尚未在真实项目中用对话跑通 |
| P2 | `cawf` CLI：结构检查、路径关口、验证、AC 追踪 | 未开始 |
| P3 | git hooks、GitHub Actions 模板 | 未开始 |
| P4 | Claude Code 适配器（编辑前拦截、reviewer 子 agent） | 未开始 |
| P5 | 在真实项目上试跑与校准 | 未开始 |
| P6 | Codex、OpenCode 适配器 | 未开始 |

目前规则由 `AGENTS.md` 和 skills 引导 AI 遵守，还没有工具层面的强制：AI 如果不遵守，没有 hook 或 CI 会拦下来。P2、P3 完成后，没有已批准 change 的源码改动会在提交或 CI 阶段被拒。

建议现在就在 GitHub 上开启 main 分支保护（只能通过 PR 合并），并让部署 job 依赖 CI 通过。

## 约定

- 文档、注释、提交信息用中文；代码标识符、目录、分支名用英文。
- 提交信息使用 Conventional Commits，subject 末尾带 change 编号，如 `feat(auth): 登录失败锁定 (012)`；L0 带 `[L0]`。
- 一期只支持 GitHub。

完整设计见 [docs/design.md](docs/design.md)。
