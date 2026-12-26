# talrine-platform/.github

Talrine 组织级公开默认配置、社区健康文件、可复用安全/质量工作流与 Starter 模板仓库。

> **三层治理边界**
> - **`talrine-platform/.github`（本仓，Public）**：GitHub 平台原生自动继承的默认配置（Issue/PR 模板、`SECURITY.md`、`CONTRIBUTING.md`、对外 `profile/README.md`、版本化可复用 Workflows `@v1` 与 Starter Templates）。
> - **`talrine-platform/.github-private`（Private）**：仅组织成员可见的内部导航主页、内部治理文档、组织私有 AI 规则与内部耦合工作流。
> - **各业务仓本地 `.github/` 与 `AGENTS.md`**：极薄的 `ci.yml`（调用 `@v1` + 汇总 `verify`）、`dependabot.yml`、`release.yml`、自托管 Runner 配置（`.github/actionlint.yaml`）及按需覆写的模板。

---

## 目录结构

```text
.
├── SECURITY.md                                  # 组织默认安全漏洞与凭据泄露处置政策
├── CONTRIBUTING.md                              # 组织默认贡献与发布边界指南
├── profile/
│   └── README.md                                # 组织公开主页简介
├── templates/
│   ├── dependabot.yml                           # 安全优先 Dependabot 范本（仅安全更新分组）
│   └── release.yml                              # 自动生成 Release Notes 分类范本
├── workflow-templates/
│   ├── talrine-verify-ci.yml                    # Starter：标准 verify 门禁 CI 骨架
│   ├── talrine-verify-ci.properties.json
│   ├── talrine-security-baseline.yml            # Starter：每周定时安全基线骨架
│   └── talrine-security-baseline.properties.json
├── scripts/                                     # 本仓自检脚本（branch / actionlint / secrets / SAST / templates）
└── .github/
    ├── actionlint.yaml                          # 本仓 actionlint 配置
    ├── pull_request_template.md                 # 组织默认 PR 模板
    ├── ISSUE_TEMPLATE/
    │   ├── config.yml                           # 禁用空白 Issue
    │   ├── bug.yml                              # 缺陷或回归
    │   ├── feature.yml                          # 需求 / 技术债 / 运维 / 调研
    │   ├── incident.yml                         # 生产事故（P0）
    │   └── release.yml                          # 生产发布批次（含独立授权边界确认）
    └── workflows/
        ├── ci.yml                               # 本仓自检 verify 门禁
        ├── reusable-pr-hygiene.yml              # 通用 PR 分支名 / 标题 / 工作项引用校验
        ├── reusable-rust-quality.yml            # Rust 质量门禁（fmt / clippy / test / 可选 audit）
        ├── reusable-node-quality.yml            # Node/TS 质量门禁（pnpm & npm 缓存 / 子目录 / 自动读版本）
        ├── reusable-python-quality.yml          # Python 质量门禁（uv 缓存 / ruff / mypy / pytest，历史兼容）
        ├── reusable-security-baseline.yml       # 零 GHAS 确定性安全基线（actionlint / 凭据 / SAST / 依赖审计）
        └── reusable-stack-guard.yml             # 组织唯一技术栈硬门禁（strict 新仓 / legacy 存量防新增）
```

---

## 组织默认继承规则

本仓为 **Public** 仓库，GitHub 会自动将以下文件作为组织内所有未单独覆写仓库（**含公开与私有仓库**）的默认配置：

- `SECURITY.md`、`CONTRIBUTING.md`
- `.github/pull_request_template.md`
- `.github/ISSUE_TEMPLATE/*`
- `workflow-templates/*`（在任意仓库的 **Actions → New workflow → By Talrine** 中直接选用）
- `profile/README.md`（展示在组织公开主页；成员内部主页由私有仓库 `talrine-platform/.github-private` 提供）

---

## 可复用工作流一览（固定 `@v1` 或 40 位 SHA）

所有工作流均遵循 **Talrine 供应链硬化基线**：
- 仅使用官方 `actions/*`，全部固定至 **40 位完整 Commit SHA**（附 `# vN` 注释），零第三方 Marketplace Action。
- 顶层 `permissions: contents: read`，所有 `actions/checkout` 强制 `persist-credentials: false`。
- 所有用户输入与 GitHub 事件上下文均经 `env:` 传入脚本，杜绝 Shell/Expression 注入（`WF002`）。
- 业务仓统一固定 `@v1`（语义化主版本 Tag）或 40 位完整 Commit SHA，避免直接引用 `@main` 导致漂移。
- 全部支持 `runs_on`（默认 `ubuntu-latest`）及 `use_cn_mirrors`（可选国内镜像与 `HTTP/1.1` Git）。

| 工作流 | 适用场景 | 核心能力 |
| --- | --- | --- |
| `reusable-pr-hygiene.yml` | 所有仓库 PR | 分支名 `<type>/<issue>-<slug>` 校验（豁免 `dependabot/*`、`revert-*`）；可选 PR 标题与 `Relates to #` 引用检查 |
| `reusable-rust-quality.yml` | Rust 服务与工具 | 自动识别 `rust-toolchain.toml`、`cargo fmt --check`、`clippy`、`cargo test --workspace --locked`、Cargo 缓存、可选 `cargo audit` |
| `reusable-node-quality.yml` | `pnpm` / `npm` 前端与全栈项目 | 支持子目录 `working_directory`、自动读取 `.node-version` 与 `packageManager`、`pnpm`/`npm` 缓存、按需开关 `typecheck/lint/build/test` |
| `reusable-python-quality.yml` | Python (`uv`) 项目 | `actions/setup-python` + `uv` 缓存 + `ruff` / `mypy` / `pytest`，支持 `working_directory` |
| `reusable-security-baseline.yml` | 所有仓库 PR / 周巡检 | SHA-256 校验 `actionlint 1.7.12`、已跟踪高置信度凭据/私钥扫描、轻量确定性 SAST（`WF/JS/GO/DK`）、可选 `npm`/`pnpm`/`go`/`cargo` 依赖审计 |
| `reusable-stack-guard.yml` | 所有仓库 PR / 主线 | 组织唯一技术栈硬门禁：`strict` 模式强制 Rust + React/Vite/Tailwind/pnpm/Biome + 版本矩阵 + Rust `deny` 红线；`legacy` 模式放行存量但禁止新增非批准栈或混用 lockfile |

### 调用示例（Rust + Next.js 混合仓库）

```yaml
name: CI

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]
  workflow_dispatch:

concurrency:
  group: >-
    ci-${{ github.workflow }}-${{
      github.event_name == 'pull_request'
      && format('pr-{0}', github.event.pull_request.number)
      || (github.ref == 'refs/heads/main'
          && format('main-sha-{0}', github.sha)
          || format('{0}-{1}', github.event_name, github.ref_name))
    }}
  cancel-in-progress: ${{ github.event_name != 'push' }}

permissions:
  contents: read

jobs:
  pr-hygiene:
    if: github.event_name == 'pull_request'
    uses: talrine-platform/.github/.github/workflows/reusable-pr-hygiene.yml@v1

  security:
    uses: talrine-platform/.github/.github/workflows/reusable-security-baseline.yml@v1
    with:
      cargo_audit_dirs: '.'

  rust:
    uses: talrine-platform/.github/.github/workflows/reusable-rust-quality.yml@v1

  web:
    uses: talrine-platform/.github/.github/workflows/reusable-node-quality.yml@v1
    with:
      working_directory: 'apps/web'
      package_manager: 'pnpm'
      typecheck_command: 'pnpm typecheck'
      run_lint: false
      run_tests: false

  verify:
    name: verify
    if: always()
    needs: [pr-hygiene, security, rust, web]
    runs-on: ubuntu-latest
    steps:
      - name: Assert upstream gates succeeded
        env:
          NEEDS_JSON: ${{ toJSON(needs) }}
        run: |
          node <<'EOF'
          const needs = JSON.parse(process.env.NEEDS_JSON || '{}');
          const failures = [];
          for (const [name, meta] of Object.entries(needs)) {
            const res = meta && meta.result;
            if (res === 'success') continue;
            if (name === 'pr-hygiene' && res === 'skipped') continue;
            failures.push(`${name}=${res}`);
          }
          if (failures.length > 0) {
            console.error(`::error::Upstream gates failed: ${failures.join(', ')}`);
            process.exit(1);
          }
          EOF
```

---

## 组织级 `main` 分支治理基线（Org Rulesets）

所有标记自定义属性 `governance=standard` 的活跃仓库由组织级 Ruleset 自动强制以下保护规则：

- 必过状态检查：`verify`（来源 GitHub Actions）
- 仅允许 Pull Request 合并，禁止直接推送 `main`
- 强制线性提交历史（仅 Squash Merge）
- 要求解决全部审查对话
- 禁止强制推送、禁止删除默认分支

---

## 本地自检

修改本仓任意工作流或模板后，提交前执行：

```bash
node scripts/run-actionlint.mjs
node scripts/scan-tracked-secrets.mjs
node scripts/run-sast.mjs
node scripts/validate-templates.mjs
```
