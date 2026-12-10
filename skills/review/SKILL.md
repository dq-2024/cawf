---
name: review
description: 独立审查节点。change 状态为 implemented 后使用：在独立上下文中按 reviewer 角色审查 diff，写 review.md，处理阻塞发现后提交 PR。
---

# review：独立审查

角色：`.workflow/roles/reviewer.md`。模板：`.workflow/templates/review.md`。

## 如何获得独立上下文

按客户端能力，从上到下选第一个可用的：

1. 客户端支持子 agent：用 reviewer 角色启动一个子 agent，只传 change 编号，让它自己读文件、跑验证。
2. 不支持子 agent：告诉用户开一个新会话（建议换一个模型），在新会话中说“按 reviewer 角色审查 change NNN”。
3. 用户要求在当前会话审查：可以执行，但在 review.md 的“审查者”一栏写明“同一会话，非独立”。

## 审查后

1. 审查结果写入 `changes/NNN-<slug>/review.md`。L1 只需写发现和未验证范围。
2. 有阻塞发现时：回到 `apply` 修复，每个修复提交后在发现表中写 `已修复 <sha>`；不修复的需要用户同意并写明理由。
3. 无未处理的阻塞发现时：推送分支，用 `.github/pull_request_template.md` 创建 PR（有 `gh` 时用 `gh pr create`，否则给出创建链接）。
4. 在「进展记录」追加一行。L0/L1 告诉用户可以合并；L2/L3 合并部署后进入 `accept`。

## 不要做

- 实现者不要修改 review.md 中审查者写的发现内容，只更新“处理”列。
