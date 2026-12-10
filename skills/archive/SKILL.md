---
name: archive
description: 归档节点。change 已验收（L2/L3），或 L1 已合并时使用：把 Spec 变化合并进 specs/<capability>/spec.md，change 目录移入 changes/archive/。
---

# archive：归档

模板：`.workflow/templates/spec.md`。`specs/` 是共享文件，可能有其他 change 刚归档到同一个 spec。

1. 在 change 分支上合并最新 main，基于合并后的 spec 修改；冲突按 `.workflow/flows.md` 第 7 节处理。
2. 对「Spec 变化」中的每一条：
   - spec 文件不存在时用模板创建。
   - 新增：追加到「需求」，注明来源 `NNN-ACn`。
   - 修改：替换原条目，更新来源。
   - 删除：删除原条目。
3. 自查：每一条变化都已反映到 spec，spec 中没有残留已删除的需求。更新 spec 头部“最后更新”；PRD 能力清单中该能力的 spec 列改为链接。
4. 状态改为 `archived`，在「记录」写最后一行，执行 `git mv changes/NNN-<slug> changes/archive/NNN-<slug>`。
5. 提交 `docs(specs): 归档 change NNN`，告诉用户 spec 中哪些条目变了。

Spec 变化为“无”时，跳过第 1–3 步，只执行第 4、5 步。
