---
name: design
description: 技术设计节点，L3 在 change 批准后使用：写 design.md，包含方案对比与决策、数据与接口契约、迁移与回滚、安全检查和测试计划。
---

# design：技术设计

模板：`.workflow/templates/design.md`、`.workflow/templates/adr.md`。

1. 读 change.md、相关 spec 和受影响的代码（数据模型、接口定义、权限逻辑）。
2. 写 `changes/NNN-<slug>/design.md`：
   - 至少比较两个方案，写清可逆性、选择理由和不选其他方案的理由。
   - 数据变更附迁移草案，说明是否向前兼容。
   - 接口变更写请求、响应、错误码、权限；破坏性变更写调用方迁移方式。
   - 迁移与回滚：发布顺序；应用回滚与数据回滚分开写。
   - 安全检查逐项写“涉及/不涉及 + 处理方式”。`test-first` 会据此编写反例测试。
3. 决策影响整个项目时，同时在 `product/adr/` 新建 ADR。
4. 设计中发现 change 的范围或 AC 需要调整，先改 change.md 并告诉用户。
5. 在「记录」写一行，交回 `workflow` 进入 `plan`。design 和 tasks 写完后一起请求批准。
