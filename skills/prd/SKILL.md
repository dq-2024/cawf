---
name: prd
description: 需求分析节点。brief 结论为做之后，或用户要求修改需求基线时使用：编写或更新 product/prd.md 与 open-questions.md，维护版本号与决策记录。
---

# prd：需求分析

角色：`.workflow/roles/analyst.md`。模板：`.workflow/templates/prd.md`、`.workflow/templates/open-questions.md`。

## 新建

1. 以 `product/brief.md` 为输入，按模板写 `product/prd.md`。功能需求按能力分节，每节标注 `capability`，名称用英文短词，将来对应 `specs/<capability>/`。
2. 需求写成可测试的陈述句；不能确定的点写入 `product/open-questions.md`，标注是否阻塞。
3. 关口：阻塞问题全部关闭后，请用户批准需求基线；批准后把 PRD 状态改为“已批准”，在 §1.1 决策记录中写一行。
4. 下一步：有界面时建议 `prototype`；否则按能力拆成若干 change（见 `.workflow/flows.md` 第 3 节“拆分”）。

## 修改已批准的 PRD

1. 先说明改动影响哪些能力、哪些已有 change 或 spec。
2. 修改正文，按模板中的版本规则提升版本号，在 §1.1 记录决策与用户原话。
3. 影响到代码的部分，拆成 change，交回 `workflow` 编排。

## 不要做

- 不要把口头需求直接交给实现；先写进 PRD 或 change。
- 不要自己关闭开放问题；结论必须来自用户。
