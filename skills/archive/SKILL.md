---
name: archive
description: 归档节点。L1 审查通过后（随 PR 归档），或 L2/L3 验收通过后使用：把 Spec 变化合并进 specs/<capability>/spec.md，change 目录移入 changes/archive/。
---

# archive：归档

模板：`.workflow/templates/spec.md`。`specs/` 是共享文件，可能有其他 change 刚归档到同一个 spec。

**在哪个分支**：L1 在 change 分支上，归档提交随实现一起进 PR。L2/L3 在 `accept` 所在的 `archive/NNN-<slug>` 分支上（见 `.workflow/flows.md` 第 7 节「合并之后」）。

1. 合并最新 main，基于合并后的 spec 修改；冲突按 flows.md 第 7 节处理。
2. 对「Spec 变化」中的每一条：
   - spec 文件不存在时用模板创建。
   - 新增：追加到「需求」，注明来源 `NNN-ACn`。
   - 修改：替换原条目，更新来源。
   - 删除：删除原条目。
3. 自查：每一条变化都已反映到 spec，spec 中没有残留已删除的需求。更新 spec 头部“最后更新”；PRD 能力清单中该能力的 spec 列改为链接。
4. 执行 `.workflow/cawf archive NNN` 更新状态、追加记录并移动目录。用 `git add -A -- changes/NNN-<slug> changes/archive/NNN-<slug>` 暂存移动，并暂存本次 spec 与 PRD 更新。旧版项目没有 CLI 时，手动更新状态和记录，再用 `git mv` 移动目录。
5. 提交 `docs(specs): 归档 change NNN`，告诉用户 spec 中哪些条目变了。
6. L1：交回 `review` 提交 PR。L2/L3：推送分支，提交 PR（标题 `docs(specs): 验收并归档 change NNN`），告诉用户可以合并。

Spec 变化为“无”时，跳过第 2、3 步。
