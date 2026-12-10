---
name: archive
description: 归档节点。change 已验收（L2/L3）或 L1 修复改变了 spec 时使用：把 delta spec 合并进 specs/<capability>/spec.md，change 目录移入 changes/archive/。
---

# archive：归档

模板：`.workflow/templates/spec.md`。

## 步骤

1. 对 change 的每个 capability：
   - `specs/<capability>/spec.md` 不存在时，用模板创建。
   - **新增需求**：追加到「需求」节，注明来源 `change NNN-ACn`。
   - **修改需求**：替换原条目内容，更新来源。
   - **删除需求**：删除原条目。
   - 更新头部“最后更新”。
2. 自查：delta 中每一条新增、修改、删除都已反映到 spec；spec 中没有残留被删除的需求。
3. 把 change 状态改为 `archived`，在「进展记录」追加最后一行，然后执行 `git mv changes/NNN-<slug> changes/archive/NNN-<slug>`。
4. 提交：`docs(specs): 归档 change NNN`。
5. 告诉用户归档完成，以及 specs 中哪些条目发生了变化。

## L1 的情况

L1 修复只是让行为回到 spec 描述时，spec 不变：直接把状态改为 `archived` 并移动目录，不改 spec。
