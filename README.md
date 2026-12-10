# controlled-agent-workflow（cawf）

一套通用的 AI 辅助软件开发工作流脚手架。它覆盖产品分析、需求分析、原型、变更提议、澄清、技术设计、任务拆解、实现、审查、持续集成、验收、归档的全过程，用来在开发效率、交付质量和人的控制权之间取得平衡。

- **对话驱动**：安装一次之后，你只用自然语言提需求，并在关口回复“批准”或修改意见。分类、定级、写文档、更新状态、留痕都由 AI 完成。
- **按需编排**：每个请求先定级，只走该级别需要的节点。改个文案不会被要求写设计文档。
- **不绑定客户端**：Claude Code、Codex、OpenCode 读取同一套仓库文件和 skills，可以随时切换客户端或模型，在新会话里接着做。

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
| “首页标题改成‘欢迎回来’” | L0：直接改、验证、提交 |
| “登录后偶尔跳回登录页，修一下” | L1：写一页 change，你批准后测试先行修复，独立审查，提 PR |
| “加一个导出订单为 CSV 的功能” | L2：写 change 和任务，有歧义先问你；你批准后实现、审查、提 PR；上线后请你验收 |
| “订单表加一个优惠券字段” | L3：在 L2 基础上加技术设计（迁移、回滚、安全），分两次请你批准 |
| “我想做一个面向健身教练的排课工具” | 产品流程：追问后写产品简报，你决定做不做，再写需求、原型，拆成多个 change |
| “继续” | 读取进行中的 change，告诉你进度，从下一个节点接着做 |

AI 每次开始前会告诉你：级别和理由、要经过哪些节点、第一个需要你确认的地方。你不同意级别可以直接说。

## 你在什么时候需要介入

| 关口 | L0 | L1 | L2 | L3 |
| --- | --- | --- | --- | --- |
| 批准 change（范围与验收标准） | — | ✓ | ✓ 连同任务一起 | ✓ |
| 批准技术设计 | — | — | — | ✓ 连同任务一起 |
| 合并 PR | ✓ | ✓ | ✓ | ✓ |
| 验收签收 | — | — | ✓ | ✓ |

请求批准时，AI 会给你一屏以内的摘要：做什么、不做什么、验收标准、契约或数据变化、风险、未决问题。只有你明确说“批准”“可以”“通过”这类话，AI 才会继续，并把你的原话记入审批记录。另外，遇到需求有两种解读、需要改公共契约、删数据、安全取舍或级别定低了，AI 会停下来问你。

## 各级别走哪些节点

✓ 执行，◇ 有需要时执行，— 跳过。完整规则见 [workflow/flows.md](workflow/flows.md)。

| 节点 | L0 | L1 | L2 | L3 |
| --- | --- | --- | --- | --- |
| 写 change | — | ✓ 一页 | ✓ | ✓ |
| 澄清 | — | ◇ | ◇ | ✓ |
| 技术设计 | — | — | — | ✓ |
| 任务拆解 | — | — | ✓ | ✓ |
| 实现（测试先行）+ 验证 | ✓ | ✓ | ✓ | ✓ |
| 独立审查 | — | ✓ 简要 | ✓ | ✓ |
| 验收 | — | — | ✓ | ✓ |
| 归档到 specs/ | — | ◇ | ✓ | ✓ |

级别判断规则见 [workflow/risk.md](workflow/risk.md)。项目可以在 `workflow.config.json` 中按路径设置级别下限，例如改动迁移目录至少为 L3。

## 留下的痕迹

所有进度都在仓库文件里，任何客户端的新会话读文件就能接着做：

| 位置 | 内容 |
| --- | --- |
| `product/` | 产品简报、需求文档、待确认问题、架构决策记录 |
| `prototype/` | 可点击原型与页面对应关系 |
| `changes/NNN-<slug>/` | 一个改动的 change、设计、任务、审查、验收记录；change.md 中有状态、审批记录（含你的原话）和逐节点的进展记录 |
| `changes/archive/` | 已完成的改动 |
| `specs/<capability>/` | 系统当前行为，由每次归档更新 |
| git 历史 | 每个任务一次提交，subject 带 change 编号；一个 change 一个分支、一个 PR |

## 安装后项目中的文件

```
AGENTS.md                 项目唯一的指引文件，所有客户端都读它
CLAUDE.md                 一行 @AGENTS.md
workflow.config.json      验证命令、路径级别下限
.workflow/                flows、stages、risk、角色、模板（属于脚手架，重新安装会更新）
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
                          propose、clarify、design、plan、apply、review、accept、archive）
workflow/
  flows.md                编排：请求分类、各级别节点矩阵、关口规则、续做
  stages.md               每个节点的产物与检查项
  risk.md                 L0–L3 定级规则与路径下限
  roles/                  implementer、reviewer、tester、analyst
  templates/              各类产物模板，以及 AGENTS.md、workflow.config.json、PR 模板
docs/design.md            设计文档
```

## 当前状态与限制

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| P0 | 阶段、分级、角色、模板 | 完成 |
| P1 | 编排、Skills、安装脚本 | 完成，尚未在真实项目中用对话跑通 |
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
