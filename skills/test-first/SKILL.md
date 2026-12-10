---
name: test-first
description: 独立测试节点，L3 在 design 与 tasks 批准后、实现之前使用：由没有参与实现的独立上下文，只依据 change、design 和验收标准编写测试，再交给 apply 实现。
---

# test-first：独立测试

目的：测试和实现出自不同的上下文，避免两者带着同一个误解。

执行方式按 `.workflow/flows.md` 第 5 节「独立上下文」选择；新会话时请用户说“按 test-first 为 change NNN 写测试”。

已安装 Codex 或 OpenCode 适配器时，由主会话向 `cawf-test-first` 子 agent 提供编号和本文件路径。设计与任务获准后再派发。子 agent 沿用主会话的工作目录，适配器只允许写入该目录所在的 worktree，所以主会话必须在该 change 的 worktree 中启动。不在时请用户到该 worktree 重新打开会话。

## 执行者只读这些

change.md（范围、Spec 变化、验收标准）、design.md（契约、数据变更、安全检查）、相关 spec、现有测试的结构与工具。不要先读将要修改的实现代码，只看需要调用的接口签名。

## 步骤

1. 每条 AC 至少一个测试，标题以 `[NNN-ACn]` 开头；design 安全检查中标为“涉及”的项，补充对应的反例测试（越权、跨租户、重复提交、并发、非法输入）。
2. 测试调用被测代码并断言结果，不读取源码文本；时间、随机数、外部服务用可控的替身。
3. 运行测试，确认它们因为功能尚未实现而失败，而不是因为语法或环境错误。
4. 只修改 `paths` 内、且匹配 `workflow.config.json` 中 `test_globs` 的测试文件，不修改源码。
5. 提交 `test(<scope>): 独立编写验收测试 (NNN)`，在「记录」写一行：测试文件、覆盖的 AC、无法自动化的 AC 及原因。

完成后交回 `workflow`，进入 `apply`。
