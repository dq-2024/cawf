---
id: "NNN"
slug: short-english-slug
level: L2            # L1 | L2 | L3，规则见 .workflow/flows.md 第 2 节
status: draft        # draft | approved | in-progress | implemented | accepted | archived | rejected | abandoned
capabilities: []     # 影响的 specs/<capability>，如 [auth, billing]
paths: []            # 允许修改的文件 glob（含测试），如 ["src/auth/**", "tests/auth/**"]
depends_on: []       # 与其他进行中 change 有重叠时写明依赖的编号，如 ["011"]
---

# NNN — 变更标题

## 级别理由

一句话。

## 背景

为什么要改。L1 写问题现象与复现步骤。

## 范围

**做**：

**不做**：

## Spec 变化

相对 `specs/<capability>/spec.md` 的变化，每条标明动作。L1 若不改变 spec，写“无”。

- 新增 `<capability>`：<需求名> — 可测试的陈述句
- 修改 `<capability>`：<现有需求名> — 修改后的完整陈述
- 删除 `<capability>`：<现有需求名> — 删除理由

## 验收标准

编号在本 change 内唯一；测试标题带 `[NNN-ACn]`。

- **AC1**：Given …，When …，Then …

## 澄清记录

| # | 问题 | 结论 | 阻塞 |
| --- | --- | --- | --- |

阻塞且结论待定的问题存在时，不能请求批准。

## 风险与回滚

## 记录

只记用户批准（照录原话）和节点切换；规则见 `.workflow/flows.md` 第 5 节。

| 时间 | 事件 | 内容 | 客户端/模型 |
| --- | --- | --- | --- |
