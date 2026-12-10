# <项目名>

一句话说明这个项目是什么、给谁用。

**当前阶段**：<里程碑>。

## 常用命令

```bash
# 安装 / 构建 / 测试 / 启动
```

## 文档地图

按此索引找上下文，不要凭记忆推断需求。

| 文档 | 作用 |
| --- | --- |
| product/brief.md | 产品简报：问题、用户、指标、不做什么 |
| product/prd.md | 需求基线 |
| product/open-questions.md | 待确认问题 |
| product/adr/ | 架构决策记录 |
| specs/ | 系统当前行为，按能力组织 |
| changes/ | 进行中的变更；`changes/archive/` 为已完成 |
| .workflow/flows.md | 请求分类、各级别走哪些节点、关口规则 |
| .workflow/stages.md | 每个节点的产物与检查项 |
| .workflow/risk.md | 风险分级规则 |

## 已确认的关键决策

只写难以从代码推断、且会影响多数任务的决策；细节放 PRD 或 ADR。

-

## 工作流规则

本项目使用 controlled-agent-workflow（cawf）。所有客户端（Claude Code、Codex、OpenCode 等）遵守同一套规则。用户用自然语言提需求，AI 负责走流程、写文档、留痕；用户只在关口确认。

1. **每个请求先编排**：收到请求后，先用 `workflow` skill（或直接读 `.workflow/flows.md`）分类、定级，告诉用户级别、理由和将要经过的节点，然后只执行该级别需要的节点。
2. **先批准后编码**：L1 以上的源码改动，必须有一个状态为 `approved` 或 `in-progress` 的 change 覆盖，且只改 change 中 `paths` 列出的范围。只有用户在对话中明确同意后，AI 才能把状态改为 `approved` 或 `accepted`，并在审批记录中照录用户原话。
3. **测试先行**：先写失败的测试，再实现。测试标题以 `[NNN-ACn]` 开头。
4. **验证后才说完成**：每个任务结束运行 `workflow.config.json` 中的 `quick` 命令；声称完成前运行全部配置的命令，并附上结果摘要。
5. **独立审查**：实现完成后，由 reviewer 角色（`.workflow/roles/reviewer.md`）在独立上下文中审查，结果写入 review.md。
6. **留痕**：每完成一个节点，更新 change 的 status、tasks 勾选和「进展记录」，保证换客户端或新会话可以接着做。
7. **小步提交**：Conventional Commits，subject 末尾带 change 编号，如 `feat(auth): 登录失败锁定 (012)`；L0 写 `[L0]`。
8. **需求变更先改文档**：改需求先改 change 或 PRD；文档与代码不一致时，以文档为准，代码按 bug 处理。
9. **语言**：文档、注释、提交信息用中文；代码标识符、目录、分支名用英文。

## 必须停下来问人

- 修改表结构、接口、错误码等公共契约，而 change 中未写明
- 删除数据或执行不可逆操作
- 需求有两种以上合理解读
- 安全相关的取舍
- 实现需要偏离已批准的 change，或需要修改 `paths` 以外的文件
- 发现级别定低了

## Skills

位于 `.agents/skills/`。入口是 `workflow`，它负责分类、定级，并调用其余节点 skill：`brief`、`prd`、`prototype`、`propose`、`clarify`、`design`、`plan`、`apply`、`review`、`accept`、`archive`。客户端不支持 skill 时，直接读取对应的 `SKILL.md` 执行。
