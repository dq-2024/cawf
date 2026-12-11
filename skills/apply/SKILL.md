---
name: apply
description: 实现节点。change 已批准后使用：按 tasks.md（L1 按 change 的 AC）测试先行逐项实现，每个任务验证、勾选并提交；完成后状态改为 implemented。
---

# apply：实现

## 开始前

1. 状态为 `approved` 或 `in-progress`；L3 的「记录」中有“批准 design”。不满足时停止，交回 `workflow`。
2. 在 `change/NNN-<slug>` 分支（或其 worktree）上工作。
3. 读 change.md、tasks.md、相关 spec；L3 还要读 design.md，以及 `test-first` 已写好的测试。
4. 状态为 `approved` 时改为 `in-progress`。
5. 有 CLI 时，编辑前用 `.workflow/cawf gate <仓库相对路径>` 核对权限，快速验证和全量验证分别执行 `.workflow/cawf verify --quick`、`.workflow/cawf verify`。

## 每个任务

L1 没有 tasks.md 时，把每条 AC 当作一个任务。

1. **先写失败的测试**，标题以 `[NNN-ACn]` 开头。L3 已有独立测试时，直接让它们通过，不修改这些测试的断言；确实写错了，停下告诉用户。
2. **测试要验证行为**：调用被测代码并断言结果，不要读取源码文本做字符串匹配。时间、随机数、外部服务用可控的替身，固定测试数据。
3. **实现到通过**：不削弱断言，不跳过测试。
4. **快速验证**：运行 `workflow.config.json` 中的 `quick` 命令。
5. **勾选并提交**：在 tasks.md 勾选任务，提交 `feat(<scope>): <中文描述> (NNN)`。

## 停下问用户

遇到 AGENTS.md「必须停下来问人」中的情形时，按 flows.md 第 5 节登记暂停，说明原因并给出建议（扩充 `paths`、修改 change、升级、另开 change）。用户做出决定后，先写进 change.md（修改范围或 `paths`，并在「记录」中照录用户原话）。所需审批齐备、可以继续时登记恢复。

## 完成

1. 合并最新 main。冲突涉及共享文件或其他 change 的改动时，按 `.workflow/flows.md` 第 7 节处理，不直接覆盖对方内容。
2. 运行全部验证命令。
3. 状态改为 `implemented`，在「记录」写一行（含验证结果摘要），交回 `workflow` 进入审查。
