---
name: propose
description: 写 change 节点。L1–L3 改动开始前使用：分配编号、建分支，创建 changes/NNN-<slug>/change.md，写清范围、spec 变化、验收标准和 paths，检查与其他进行中 change 的重叠。
---

# propose：写 change

模板：`.workflow/templates/change.md`。编号、分支、重叠规则见 `.workflow/flows.md` 第 7 节。

1. **编号与分支**：运行 `.workflow/cawf new <slug> --level <级别>` 创建分支和草稿，并行工作加 `--worktree <目录>`。旧版项目按 flows.md 第 7 节手动分配编号和创建分支。slug 用英文小写短横线，工作区有未提交改动时先问用户。
2. **读上下文**：相关 spec、PRD、决策记录与 ADR、要修改的代码。
3. **写 change.md**：
   - frontmatter：`level`、`status: draft`、`capabilities`、`paths`（实现和测试需要修改的文件，尽量窄）。
   - L1：背景写现象与复现步骤；Spec 变化通常写“无”；AC 写修复后的期望行为。
   - L2/L3：写全范围（做/不做）、Spec 变化、AC（Given/When/Then）、风险与回滚。
   - 只写与本次改动相关的内容，不复制 spec 已有的描述。L1 控制在一屏左右。
4. **自查**：每条 AC 能被测试或人工操作证明；「不做」不为空；`paths` 不含无关目录。
5. **重叠检查**：与其他进行中 change 的 `paths`、`capabilities` 比较，有重叠时按 flows.md 第 7 节请用户决定。
6. **占号**：提交 change.md 并推送分支。在「记录」写一行，交回 `workflow`。

产品流程中，PRD 能力清单只排期、不建 change；开始做某项能力时才执行本 skill。
