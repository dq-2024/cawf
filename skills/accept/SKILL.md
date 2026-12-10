---
name: accept
description: 验收节点，L2/L3 在合并部署后使用：在目标环境逐条核对 AC，收集自动测试与人工操作的证据写入 acceptance.md，请用户签收。
---

# accept：验收

模板：`.workflow/templates/acceptance.md`。

1. 确认要验收的版本（sha 或 tag）和环境，写入 acceptance.md 头部。
2. 逐条 AC 收集证据：
   - 有自动测试的：找到 `[NNN-ACn]` 用例，记录测试名和 CI 结果。
   - 需要人工的：给用户写出操作步骤与期望结果，请用户执行后回复结果；你能执行的自己执行并记录。
   - 无法验证的：标“未验证”，写原因和计划。
3. 不通过项和新发现的问题列在「发现的问题」；新问题建议另开 change。
4. 按 `.workflow/flows.md` 第 5 节请用户签收：给出通过、不通过、未验证的数量和原因。用户明确确认后，状态改为 `accepted`，在「记录」写“验收通过”并照录原话。
5. 交回 `workflow` 进入归档。
