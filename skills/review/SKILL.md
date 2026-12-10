---
name: review
description: 独立审查与提交 PR 节点。L1–L3 的 change 状态为 implemented 后使用：在独立上下文中按 reviewer 角色审查，写 review.md，处理阻塞发现后创建 PR。L0 改动只使用其中的“提交 PR”。
---

# review：独立审查与 PR

## 审查（L1–L3）

按 `.workflow/flows.md` 第 5 节「独立上下文」选择执行方式，执行文件为 `.workflow/roles/reviewer.md`。

已安装 Codex 或 OpenCode 适配器时，将指定 change 交给 `cawf-reviewer` 子 agent，由其独立运行检查并填写审查记录。子 agent 沿用主会话的工作目录，适配器只允许写入该目录所在的 worktree，所以主会话必须在该 change 的 worktree 中启动。不在时请用户到该 worktree 重新打开会话。

审查结果写入 `changes/NNN-<slug>/review.md`（模板 `.workflow/templates/review.md`），L1 只写发现和未验证范围。

有 CLI 时运行 `.workflow/cawf check NNN` 和 `.workflow/cawf trace NNN` 核对结构和 AC 引用，再按 reviewer 角色审查测试是否真正证明了行为。

有阻塞发现时，回到 `apply` 修复，在发现表的“处理”列写 `已修复 <sha>`；不修复需要用户同意并写明理由。实现者只更新“处理”列，不改审查者写的内容。

无阻塞发现后：L1 先执行 `archive`（随 PR 归档），再提交 PR。

## 提交 PR

推送分支，按 `.github/pull_request_template.md` 创建 PR（有 `gh` 时用 `gh pr create`，否则给出创建链接）。有 change 时在「记录」写一行。

告诉用户可以合并。L2/L3 还要告诉用户：合并部署后说“验收 NNN”，进入 `accept`。
