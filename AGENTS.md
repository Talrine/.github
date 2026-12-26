# AGENTS.md — talrine-platform/.github

本仓库是 `talrine-platform` 组织的公开默认配置底座：社区健康文件、Issue/PR 表单模板、版本化可复用 Workflows（`@v1`）与技术栈/SAST 确定性校验脚本。

## 约束

- **公开可见**：严禁写入任何内部主机地址、私有项目细节、密钥或未公开业务架构；内部治理请放 `talrine-platform/.github-private`。
- **版本冻结**：所有外部 Action 必须使用完整 40 位 Commit SHA 固定；修改可复用 workflow 后须过本地 `node scripts/run-sast.mjs` 与 `node scripts/validate-templates.mjs`，合入后按 SemVer 发布 tag 并更新 `v1`。
- **分支与合流**：使用 `<type>/<issue>-<slug>` 分支，PR-only、Squash 合并、必过 `verify`。
