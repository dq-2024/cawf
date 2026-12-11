---
name: prd
description: 需求分析节点。brief 结论为做之后，或用户要改变产品目标、范围、非功能需求时使用：编写或更新 product/prd.md 与 open-questions.md，维护版本号与决策记录。
---

# prd：需求分析

模板：`.workflow/templates/prd.md`、`.workflow/templates/open-questions.md`。

PRD 只写产品意图：目标与用户、角色、核心流程、能力清单、非功能需求、不做的事、决策记录。能力的具体行为写在 change 中，归档后进入 spec，不在 PRD 里展开。

## 新建

1. 以 `product/brief.md` 为输入写 `product/prd.md`。能力清单中每项能力取一个英文短名，对应将来的 `specs/<capability>/`。
2. 不能确定的点写入 `product/open-questions.md`，标明是否阻塞。一次最多问用户 5 个问题，附上你的建议。
3. 起草期间状态为“草稿”。阻塞问题都有结论、向用户提请批准时改为“待批准”。用户要求修改时恢复“草稿”，明确批准后改为“已批准”，在决策记录中照录原话。
4. 下一步：有界面时建议 `prototype`。
5. **排期**：在能力清单中为每项能力填预估级别和顺序，请用户确认。不建 change、不建分支；用户说开始做某项能力时，交回 `workflow` 从 `propose` 开始。

## 修改

1. 说明改动影响哪些能力、进行中的 change 和已有 spec。
2. 修订已批准的需求时，新版本先标为“草稿”。修改正文，按模板规则提升版本号，沿用新建时的提请批准和记录步骤。
3. 影响到代码的部分拆成 change，交回 `workflow`。

不要自己关闭开放问题，结论必须来自用户。
