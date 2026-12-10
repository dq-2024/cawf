---
name: workflow
description: 本项目所有开发请求的入口。用户询问项目现状，或提出新功能、修 bug、改需求、做新产品、继续进行中的工作、验收或归档时使用：了解现状，分类、定级，按级别只执行需要的节点，在关口等待用户确认。
---

# workflow：编排入口

规则：`.workflow/flows.md`。

1. **首次使用**：`AGENTS.md` 仍含 `<项目名>` 占位符，或 `workflow.config.json` 的命令为空时，先执行 `onboard`。
2. **现状**：按 flows.md 第 1 节「会话开始」的要求，执行下方「现状扫描」。
3. **分类**：按 flows.md 第 1 节。纯咨询直接回答，结束。
4. **接手**：请求针对进行中的 change 时，按 flows.md 第 6 节读取状态，从下一个节点继续，跳到第 7 步。
5. **定级**：按 flows.md 第 2 节，并核对可能触及的路径是否命中 `risk.path_floor`。
6. **告知计划**：用两三行告诉用户级别与理由、要经过的节点（flows.md 第 3 节中该级别的 ✓ 与满足条件的 ◇）、第一个关口。用户要求调整级别时照做，降级写明理由。
7. **执行节点**：按 flows.md 第 3 节的顺序调用节点 skill。节点完成时在 change.md「记录」写一行。
8. **关口**：按 flows.md 第 5 节请求批准，等待用户明确同意。
9. **结束**：报告完成的节点、验证结果、未验证范围和下一步。

## 现状扫描

安装了 CLI 时，在项目根目录执行 `.workflow/cawf status --json`。按下方第 4、5 步汇报，并说明返回的 warnings。旧版项目没有 CLI 时，按以下清单手动收集。

1. `git fetch --prune`。记下当前分支、未提交的改动、当前分支落后 main 多少；以最新 main 上的 AGENTS.md、PRD 决策记录和 `product/adr/` 为准。
2. 收集所有未结束的工作：
   - 最新 main 上 `changes/` 中未归档的目录（通常是已合并、待验收的 L2/L3）。
   - 远程 `change/*`、`l0/*`、`archive/*` 分支。分支上的 change.md 用 `git show origin/<分支>:changes/<目录>/change.md` 读取，不切换分支。
   - 每个 change 只读 frontmatter（`level`、`status`、`paths`、`depends_on`）和「记录」的最后一行。
   - 打开的 PR：`gh pr list`；没有 `gh` 时跳过并说明。
3. 产品层：PRD 能力清单中已完成的能力与排在最前的未开始能力；`product/open-questions.md` 中未关闭的阻塞问题。
4. 输出：
   - 用户问现状时，给完整汇总：一张表（编号 | 标题 | 级别 | 状态 | 停在哪个节点 | 等谁 | 分支/PR），表下列出 `paths` 重叠、未满足的 `depends_on`、阻塞问题和产品的下一项。
   - 用户直接要求工作时，只用两三行说明与本请求相关的部分（重叠、依赖、等待用户的关口、当前分支不干净）；没有相关项时说一句“无冲突”，然后继续。
5. 发现记录与实际不符（如 PR 已合并但状态仍是 `in-progress`、`archived` 的目录没有移走、分支上的 change 与 main 上的同号），列出来交给用户决定，不自行修复。

## 不要做

- 不执行该级别不需要的节点。
- 不在一个会话里同时推进多个 change；需要并行时，按 flows.md 第 7 节由不同会话在各自 worktree 中处理。
