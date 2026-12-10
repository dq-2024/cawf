---
name: plan
description: 任务拆解节点，L2/L3 使用：把 change 拆成每个不超过半天、可以独立验证的任务，写入 tasks.md，确保每条 AC 都被覆盖。
---

# plan：任务拆解

模板：`.workflow/templates/tasks.md`。

1. 读 change.md（L3 加 design.md）和要修改的代码。
2. 按依赖顺序拆任务：通常先数据结构与共享类型，再业务逻辑、接口、界面，最后文档。
3. 每个任务写：一句话目标、覆盖的 AC、验证方式（优先可运行的命令；只能手测的写步骤）。
4. 自查：每条 AC 至少出现在一个任务中；每个任务修改的文件都在 `paths` 内，不在时扩充 `paths` 并在请求批准时说明；没有“完善”“优化”这类无法验证的任务。
5. 在「记录」写一行，交回 `workflow` 请求批准（L2：change + tasks；L3：design + tasks）。
