---
name: propose
description: 写 change 节点。L1–L3 改动开始前使用：分配编号，创建 changes/NNN-<slug>/change.md，写清级别理由、范围、delta spec、验收标准和允许修改的 paths。
---

# propose：变更提议

模板：`.workflow/templates/change.md`。

## 步骤

1. **编号**：扫描 `changes/` 和 `changes/archive/` 下已有的 `NNN-*` 目录，取最大编号 + 1，三位补零。slug 用英文短横线小写。
2. **建分支**：在 git 仓库中，从最新 main 创建 `change/NNN-<slug>`；工作区有未提交改动时先问用户。
3. **读上下文**：相关的 `specs/<capability>/spec.md`、PRD 章节、要修改的代码。
4. **写 change.md**：
   - frontmatter：`id`、`slug`、`level`、`status: draft`、`capabilities`、`paths`（实现和测试需要修改的文件 glob，尽量窄）。
   - 级别理由：对照 risk.md 的判断规则写一句。
   - L1：背景写问题现象与复现步骤；delta spec 通常写“无”；AC 写修复后的期望行为与回归测试。
   - L2/L3：完整填写范围（做/不做）、delta spec（新增/修改/删除需求）、AC（Given/When/Then）。
   - 风险与回滚。
5. **自查**：每条 AC 可以被测试或人工操作证明；「不做」不为空；`paths` 不包含与本 change 无关的目录。
6. 在「进展记录」追加一行，交回 `workflow`，进入下一个节点（澄清、设计、拆任务或请求批准）。

## 篇幅

L1 控制在一屏左右。L2/L3 只写和本次改动相关的内容，不复制 spec 已有的描述。
