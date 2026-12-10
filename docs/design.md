# controlled-agent-workflow 设计文档

| 版本 | v0.3（对话驱动与按需编排） |
| --- | --- |
| 日期 | 2026-12-10 |
| 简称 | cawf（命令行工具名，待定） |

## 1. 目标与非目标

**目标**

- 提供一套覆盖产品分析、需求、原型、设计、任务、编码、测试、CI、交付的 AI 辅助开发工作流，可安装到新项目或已有项目。
- 与客户端和模型无关：Claude Code、Codex、OpenCode 共用同一套产物、skills 和检查脚本，切换客户端不丢上下文、不换规则。
- 流程按风险分级：小改动走轻流程，高风险改动有设计和人工关口。
- 关键规则由脚本、git hooks、CI 强制执行，不依赖模型自觉遵守。

**非目标**

- 不做 spec-as-source（由 spec 生成代码）。spec 用来约束和核对实现。
- 不绑定技术栈。项目的 lint/typecheck/test/build/smoke 命令通过配置接入。
- 一期面向个人开发者 + GitHub，不做多人审批系统。
- 不追求全自动。产品决策、真机与实地验收保持人工。

## 2. 设计原则

1. **文件即接口**：阶段之间只通过仓库内的 markdown/json 传递信息，不依赖会话历史。任何客户端、任何新会话读文件即可接续。
2. **强制靠机制**：必须发生的事交给脚本、git hooks、CI；提示词只负责引导。
3. **流程随风险缩放**：L0–L3 四档，详见第 4 节。
4. **人审决策，不审篇幅**：每个关口给人看一页决策摘要（范围、契约变化、风险、未验证项），不要求逐字审读长文档。
5. **独立验证**：审查在独立上下文进行，只依据 diff、change、spec 和测试输出。
6. **当前事实与变更分离**：`specs/` 描述系统现在的行为，`changes/` 描述提议的变化，验收后合并。
7. **证据化完成**：“完成”必须附测试输出与 AC 证据映射，并列出未验证范围。
8. **小批量**：一个 change 对应一个分支和一个 PR，任务粒度不超过半天。
9. **对话驱动**：除一次性安装外，人只用自然语言提需求、在关口回复确认或修改意见；分类、定级、写文档、更新状态、留痕都由 AI 完成。
10. **按需编排**：每个请求只走其级别需要的节点，不为“完整”而走全流程。

## 3. 分层架构

```
第 4 层  客户端适配器（薄，可选）  Claude Code / Codex / OpenCode 的 hooks、子 agent、配置
            │ 只调用 cawf 命令，不含业务逻辑
第 3 层  强制执行（与 AI 无关）     git hooks（pre-commit / commit-msg / pre-push）+ CI + 分支保护
            │
第 2 层  Skills（Agent Skills 标准）  .agents/skills/<stage>/SKILL.md，三个客户端都能读取
            │
第 1 层  核心                         AGENTS.md、阶段与分级定义、角色定义、模板、cawf CLI、项目产物
```

客户端 hook 的作用是提前反馈，让 AI 在会话中就被拦下。硬关口在第 3 层，所以即使某个客户端没有 hooks，控制也不会失效。

## 4. 风险分级

每个请求由 `workflow` skill 定级，L1 以上写入 change 元数据。定级由 AI 提议、人确认；`cawf check` 按改动路径做下限校验（例如触及 `migrations/` 自动不低于 L3），只能升级不能降级。

| 级别 | 典型改动 | 必需产物 | 人工关口 |
| --- | --- | --- | --- |
| L0 | 文案、样式、注释、依赖小版本 | 无 change；提交信息带 `[L0]` | 合并 PR |
| L1 | 已有 spec 范围内的 bug 修复、小调整 | `change.md` 一页：问题、复现、修复、回归测试 | 合并 PR |
| L2 | 新功能、行为变化 | `change.md`（含 delta spec、AC）+ `tasks.md` | 批准 change、合并 PR、验收 |
| L3 | 数据结构/迁移、公共接口与错误码、认证权限、多租户、支付、删除数据、安全 | L2 全部 + `design.md`（含 ADR、迁移与回滚、安全检查） | 批准 change、批准 design、合并 PR、验收 |

路径到级别下限的映射写在 `workflow.config.json` 的 `risk.path_floor`。

## 5. 阶段与关口

### 5.0 编排

入口 skill `workflow` 处理每个请求：首次使用时先执行 `onboard`；然后分类（咨询、产品、需求变更、变更、缺陷、微调、续做、交付）、定级，告诉用户级别与将经过的节点，再依次调用节点 skill，在关口等待用户确认。各级别走哪些节点，以 `workflow/flows.md` 的节点矩阵为准，例如 L0 只有“修改 → 验证 → 提交”，L1 跳过任务拆解、设计和验收。

关口尽量合并：L2 的 change 与 tasks 一次批准；L3 分两次（change；design + tasks）。每次请求批准时给一屏以内的摘要。

### 5.1 节点总表

| # | 阶段 | Skill | 输入 | 产物 | 关口（自动检查 + 人工） | 适用级别 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 产品分析 | `brief` | 想法、市场/用户信息 | `product/brief.md`：问题、目标用户、成功指标、不做什么、是否值得做 | 人：做/不做 | 新产品、新大模块 |
| 2 | 需求分析 | `prd` | brief | `product/prd.md` + `product/open-questions.md` | 自动：PRD 版本号；人：批准基线 | 新产品、重大变更 |
| 3 | 原型 | `prototype` | PRD | `prototype/` + `prototype/pages.md`（页面 → PRD 章节映射） | 人：确认交互 | 有界面的 L2/L3 |
| 4 | 变更提议 | `propose` | PRD/需求 | `changes/NNN-slug/change.md`（定级、范围、不做、delta spec、AC） | 自动：模板完整、级别下限 | L1–L3 |
| 5 | 澄清 | `clarify` | change | change 中的「已澄清」节 | 自动：无未决的阻塞问题；人：批准 change | L2–L3 |
| 6 | 技术设计 | `design` | change | `design.md`：ADR、数据/接口契约、迁移与回滚、安全 | 人：批准 design | L3 |
| 7 | 任务拆解 | `plan` | change(+design) | `tasks.md`：每项一句目标 + 关联 AC + 验证命令 | 自动：每条 AC 都有任务和验证方式 | L2–L3 |
| 8 | 实现 | `apply` | tasks | 代码 + 测试，小步提交 | 自动：hooks 拦截无批准 change 的源码修改；每个任务完成跑 verify | L1–L3 |
| 9 | 审查 | `review` | diff + change + 测试输出 | `review.md`：发现、风险、未验证范围 | 自动：reviewer 无阻塞发现；人：合并 PR | L1–L3 |
| 10 | CI | — | PR | CI 结果 | 自动：lint/typecheck/test/build + `cawf check` | 全部 |
| 11 | 验收 | `accept` | 部署后的版本 | `acceptance.md`：AC → 证据（测试名/截图/记录）→ 结论 | 自动：每条 AC 有证据；人：签收 | L2–L3 |
| 12 | 归档 | `archive` | 已验收的 change | delta 合并入 `specs/`，change 移入 `changes/archive/` | 自动：specs 与 change 一致 | L2–L3 |

阶段 1–3 只在新产品或大模块时走。日常迭代从阶段 4 开始。

### 5.2 change 状态机

```
draft → approved → (design-approved, L3) → in-progress → implemented → accepted → archived
                                                              ↘ rejected / abandoned（记录原因）
```

状态记录在 `change.md` 头部 frontmatter。只有用户在对话中明确同意后，AI 才能把状态推进到 `approved`、`accepted`，并在「审批记录」中照录用户原话、日期和客户端/模型；每完成一个节点，在「进展记录」追加一行，供新会话接续。

这种对话审批能防止 AI 越过关口的误操作，防不了刻意伪造。P3 的 git hook 与 CI 会校验：源码改动有状态合法、审批记录非空的 change 覆盖。

### 5.3 AI 必须停下来问人的情形

固定写入 `AGENTS.md`：修改公共契约（表结构/接口/错误码）、删除数据、需求有两种以上解读、安全取舍、实现需要偏离已批准的 change、需要提升风险级别。

## 6. 角色

角色是写在 `workflow/roles/*.md` 的中立提示词，不绑定客户端。适配器把它们转换为各客户端的子 agent 格式；没有子 agent 能力的客户端，就开一个新会话并加载该角色文件。

| 角色 | 职责 | 权限 | 上下文 |
| --- | --- | --- | --- |
| implementer | 按 tasks 实现与写测试 | 读写 | 主会话 |
| reviewer | 找反例：AC 覆盖、边界、权限/租户、并发、失败路径、迁移 | 只读 + 运行测试 | 独立，只给 diff、change、spec、测试输出 |
| tester | 根据 AC 补缺失的测试，运行并汇报 | 只能写测试文件 | 独立 |
| analyst | brief/PRD/clarify 阶段的追问与整理 | 只写 `product/`、`changes/` | 主会话或独立 |

推荐 reviewer 用与 implementer 不同的模型，减少同源推理盲区。这是建议，不是强制。

## 7. 目录结构

### 7.1 脚手架仓库（本仓库）

```
controlled-agent-workflow/
  install.sh              一次性安装脚本（之后由 cawf init 取代）
  cli/                    cawf 命令行（Node.js，单文件分发，无运行时依赖优先）
  workflow/
    flows.md              编排：请求分类、各级别节点矩阵、关口规则、续做
    stages.md             每个节点的产物与检查项
    risk.md               分级规则
    roles/                reviewer.md、tester.md、analyst.md、implementer.md
    templates/            brief、prd、change、design、tasks、review、acceptance、ADR、PR 模板
  skills/                 Agent Skills 标准的 SKILL.md：入口 workflow、首次接入 onboard、各节点各一个
  enforcement/
    git-hooks/            pre-commit、commit-msg、pre-push
    ci/github/            workflow.yml 模板
  adapters/
    claude-code/          CLAUDE.md、settings.json hooks、agents/*.md、plugin.json
    codex/                hooks 与配置
    opencode/             opencode.json、插件
  docs/                   本设计文档、使用指南
  examples/               示例项目（一次完整的 L2 和 L3 change）
```

### 7.2 安装到目标项目后

```
<project>/
  AGENTS.md                         唯一事实源：项目简介、命令、文档地图、工作流规则、停下问人的情形
  CLAUDE.md                         只有一行 @AGENTS.md（安装 Claude 适配器时生成）
  workflow.config.json              命令、路径-级别映射、启用的客户端
  .workflow/                        从脚手架复制的 flows、stages、risk、roles、templates（重新安装即升级）
  .agents/skills/                   workflow、onboard 与各节点 skill
  .claude/skills -> ../.agents/skills   软链接（Windows 用复制）
  product/                          brief.md、prd.md、open-questions.md、adr/
  prototype/
  specs/<capability>/spec.md        系统当前行为（按能力组织，不按时间编号）
  changes/NNN-slug/                 change.md、design.md、tasks.md、review.md、acceptance.md
  changes/archive/
  .github/workflows/cawf.yml
  .github/pull_request_template.md
```

## 8. cawf CLI

CLI 不是人的操作界面：人通过对话驱动 AI，AI 按 skill 直接读写文件。CLI 提供确定性的检查，供 AI、客户端 hooks、git hooks、CI 调用，保证检查逻辑只有一份。没有安装 CLI 时，工作流照样可用，只是检查由 AI 按 stages.md 自查。

| 命令 | 作用 | 调用方 |
| --- | --- | --- |
| `cawf init [--clients claude,codex,opencode]` | 安装到项目，取代 install.sh；已有项目只补缺失文件，不覆盖 | 人（一次性） |
| `cawf new <slug> [--level L1]` | 分配编号、从模板创建 change | propose skill |
| `cawf status` | 当前分支对应的 change、状态、待办关口 | 任何 |
| `cawf approve <id> [--design\|--accept]` | 写审批记录与状态（AI 在用户明确同意后调用） | 各 skill |
| `cawf check` | 结构检查：模板完整、级别下限、AC↔任务↔测试映射、状态合法、AGENTS.md 与入口文件一致 | hooks、CI |
| `cawf gate edit <path>` | 判断当前是否允许修改该路径（有无已批准 change 覆盖） | 客户端 PreToolUse hook、pre-commit |
| `cawf verify [--quick]` | 运行配置的 lint/typecheck/test/build | 客户端 Stop hook、pre-push、CI |
| `cawf trace` | 输出 AC → 任务 → 测试 → 证据矩阵 | accept skill、CI |
| `cawf archive <id>` | 合并 delta 到 specs/，移入 archive | skill |
| `cawf upgrade` | 升级 `.workflow/` 与 skills，展示差异 | 人 |

输出统一为人可读文本 + `--json`，方便客户端 hook 解析。退出码：0 通过，1 检查失败，2 阻断（供 hook 拦截）。

## 9. 强制执行矩阵

| 规则                                     | 客户端 hook（提前反馈）                | git hook（本地硬关口）                 | CI（最终关口）                      |
| -------------------------------------- | ----------------------------- | ------------------------------- | ----------------------------- |
| 没有已批准 change 不得改源码（L0 白名单除外）           | PreToolUse → `cawf gate edit` | pre-commit → `cawf gate` 检查暂存文件 | `cawf check` 检查 PR 关联的 change |
| 产物结构完整、AC 可追溯                          | —                             | pre-commit（仅改了 changes/ 时）      | `cawf check`                  |
| 测试与构建通过                                | Stop → `cawf verify --quick`  | pre-push → `cawf verify`        | 全量 verify                     |
| 提交格式（Conventional Commits + change 编号） | —                             | commit-msg                      | PR 标题检查                       |
| 审批只能由人设置                               | —                             | commit-msg 校验审批提交               | 校验审批记录完整                      |
| 合并前必须审查                                | —                             | —                               | 分支保护：必需检查 + PR                |
| 部署依赖同一提交的 CI 通过                        | —                             | —                               | 部署 job `needs` CI             |

Git hooks 可被 `--no-verify` 跳过，所以 CI 重复所有硬检查；分支保护需要在 GitHub 上手动开启，`cawf init` 打印需要开启的设置项和 `gh` 命令。

## 10. 客户端适配

| 能力     | Claude Code                  | Codex                | OpenCode                             |
| ------ | ---------------------------- | -------------------- | ------------------------------------ |
| 项目指引   | `CLAUDE.md` → `@AGENTS.md`   | `AGENTS.md`          | `AGENTS.md`                          |
| Skills | `.claude/skills` 软链接         | `.agents/skills`     | 读取 `.agents/skills`                  |
| 编辑前拦截  | `PreToolUse` hook            | 待核实 hooks 事件         | JS 插件 `tool.execute.before` 类事件（待核实） |
| 结束前验证  | `Stop` hook                  | 待核实                  | 待核实                                  |
| 独立审查   | `.claude/agents/reviewer.md` | 子 agent（待核实格式），否则新会话 | `opencode.json` agent 配置             |
| 分发     | 可选 plugin                    | 可选 plugin            | 可选 npm 插件                            |

适配器按需生成，只调用 `cawf` 命令。适配器缺失某项能力时，由第 3 层兜底。

## 11. 接入已有项目

- `install.sh`（之后为 `cawf init`）只补缺失文件，不覆盖已有的 `AGENTS.md`、CI 配置等；冲突时列出差异，由人合并。
- 已有的需求或规格文档保留为历史资料；按能力整理出 `specs/<capability>/spec.md` 作为当前事实，之后的新需求走 `changes/`。
- 已有多份入口指引（如 `CLAUDE.md` 与 `AGENTS.md` 内容不同）时，先合并到 `AGENTS.md`，其他入口改为引用。
- 安装后由 `onboard` skill 读取仓库、填写 AGENTS.md 与配置，用户确认后提交。

## 12. 落地计划

| 阶段 | 内容 | 完成标准 |
| --- | --- | --- |
| P0 | 模板、阶段/分级/角色文档、AGENTS.md 模板 | 完成 |
| P1 | 编排（flows.md）、入口与节点 Skills、install.sh | 完成；待在示例项目用对话跑通 L0–L3 |
| P2 | `cawf` CLI：check、gate、verify、trace、status、new、approve、archive、init | CLI 单测通过；skills 改为调用 CLI 检查 |
| P3 | git hooks、GitHub CI 模板 | 绕过关口的提交在本地或 CI 被拒 |
| P4 | Claude Code 适配器（hooks、子 agent） | 无批准 change 时编辑被拦截；reviewer 独立运行 |
| P5 | 在一个真实项目的需求上试跑，校准一个月 | 记录摩擦点并调整 |
| P6 | Codex、OpenCode 适配器 | 同一 change 可在不同客户端间接续 |

## 13. 开放问题

1. 已决（2026-12-10）：CLI 用 Node.js（≥20），无运行时依赖，单文件分发。
2. 已决：文档、模板、提交信息用中文；代码标识符、目录、分支名、frontmatter 键用英文。
3. 已决：一期只支持 GitHub。
4. 已决：审批在对话中进行，用户明确同意后由 AI 记录原话；目标是防误操作，不防刻意绕过。（2026-12-10 调整：原方案要求人在终端执行 `cawf approve`，与“对话驱动”冲突，已取消。）
5. Codex hooks 与子 agent、OpenCode 插件事件的具体格式待核实（P6 前完成）。
