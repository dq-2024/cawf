---
name: onboard
description: 项目刚安装工作流、AGENTS.md 还是模板占位符时使用：分析仓库，填写 AGENTS.md 与 workflow.config.json，请用户确认。
---

# onboard：首次接入

## 步骤

1. **读仓库**：README、包管理与构建文件（package.json、pyproject.toml、go.mod、Makefile 等）、CI 配置、目录结构、已有的需求或规格文档、已有的 `CLAUDE.md` / `AGENTS.md` / 其他客户端指引文件。
2. **填 `workflow.config.json`**：
   - `commands`：从仓库里找到的真实 lint、typecheck、test、build 命令；`quick` 选一个一分钟内能跑完的检查（通常是相关测试或类型检查）。找不到的留空并告诉用户。
   - `risk.path_floor`：在默认项之外，按实际目录补充高风险路径（迁移、schema、认证、权限、支付、密钥配置等）。
3. **填 `AGENTS.md`**：项目简介、常用命令、「事实来源」中实际存在的位置、从已有文档中能确认的关键决策。保留「工作流规则」「必须停下来问人」「Skills」三节原样。
4. **合并已有指引**：项目原来就有其他指引文件时，把其中仍然有效的规则并入 AGENTS.md；`CLAUDE.md` 改为只有一行 `@AGENTS.md`。内容互相矛盾时列出来问用户，不要自己选。
5. **已有需求或规格文档**：不移动、不改写。在 AGENTS.md「事实来源」中标注为“历史资料，仅供参考；与 specs/ 冲突时以 specs/ 为准”，并告诉用户：以后每个 change 归档时，会把涉及的能力整理进 `specs/<capability>/spec.md`。
6. **确认**：把改动摘要和找不到的信息列给用户，请用户确认或补充。确认后提交：`chore(workflow): 接入 controlled-agent-workflow [L0]`。

## 不要做

- 不要猜测命令；运行一次确认命令存在且能执行，失败就如实报告。
- 不要删除用户已有的指引文件内容，合并前先展示差异。
