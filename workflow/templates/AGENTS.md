# <项目名>

一句话说明这个项目是什么、给谁用。

## 常用命令

```bash
# 安装 / 构建 / 测试 / 启动
```

验证命令配置在 `workflow.config.json` 的 `commands` 中。

## 事实来源

按此索引找上下文，不要凭记忆推断。来源之间冲突时，以最新 main 上的文件为准，并向用户指出冲突。

| 想知道 | 看哪里 |
| --- | --- |
| 产品目标、范围、不做什么、非功能需求 | `product/prd.md`（及 `product/brief.md`） |
| 已做出的产品或技术决策 | PRD「决策记录」、`product/adr/` |
| 某项能力**当前**的行为 | `specs/<capability>/spec.md`，有 spec 的能力以 spec 为准 |
| 正在进行的改动 | `changes/NNN-*/`（以及远程 `change/*` 分支） |
| 工作流怎么走 | `.workflow/flows.md` |

## 已确认的关键决策

只写难以从代码推断、且会影响多数任务的决策；其余放 PRD 决策记录或 ADR。

-

## 工作流规则

本项目使用 controlled-agent-workflow。用户用自然语言提需求，AI 负责走流程、写文档、留记录；用户只在关口确认。

1. **先了解现状，再编排**：会话中第一个要动手的请求，先按 `workflow` skill 做现状扫描（`.workflow/flows.md` 第 1 节「会话开始」）。每个请求用 `workflow` skill（或直接读 `.workflow/flows.md`）分类、定级，告诉用户级别、理由和要经过的节点，只执行该级别需要的节点。
2. **先批准后编码**：L1 以上的改动必须有状态为 `approved` 或 `in-progress` 的 change 覆盖，且只改它 `paths` 内的文件。只有用户明确同意，才能把状态改为 `approved` 或 `accepted`。
3. **测试先行，验证后才说完成**：测试标题以 `[NNN-ACn]` 开头；声称完成前运行全部验证命令，并附上结果摘要。
4. **决定先落盘**：对话中的决定先写进文件再行动。影响其他 change 或全项目的，写进 PRD 决策记录或 ADR，并尽快合并到 main。
5. **行为以 spec 为准**：行为变化只能通过 change 写入 spec；不在 PRD 中维护功能细节。
6. **并行不越界**：可能有其他会话或 agent 同时工作。一次只推进一个 change，不动其他 change 的分支、worktree 和目录；修改共享文件前先同步最新 main。
7. **提交**：Conventional Commits，subject 末尾带 change 编号，如 `feat(auth): 登录失败锁定 (012)`；L0 带 `[L0]`。
8. **语言**：文档、注释、提交信息用中文；代码标识符、目录、分支名用英文。

## 必须停下来问人

- 需求有两种以上合理解读
- 需要修改 change 中未写明的表结构、接口、错误码等公共契约
- 需要修改 change 的 `paths` 以外的文件，或另一个进行中 change 的文件
- 删除数据或执行不可逆操作
- 安全相关的取舍
- 实现需要偏离已批准的 change，或发现级别定低了

## Skills

位于 `.agents/skills/`。入口是 `workflow`；首次接入用 `onboard`；节点 skill：`brief`、`prd`、`prototype`、`propose`、`clarify`、`design`、`plan`、`test-first`、`apply`、`review`、`accept`、`archive`。客户端不支持 skill 时，直接读取对应的 `SKILL.md` 执行。
