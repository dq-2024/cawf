# controlled-agent-workflow 设计文档

| 版本 | v0.4（规则单一来源） |
| --- | --- |
| 日期 | 2026-12-10 |

本文说明设计目标、取舍和规划。运行时规则只写在 `workflow/flows.md` 与各 skill 中，本文不重复。

## 1. 目标与非目标

**目标**

- 一套覆盖产品分析、需求、原型、设计、任务、编码、测试、CI、交付的 AI 辅助开发工作流，可安装到新项目或已有项目。
- 与客户端和模型无关：Claude Code、Codex、OpenCode 共用同一套文件和 skills。
- 新会话或 agent 只读少量文件，就能准确掌握项目当前状态与规则。
- 多个会话或 agent 并行处理不同 change 时，不产生冲突、误解和信息不一致。

**非目标**

- 不做 spec-as-source（由 spec 生成代码）。
- 不绑定技术栈；验证命令通过配置接入。
- 不以多个会话接续同一个任务为目标。
- 一期面向个人开发者 + GitHub，不做多人审批系统。

## 2. 设计原则

1. **对话驱动**：除一次性安装外，人只用自然语言提需求、在关口确认；分类、定级、写文档、留记录由 AI 完成。
2. **按需编排**：每个请求只走其级别需要的节点。
3. **文件即接口**：节点之间只通过仓库文件传递信息，不依赖会话历史。
4. **规则单一来源**：每条规则只写在一个地方，其他文件只引用。副本会漂移，漂移会让新会话读到两种说法。
5. **当前事实与变更分离**：`specs/` 描述系统现在的行为，`changes/` 描述进行中的变化，归档时合并。PRD 只写产品意图，不维护功能细节。
6. **人审决策，不审篇幅**：关口给一屏摘要，不要求逐字审读。
7. **独立验证**：审查（L1–L3）与独立测试（L3）在独立上下文中进行。
8. **强制靠机制**：最终由 git hooks、CI 和分支保护执行；提示词负责引导。

## 3. 分层架构

```
第 4 层  客户端适配器（薄，可选）  各客户端的 hooks、子 agent 配置；只调用 cawf 命令
第 3 层  强制执行（与 AI 无关）     git hooks + GitHub Actions + 分支保护
第 2 层  Skills（Agent Skills 标准）  .agents/skills/<name>/SKILL.md
第 1 层  核心                         AGENTS.md、flows.md、reviewer 角色、模板、cawf CLI、项目产物
```

客户端 hook 让 AI 在会话中提前收到反馈；硬关口在第 3 层，没有 hook 的客户端也不会失控。

## 4. 新会话读什么

| 文件 | 何时读 | 内容 |
| --- | --- | --- |
| `AGENTS.md` | 每次会话自动加载 | 项目事实、事实来源索引、核心规则、必须问人的情形 |
| 现状扫描结果 | 第一个要动手的请求前 | `workflow` skill 调用 `cawf status` 汇总进行中的 change、打开的 PR 和阻塞问题 |
| `.workflow/flows.md` | 处理开发请求时 | 分类、定级、节点矩阵、关口、记录、并行规则 |
| 当前节点的 `SKILL.md` | 执行该节点时 | 该节点的步骤 |
| change 目录与相关 spec | 处理具体 change 时 | 范围、AC、状态、记录 |

规则归属：

| 规则 | 唯一位置 |
| --- | --- |
| 必须停下来问人的情形 | AGENTS.md |
| 分类、定级、路径下限、节点矩阵、关口、状态、记录、并行 | flows.md |
| 节点的具体步骤与产物要求 | 对应 skill |
| 审查方法 | `roles/reviewer.md`（子 agent 需要独立的提示词） |
| 文档结构 | templates |

## 5. 关键取舍

| 问题 | 选择 | 理由 |
| --- | --- | --- |
| 审批方式 | 对话中用户明确同意，AI 照录原话 | 让人在终端执行命令与“对话驱动”冲突；目标是防误操作，不防刻意伪造 |
| 记录粒度 | 只记用户批准和节点切换 | 任务进度已在 tasks.md 勾选与 git 提交中，重复记录只会增加维护和漂移 |
| 会话交接 | 不设交接文档；中断时提交 `wip` 或记一行暂停原因 | 任务不超过半天、决定先落盘，中断损失小；交接文档维护不及时会造成误解 |
| 测试由谁写 | L1/L2 由实现者测试先行，reviewer 把关；L3 加实现前的独立测试节点 | 同一上下文写测试和实现会带着同一个误解；只在高风险时付出额外节点的成本 |
| 并行隔离 | 一个 change 一个分支，并行时用 worktree；写 change 时检查 `paths` 重叠 | 最常见的冲突是工作区覆盖和改同一块代码，这两条规则成本最低 |
| PRD 与 spec | PRD 写意图与能力清单，行为细节只在 spec | 两处都写行为时，归档后 PRD 过时，新会话会读到旧说法 |

## 6. 目录结构

### 6.1 脚手架仓库

```
cawf、cli/              CLI 入口、实现与集成测试
dashboard/              可选安装的本机只读项目面板
install.sh              安装脚本，供 cawf init 调用
skills/                 workflow、onboard 与各节点 skill
workflow/
  flows.md              工作流规则唯一来源
  roles/reviewer.md     独立审查角色
  templates/            产物模板、AGENTS.md、workflow.config.json、PR 模板
docs/design.md          本文档
adapters/               Codex、OpenCode V2 的项目级钩子和子 agent
（规划）enforcement/、examples/
```

### 6.2 安装到目标项目后

```
AGENTS.md  CLAUDE.md（@AGENTS.md）  workflow.config.json
.workflow/              flows.md、roles/、templates/（重新安装即升级）
.agents/skills/         各 skill；.claude/skills 为指向它的软链接
product/                brief.md、prd.md、open-questions.md、adr/
prototype/              可点击原型与 pages.md
specs/<capability>/     系统当前行为
changes/NNN-<slug>/     change.md、design.md、tasks.md、review.md、acceptance.md
changes/archive/
```

## 7. cawf CLI

CLI 不是人的操作界面，而是给 AI、客户端 hooks、git hooks、CI 调用的确定性检查。没有 CLI 时工作流照样可用，检查由 AI 按 skill 自查。

| 命令 | 作用 |
| --- | --- |
| `cawf status` | 汇总所有分支和 worktree 上进行中的 change、状态和 `paths` 重叠 |
| `cawf check` | 结构检查：模板必填项、级别下限、状态合法、AC 与任务和测试的对应 |
| `cawf gate <path>` | 判断当前是否允许修改该路径 |
| `cawf verify [--quick]` | 运行配置的验证命令 |
| `cawf trace <id>` | 输出 AC → 任务 → 测试 → 证据 |
| `cawf new`、`cawf archive`、`cawf init` | 取代 skill 中的编号分配、归档移动和 install.sh |
| `cawf dashboard` | 可选的本机只读面板，`cawf init --with-dashboard` 安装，供人查看项目现状 |

输出为可读文本，加 `--json` 选项；退出码 0 通过、1 失败、2 阻断。

## 8. 强制执行（规划）

| 规则 | 客户端 hook | git hook | CI |
| --- | --- | --- | --- |
| 无已批准 change 不得改 L1 以上路径 | 编辑前 → `cawf gate` | pre-commit | `cawf check` |
| 测试与构建通过 | 结束前 → `cawf verify --quick` | pre-push | 全量验证 |
| 提交格式 | — | commit-msg | PR 标题检查 |
| 合并前审查、部署依赖 CI | — | — | 分支保护、部署 job `needs` CI |

git hooks 可以被 `--no-verify` 跳过，所以 CI 重复所有硬检查。

## 9. 客户端适配

| 能力 | Claude Code | Codex | OpenCode |
| --- | --- | --- | --- |
| 项目指引 | `CLAUDE.md` → `@AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| Skills | `.claude/skills` 软链接 | `.agents/skills` | 读取 `.agents/skills` |
| 编辑前拦截 / 快速验证 | `PreToolUse` / `Stop` hook（规划） | 本地项目 `PreToolUse`、`Stop` | V2 `permission.evaluate` 编辑检查、`session.idle` 验证反馈 |
| 独立审查与独立测试 | 子 agent（规划） | `.codex/agents/*.toml` | `.opencode/agents/*.md` |

两个适配器分别通过 `cawf init --with-codex` 和 `--with-opencode` 安装，共享 `cawf gate` 与 `cawf verify --quick`。OpenCode 的空闲事件发生在回合结束后，验证失败反馈到原会话。Codex 的 Stop 只在会话有获准编辑时验证，可以要求当前回合继续处理。L3 独立测试阶段（`approved`）不做自动验证，避免失败的新测试诱导模型改弱测试。

钩子以会话工作目录所在的 worktree 为准，子 agent 沿用主会话的目录，所以会话须在该 change 的 worktree 中启动。

## 10. 落地计划

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| P0 | 模板 | 完成 |
| P1 | flows.md、skills、install.sh | 完成，待用对话在示例项目跑通 L0–L3 |
| P2 | `cawf` CLI | 已实现，临时 Git 项目集成测试通过 |
| P3 | git hooks、GitHub Actions 模板 | 未开始 |
| P4 | Claude Code 适配器 | 未开始 |
| P5 | 真实项目试跑与校准 | 未开始 |
| P6 | Codex、OpenCode 适配器 | 已实现，覆盖安装升级、路径检查和快速验证 |

## 11. 已决与待定

- 已决：CLI 用 Node.js（≥ 20），无运行时依赖。
- 已决：文档、模板、提交信息用中文；代码标识符、目录、分支名、frontmatter 键用英文。
- 已决：一期只支持 GitHub。
- 已决：审批在对话中进行，AI 照录用户原话。
- P6 接口依据见 [Codex hooks](https://developers.openai.com/codex/hooks/)、[Codex 子 agent](https://developers.openai.com/codex/subagents/)、[OpenCode V2 服务端插件](https://opencode.ai/docs/build/plugins/server) 和 [OpenCode agents](https://opencode.ai/docs/agents)。
