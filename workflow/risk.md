# 风险分级

每个改动先定级，再按级别决定要写哪些产物、过哪些关口。定级由 AI 在 `workflow` 编排时提议并告知用户，用户可以要求调整。按改动路径校验级别下限（安装 CLI 后由 `cawf check` 自动执行）：级别只能比下限高，不能低。

## 级别定义

| 级别 | 什么样的改动 | 必需产物 | 人工关口 |
| --- | --- | --- | --- |
| L0 | 文案、样式、注释、文档错字、依赖补丁版本；不改变任何行为 | 无 change；提交 subject 带 `[L0]` | 合并 PR |
| L1 | 已有 spec 范围内的 bug 修复或小调整；不新增能力，不改契约 | `change.md`（一页） | 合并 PR |
| L2 | 新功能、行为变化、新页面、新接口（不破坏已有契约） | `change.md`（含 delta spec、AC）+ `tasks.md` | 批准 change、合并 PR、验收 |
| L3 | 表结构与迁移、破坏性接口或错误码变更、认证与权限、多租户隔离、支付、数据删除、密钥与安全配置 | L2 全部 + `design.md` | 批准 change、批准 design、合并 PR、验收 |

## 判断规则

按顺序判断，命中即停：

1. 改动涉及上表 L3 列出的任一类别 → L3。
2. 改动新增能力或改变用户可感知的行为 → L2。
3. 改动修复已有 spec 描述的行为与实际不符 → L1。
4. 改动不改变任何运行时行为 → L0。
5. 无法判断 → 按高一级处理，并在 change 里写明理由。

一个 change 里混有不同级别的部分，按最高级别处理；如果其中低级别部分可以独立交付，优先拆成多个 change。

## 级别下限（路径映射）

项目在 `workflow.config.json` 的 `risk.path_floor` 中配置路径与最低级别，例如：

```json
"risk": {
  "path_floor": [
    { "glob": "**/migrations/**", "level": "L3" },
    { "glob": "**/schema.sql", "level": "L3" },
    { "glob": "**/auth/**", "level": "L3" },
    { "glob": ".github/workflows/**", "level": "L2" }
  ],
  "l0_allow": ["**/*.md", "docs/**", "**/*.css"]
}
```

- `l0_allow`：无需 change 即可修改的路径。同一文件同时命中 `path_floor` 与 `l0_allow` 时，`path_floor` 优先（例如 `AGENTS.md` 是 markdown，但改它会改变规则，下限为 L2）。
- 不在白名单内的文件修改，必须有一个状态为 `approved` 或 `in-progress` 的 change 覆盖，且文件在该 change 的 `paths` 内。
- 不在任何 `path_floor` 里的文件，下限为 L1。
- 工作流自身的控制文件（`AGENTS.md`、CI 配置、git hooks、客户端 hook 配置、`workflow.config.json`）默认不低于 L2，防止在没有批准的情况下关掉关口。

## 升级与降级

- 实现中发现级别定低了：停下，在 change 里记录原因，提升级别，补齐缺少的产物，重新走人工批准。
- 降级只能由人决定，并在 change 的审批记录里写明理由。
