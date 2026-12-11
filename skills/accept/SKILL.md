---
name: accept
description: 验收节点，L2/L3 在合并部署后使用：在目标环境逐条核对 AC，收集自动测试与人工操作的证据写入 acceptance.md，请用户签收。
---

# accept：验收

模板：`.workflow/templates/acceptance.md`。

1. `git fetch`，确认 change 的 PR 已合并，从最新 main 创建 `archive/NNN-<slug>` 分支（见 `.workflow/flows.md` 第 7 节「合并之后」）。确认要验收的版本（sha 或 tag）和环境，写入 acceptance.md 头部。
2. 逐条 AC 收集证据：
   - 有自动测试的：找到 `[NNN-ACn]` 用例，记录测试名和 CI 结果。
   - 需要用户手测时，在对应 AC 的证据列写操作步骤与期望结果，结论填 `待手测`。收到实际结果后更新同一行；你能执行的自己执行并记录。
   - 无法验证的：标“未验证”，写原因和计划。
3. 不通过项和新发现的问题列在「发现的问题」；新问题建议另开 change。
4. 按 `.workflow/flows.md` 第 5 节请用户签收。没有失败项、仍有 `未验证（原因）` 项且已记录证据与补验计划时，如提请有条件签收，在 change.md 登记 `请求有条件签收`，写明条件；撤回时记 `撤回签收`。用户明确确认后，状态改为 `accepted`，在「记录」写“验收通过”并照录原话。
5. 提交 acceptance.md 与状态变更，在同一分支上执行 `archive`。不通过时不归档：提交验收记录并提 PR，状态保持 `implemented`；修复另开 change（在 `depends_on` 中写本 change），修复验收后再回来验收本 change。

在原 change 每个失败 AC 的「修复变更」列填写对应编号（如 `014`），尚未分配时留空。修复交付后，用目标环境重新验证并更新原 AC 的证据与结论，保留修复编号以便追溯。
