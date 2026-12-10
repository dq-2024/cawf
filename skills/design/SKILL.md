---
name: design
description: 技术设计节点，L3 change 必用：写 design.md，包含方案对比与决策、数据与接口契约、迁移与回滚、安全检查和测试计划。
---

# design：技术设计

模板：`.workflow/templates/design.md`、`.workflow/templates/adr.md`。

## 步骤

1. 读 change.md、相关 spec 和受影响的代码（数据模型、接口定义、权限逻辑）。
2. 写 `changes/NNN-<slug>/design.md`：
   - 至少比较两个方案，写清可逆性；选定方案和不选其他方案的理由。
   - 数据变更附迁移草案，说明是否向前兼容。
   - 接口变更写请求、响应、错误码、权限；破坏性变更写调用方迁移方式。
   - 迁移与回滚：发布顺序、应用回滚与数据回滚分开写。
   - 安全检查逐项写“涉及/不涉及 + 处理方式”。
3. 决策影响整个项目（不只是本 change）时，同时在 `product/adr/` 下新建 ADR。
4. 设计过程中发现 change 的范围或 AC 需要调整，先改 change.md，并告诉用户。
5. 在「进展记录」追加一行，交回 `workflow`。L3 在 design 和 tasks 都写好后，一起请求批准。
