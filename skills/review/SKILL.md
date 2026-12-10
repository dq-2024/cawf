---
name: review
description: 独立审查与提交 PR 节点。change 状态为 implemented 后使用（L0 只提交 PR）：在独立上下文中按 reviewer 角色审查，写 review.md，处理阻塞发现后创建 PR。
---

# review：独立审查与 PR

## 审查（L1–L3）

按客户端能力，选第一个可用的方式获得独立上下文：

1. 支持子 agent：用 `.workflow/roles/reviewer.md` 启动子 agent，传入 change 编号和工作目录。
2. 不支持：告诉用户开一个新会话（建议换一个模型），说“按 reviewer 角色审查 change NNN”。
3. 用户要求在当前会话审查：可以，但在 review.md 的“审查者”一栏注明“同一会话，非独立”。

审查结果写入 `changes/NNN-<slug>/review.md`（模板 `.workflow/templates/review.md`），L1 只写发现和未验证范围。

有阻塞发现时，回到 `apply` 修复，在发现表的“处理”列写 `已修复 <sha>`；不修复需要用户同意并写明理由。实现者只更新“处理”列，不改审查者写的内容。

## 提交 PR

无未处理的阻塞发现后：推送分支，按 `.github/pull_request_template.md` 创建 PR（有 `gh` 时用 `gh pr create`，否则给出创建链接）。在「记录」写一行。L0/L1 告诉用户可以合并；L2/L3 合并部署后进入 `accept`。
