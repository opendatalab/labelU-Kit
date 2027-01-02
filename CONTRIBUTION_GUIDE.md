[English](./CONTRIBUTION_GUIDE_en-US.md) | 简体中文

# Contribution Guide

labelU-Kit 是 [LabelU](https://github.com/opendatalab/labelU) 的核心前端标注组件库 Monorepo，包含 10 个公开发布的 `@labelu/*` 标注 SDK（`packages/*`）以及交互式在线 Playground（`apps/website`，在线地址：[https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/)）。这个项目是 [OpenDataLab](https://opendatalab.com/) 开源项目之一，欢迎所有人参与贡献。

> **架构迁移提示**：完整的 LabelU Web 应用（原 `apps/frontend`）已保留完整 Git 历史迁移至 [`opendatalab/labelU/tree/main/frontend`](https://github.com/opendatalab/labelU/tree/main/frontend)。针对 Web 应用的功能、Bug 或页面文案修改，请直接向 [`opendatalab/labelU`](https://github.com/opendatalab/labelU) 提交 Issue / PR。

## 1. 本地开发指南

### 环境要求

- **Node.js 24**（与 CI 及 npm OIDC 发版环境一致）
- **pnpm 9**（工作区包管理器）

> 说明：仓库 `.npmrc` 已配置 `link-workspace-packages=true`，确保 pnpm 9 在工作区内优先链接本地 `packages/*` 源码；`pnpm-lock.yaml` 处于 `.gitignore` 中不纳入版本控制。

### 常用命令

```bash
# 克隆仓库（默认主分支为 release）
git clone https://github.com/opendatalab/labelU-Kit.git
cd labelU-Kit

# 安装工作区全部依赖
pnpm install

# 按依赖顺序构建全部 10 个 SDK 包（packages/*）
pnpm run build

# 启动 Playground 本地开发服务器（默认 http://localhost:3000/labelU-Kit/）
pnpm --filter @labelu/website start

# 构建生产版 Playground（输出至 apps/website/dist）
pnpm run build:website

# 本地验证 PR 预览子路径构建（与 pr-preview-build.yml 一致）
VITE_BASE_URL=/labelU-Kit/pr-preview/pr-test/ \
  pnpm --filter @labelu/website exec vite build --base="$VITE_BASE_URL"

# 代码规范检查与清理
pnpm run lint:packages
pnpm run lint:style
pnpm run clean
```

> 由于 `apps/website` 启用了 [vite-plugin-ts-mono-alias](https://www.npmjs.com/package/vite-plugin-ts-mono-alias) 且通过 `workspace:*` 依赖所有 SDK 包，启动 Playground 后可直接实时联调 `packages/*/src` 下的组件源码。

### i18n 职责边界

- **`packages/i18n`（`@labelu/i18n`）**：仅维护 `@labelu/*` 标注 SDK 内部共享的国际化词条（工具栏、属性面板、通用交互提示等）。
- **LabelU Web 应用文案**：维护在 [`opendatalab/labelU/frontend/src/locales/{en-US,zh-CN}.json`](https://github.com/opendatalab/labelU/tree/main/frontend/src/locales)，应用启动时通过 `i18n.addResourceBundle(..., true, true)` 合并注册到 `@labelu/i18n` 实例。因此，**修改 Web 应用页面文案无需改动本仓库或发布 `@labelu/i18n`**。

## 2. 目录结构与整体架构

```text
labelU-Kit/
├── packages/
│   ├── interface/             # @labelu/interface — 基础 TS 类型定义
│   ├── i18n/                  # @labelu/i18n — SDK 共享语言包
│   ├── formatter/             # @labelu/formatter — 数据格式化工具
│   ├── image/                 # @labelu/image — 图片标注核心引擎
│   ├── components-react/      # @labelu/components-react — 共享 React 基础组件
│   ├── image-annotator-react/ # @labelu/image-annotator-react — 图片标注套件
│   ├── audio-react/           # @labelu/audio-react — 音频标注基础组件
│   ├── audio-annotator-react/ # @labelu/audio-annotator-react — 音频标注套件
│   ├── video-react/           # @labelu/video-react — 视频标注基础组件
│   └── video-annotator-react/ # @labelu/video-annotator-react — 视频标注套件
├── apps/
│   └── website/               # @labelu/website — 在线 Playground（private）
├── .changeset/                # Changesets 配置（baseBranch: release）
└── .github/workflows/         # GitHub Actions 流水线
```

![Architecture](./images/architecture.svg)

> 注：架构图顶层的 `frontend` 应用层已独立迁移至 `opendatalab/labelU/frontend`，本仓库负责其下方的全部 SDK 层与 Playground（`apps/website`）。

### 包协作关系

- `packages/*` 是面向外部集成与 `opendatalab/labelU` Web 应用复用的 10 个 `@labelu/*` 公开包；
- `apps/website` 是标注套件的在线 Playground（私有包，不发布到 npm）；
- `@labelu/audio-annotator-react` 与 `@labelu/video-annotator-react` 共享大部分交互逻辑；
- 通用 UI 组件集中在 `@labelu/components-react` 中实现。

### `@labelu/image` 核心概念

在阅读 `@labelu/image` 代码之前，建议安装 [classdiagram-ts](https://marketplace.visualstudio.com/items?itemName=AlexShen.classdiagram-ts) 插件查看类图结构。核心抽象如下：

- 基础要素：`Renderer`（渲染器）、`Axis`（坐标系）、`Shape`（图形）、`Event`（事件）
- 绘制生命周期：`Tool`（画笔工具）、`Sketch`（绘制中的草图）、`Drawing`（定稿图形）、`Draft`（选中后的编辑草稿状态）

![Image](./images/image-state.svg)

理解上述概念后再阅读 [packages/image/src](./packages/image/src) 会更加顺畅。

## 3. 分支模型与提交规范

### 分支说明

- **`release`**：仓库默认且唯一主分支（历史 `main` 分支已退役）。所有日常开发 PR 均直接以 `release` 为目标分支。
- **`gh-pages`**：GitHub Pages 静态部署分支，托管正式 Playground 与 `pr-preview/pr-<number>/` 预览站点。
- **`online`（过渡期保留）**：历史线上版流水线（`.github/workflows/release-online.yml`）暂时保留以确保零停机过渡；待 `opendatalab/labelU` 仓库完成 `online` 流水线与 Secrets 迁移验证后再行清理。

### Commitlint 提交规范

本项目通过 [commitlint](./.commitlintrc) + husky 校验提交信息格式：`<type>(<scope>): <subject>`。

- 常用 `type`：`feat`、`update`、`fix`、`refactor`、`optimize`、`style`、`docs`、`chore`、`test`、`perf`、`revert`
- 常用 `scope`：`workspace`、`website`、`i18n`、`components`、`image`、`formatter`、`utils`、`annotation`、`interface`、`components-react`、`image-annotator-react`、`audio-react`、`audio-annotator-react`、`video-react`、`video-annotator-react`（可使用 `pnpm run commit` 交互式生成）

## 4. PR 预览环境（GitHub Pages）

PR 预览通过两阶段安全流水线（`pr-preview-build.yml` + `pr-preview-deploy.yml`，严格零 `pull_request_target`）实现：

- **同仓库 PR**：打开或更新 PR 时自动构建并部署到 `https://opendatalab.github.io/labelU-Kit/pr-preview/pr-<number>/`，同时在 PR 下评论预览入口与 Image / Audio / Video 快捷链接；PR 关闭或合并后自动从 `gh-pages` 清理对应目录。
- **Fork PR**：为保证安全不会自动部署；维护者（Owner / Member / Collaborator）可通过以下方式触发或清理：
  - 给 PR 添加 `preview` 标签，或在 PR 下评论 `/preview` 触发预览构建与部署；
  - 评论 `/preview destroy`（或 `/preview clean` / `/preview remove`）手动清理预览环境。

## 5. 发版指南（Changesets + npm OIDC Trusted Publishing）

本仓库使用 **Changesets**（`@changesets/cli@^2.31.1` + `changesets/action@v1`）管理 `packages/*` 的版本与 Changelog，并采用 **npm OIDC Trusted Publishing** 无 Token 发布至 npm。

### 贡献者步骤：在 PR 中添加 Changeset

1. 当你的 PR 修改了 `packages/*` 下任意公开包并需要发版时，在仓库根目录执行：

   ```bash
   pnpm changeset
   ```

2. 按交互提示选择受影响的包、选择版本级别（`patch` / `minor` / `major`）并填写面向用户的变更摘要。
3. 将生成的 `.changeset/<random-name>.md` 文件随 PR 一并提交（若 PR 仅修改文档、CI 或 `apps/website`，无需添加 changeset；`@labelu/website` 已在 `.changeset/config.json` 中 `ignore`）。

### 自动化发版与下游同步流程

1. **自动创建 / 更新 Version Packages PR**：
   - 包含 `.changeset/*.md` 的 PR 合并入 `release` 后，[`.github/workflows/release-packages.yml`](./.github/workflows/release-packages.yml) 自动运行 `changesets/action@v1`；
   - 自动消费 `.changeset/*.md`，按 `updateInternalDependencies: "patch"` 级联更新内部 `@labelu/*` 依赖版本并生成各包 `CHANGELOG.md`，创建或更新标题为 **`chore(workspace): version packages`** 的发版 PR（使用 `secrets.GH_TOKEN` 以绕过分支保护规则集 `GH013`）。
2. **合并发版 PR → npm OIDC 自动发布**：
   - 维护者审阅并合并 `"chore(workspace): version packages"` PR 到 `release` 后，`release-packages.yml` 再次触发；
   - 工作流在 **Node.js 24 + pnpm 9 + `npm@11`（校验 `11.5.1 <= npm < 12`）** 环境下构建全部 SDK 包并执行 `pnpm exec changeset publish`；
   - 凭 `permissions: id-token: write`、`NPM_CONFIG_PROVENANCE=true`、`npm_config_registry=https://registry.npmjs.org/` 且**不配置 `NPM_TOKEN` / `NODE_AUTH_TOKEN`**，由 npm 原生 OIDC 换取临时发布凭据并自动附带 **SLSA Provenance** 证明，随后推送各包 Git Tag 并创建 GitHub Release。
   > 说明：固定使用 `npm@11`（而非 `npm@12`）是为了兼容 `pnpm@9` 透传给 `npm publish` 的 `--no-git-checks` 参数，避免 `npm@12` 报 `EUNKNOWNCONFIG`。
3. **自动触发 `opendatalab/labelU` 依赖同步**：
   - 当 `steps.changesets.outputs.published == 'true'` 时，`release-packages.yml` 自动使用 `secrets.GH_TOKEN` 向 `opendatalab/labelU` 发送 `repository_dispatch`（`event_type: kit-packages-released`，携带 `publishedPackages` JSON 数组，且设置 `continue-on-error: true` 以防通知抖动影响发版结果）；
   - `opendatalab/labelU` 的 `sync-kit-deps.yml` 接收事件后自动升级 `frontend/package.json` + `frontend/pnpm-lock.yaml` 中的 `@labelu/*` 版本并创建同步 PR，同步 PR 会自动部署 Render 预览环境供验收。

### 维护者关键约束

- **禁止重命名 `.github/workflows/release-packages.yml`**：npmjs.com 上所有 `@labelu/*` 公开包的 Trusted Publisher 规则（Provider: GitHub Actions，Owner: `opendatalab`，Repository: `labelU-Kit`，Workflow filename: `release-packages.yml`）与该精确文件名强绑定。
- **不要配置 `NPM_TOKEN` / `NODE_AUTH_TOKEN` 或 `setup-node` 的 `registry-url`**：静态 `_authToken` 配置会干扰 npm 原生 OIDC 凭据交换。
- **保留仓库 Secret `GH_TOKEN`**：用于 `changesets/action@v1` 推送版本分支/Tag（绕过规则集 `GH013`）以及跨仓库触发 `opendatalab/labelU` 的 `repository_dispatch`。

## 6. CI/CD Workflows 总览

| Workflow | 触发条件 | 作用 |
| --- | --- | --- |
| [`build-package-test.yml`](./.github/workflows/build-package-test.yml) | PR 到 `release` / 非发布分支 `push` | 在 Node 24 + pnpm 9 下构建全部 `packages/*` 与 Playground，并检查 Changeset 状态 |
| [`pr-preview-build.yml`](./.github/workflows/pr-preview-build.yml) | `pull_request` / `workflow_dispatch` | 构建 Playground 子路径预览产物并上传 Artifact（零 `pull_request_target`） |
| [`pr-preview-deploy.yml`](./.github/workflows/pr-preview-deploy.yml) | `workflow_run` / `issue_comment`（`/preview`） | 将 PR 预览站点部署到 `gh-pages/pr-preview/pr-<number>/`、评论链接并在关闭时清理 |
| [`playground.yml`](./.github/workflows/playground.yml) | 推送至 `release` / `workflow_dispatch` | 构建并部署正式 Playground 至 [https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/)（保留 `pr-preview` 目录） |
| [`release-packages.yml`](./.github/workflows/release-packages.yml) | 推送至 `release` / `workflow_dispatch` | Changesets 版本 PR 管理、npm OIDC Trusted Publishing 发布与 `kit-packages-released` 跨仓派发 |
| [`release-online.yml`](./.github/workflows/release-online.yml) | 推送至 `online`（过渡期保留） | 历史线上版发布流水线，待 `opendatalab/labelU` 的 `online` 流水线与 Secrets 验证完成后下线 |
