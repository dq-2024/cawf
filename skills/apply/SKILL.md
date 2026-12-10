---
name: apply
description: 实现节点。change 已批准后使用：按 tasks.md（L1 按 change.md 的 AC）测试先行逐项实现，每个任务验证、勾选、记录进展并提交。
---

# apply：实现

角色：`.workflow/roles/implementer.md`。

## 开始前

1. 确认 change 状态为 `approved` 或 `in-progress`，L3 审批记录中有“批准 design”。不满足时停止，交回 `workflow` 请求批准。
2. 确认当前在 `change/NNN-<slug>` 分支上。
3. 状态为 `approved` 时改为 `in-progress`。

## 每个任务

按 implementer 角色执行：失败测试 → 实现 → 快速验证 → 勾选 → 进展记录 → 提交。L1 没有 tasks.md 时，把每条 AC 当作一个任务。

## 遇到以下情况立即停下

- 需要修改 `paths` 以外的文件
- 需要修改 change/design 中没写的表结构、接口或错误码
- 发现级别定低了
- 快速验证失败且原因不在本任务范围内

停下时告诉用户原因和你建议的处理方式（扩充 paths、修改 change、升级、另开 change），等用户决定。

## 完成

所有任务完成后，运行全部验证命令，把结果摘要写入「进展记录」，状态改为 `implemented`，交回 `workflow` 进入审查。
