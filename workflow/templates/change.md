---
id: "NNN"
slug: short-english-slug
level: L2            # L1 | L2 | L3，判断规则见 .workflow/risk.md
status: draft        # draft | approved | in-progress | implemented | accepted | archived | rejected | abandoned
capabilities: []     # 影响的 specs/<capability>，如 [auth, billing]
paths: []            # 本 change 允许修改的源码路径 glob，如 ["src/auth/**", "tests/auth/**"]
---

# NNN — 变更标题

## 级别理由

一句话说明为什么是这个级别（对照 risk.md 的判断规则）。

## 背景

为什么要改；L1 写问题现象与复现步骤。

## 范围

**做**：

**不做**：

## Delta spec

只写相对 `specs/<capability>/spec.md` 的变化。L1 若不改变 spec，写“无，行为回到 spec 现有描述”。

### 新增需求

#### 需求：<名称>（capability: <capability>）

可测试的陈述句。

### 修改需求

#### 需求：<现有需求名称>（capability: <capability>）

修改后的完整陈述；原文见 spec，此处说明改了什么。

### 删除需求

#### 需求：<现有需求名称>（capability: <capability>）

删除理由。

## 验收标准

每条 AC 一行，编号在本 change 内唯一。测试标题须带 `[NNN-ACn]` 前缀。

- **AC1**：Given …，When …，Then …
- **AC2**：Given …，When …，Then …

## 澄清记录

| # | 问题 | 结论 | 阻塞 |
| --- | --- | --- | --- |
| Q1 | | 待定 | 是 |

阻塞列为“是”且结论为“待定”的问题存在时，不能批准。

## 风险与回滚

可能影响的现有功能、数据风险、回滚方式。

## 审批记录

只在用户明确同意后追加，原话照录。规则见 `.workflow/flows.md` 第 4 节。

| 时间 | 动作 | 用户原话 | 客户端/模型 |
| --- | --- | --- | --- |

## 进展记录

每完成一个节点追加一行，供任何客户端的新会话接续。

| 时间 | 节点 | 结果 | 下一步 |
| --- | --- | --- | --- |
