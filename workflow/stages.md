# 阶段与关口

本文件描述每个节点的产物和检查项。某个请求要经过哪些节点，由 [flows.md](./flows.md) 按级别决定，不是每个改动都走全部节点。

**工具约定**：下文的“验证”指运行 `workflow.config.json` 中配置的命令（`quick` 用于单个任务，其余用于完成前）；安装 `cawf` CLI 后，等价于 `cawf verify [--quick]`。“结构检查”在安装 CLI 后由 `cawf check` 自动执行，未安装时由 AI 按本文检查项自查。

阶段之间只通过仓库里的文件传递信息。任何客户端、任何新会话，读文件就能接着做，不依赖聊天记录。

阶段 1–3 只在新产品或新的大模块时走；日常迭代从阶段 4 开始。各级别要走哪些阶段，见 [risk.md](./risk.md)。

## 1. 产品分析（skill: `brief`）

- 产物：`product/brief.md`（模板 `templates/brief.md`）
- 内容：要解决的问题、目标用户、成功指标、不做什么、做不做的结论
- 关口：人决定做或不做。结论为“不做”时归档 brief，不进入下一阶段

## 2. 需求分析（skill: `prd`）

- 产物：`product/prd.md`、`product/open-questions.md`
- 关口：PRD 头部版本号已更新；阻塞级开放问题已关闭；人批准需求基线
- 规则：口头需求不直接进代码，先写进 PRD 或 change

## 3. 原型（skill: `prototype`）

- 产物：`prototype/` 下可点击原型 + `prototype/pages.md`（每个页面对应的 PRD 章节）
- 关口：人确认交互。有界面的 L2/L3 change 应引用原型页面

## 4. 变更提议（skill: `propose`）

- 产物：`changes/NNN-<slug>/change.md`（模板 `templates/change.md`）
- 内容：级别与理由、背景、范围与不做、delta spec、验收标准
- 关口（自动）：模板必填节齐全；级别不低于路径下限

## 5. 澄清（skill: `clarify`）

- 做法：AI 列出歧义点并逐个提问，答案写入 change 的「澄清记录」节
- 关口（自动）：没有标记为阻塞的未决问题
- 关口（人）：用户在对话中明确批准后，AI 将状态改为 `approved` 并记录审批（规则见 flows.md 第 4 节）

## 6. 技术设计（skill: `design`，仅 L3）

- 产物：`changes/NNN-<slug>/design.md`（模板 `templates/design.md`）
- 内容：方案对比与决策（ADR）、数据与接口契约、迁移与回滚、安全检查
- 关口（人）：用户明确批准 design 后，AI 在审批记录中写入“批准 design”

## 7. 任务拆解（skill: `plan`，L2/L3）

- 产物：`changes/NNN-<slug>/tasks.md`（模板 `templates/tasks.md`）
- 规则：每个任务不超过半天，有一句话目标、关联的 AC、验证方式
- 关口（自动）：每条 AC 至少被一个任务覆盖

## 8. 实现（skill: `apply`）

- 规则：先写失败的测试，再实现；不得为通过测试而削弱断言；每完成一个任务提交一次
- 测试命名：测试标题包含 AC 编号，如 `[012-AC2] 密码错误超过 5 次时锁定账号`，用于把 AC 追踪到测试
- 关口（自动）：无已批准 change 覆盖的源码修改被拦截；任务完成时运行快速验证
- 偏离：实现需要偏离已批准的 change 时停下，先改 change 并重新批准

## 9. 审查（skill: `review`）

- 执行者：reviewer 角色，在独立上下文中运行，只读 diff、change、相关 spec、测试输出
- 产物：`changes/NNN-<slug>/review.md`（模板 `templates/review.md`）
- 关口（自动）：没有未处理的阻塞发现
- 关口（人）：合并 PR

## 10. 持续集成

- CI 运行：结构检查与全量验证
- 部署 job 依赖同一提交的 CI 通过
- 分支保护：main 只能通过 PR 合并，必需检查通过

## 11. 验收（skill: `accept`，L2/L3）

- 产物：`changes/NNN-<slug>/acceptance.md`（模板 `templates/acceptance.md`）
- 内容：每条 AC 的证据（测试名、截图、操作记录）、验收环境与版本、未验证范围
- 关口（自动）：每条 AC 都有证据或明确标注“未验证 + 原因”
- 关口（人）：签收，change 状态 `implemented → accepted`

## 12. 归档（skill: `archive`）

- 动作：把 change 的 delta spec 合并进 `specs/<capability>/spec.md`，change 目录移入 `changes/archive/`
- 关口（自动）：合并后 specs 中不存在已被删除的需求，所有新增需求都已写入

## change 状态

```
draft → approved → in-progress → implemented → accepted → archived
                                           ↘ rejected / abandoned
```

- L3 在 `approved` 之后、`in-progress` 之前还需要 design 批准，记录在审批表中
- `approved`、`accepted` 和降级，只能在用户明确同意后由 AI 写入，并照录用户原话
- `rejected`、`abandoned` 必须写明原因

## AI 必须停下来问人的情形

- 修改公共契约：表结构、接口、错误码
- 删除数据或不可逆操作
- 需求有两种以上合理解读
- 安全相关的取舍
- 实现需要偏离已批准的 change
- 需要提升风险级别
