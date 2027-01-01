# Contribution Guide

labelU-Kit 是 [LabelU](https://github.com/opendatalab/labelU) 的核心前端标注组件库，包含了图片、音频和视频的 Web 标注 SDK（`packages/*`）以及交互式 Playground（`apps/website`）。这个项目是 [OpenDataLab](https://opendatalab.com/) 开源项目之一，我们欢迎所有人参与贡献。

> **注意**：LabelU 完整 Web 应用（原 `apps/frontend`）已迁移至 [`opendatalab/labelU/tree/main/frontend`](https://github.com/opendatalab/labelU/tree/main/frontend)。针对 Web 应用的 Issue 与 PR 请直接提交到 `opendatalab/labelU`。

通过阅读这个文档，你将了解到如何参与到 labelU-Kit 的开发中，并了解到整体设计的细节。

## 如何启动开发环境

```bash
git clone https://github.com/opendatalab/labelU-Kit.git
```

项目使用 [pnpm](https://pnpm.io/) 作为包管理器和工作区管理，请确保已安装 pnpm（推荐 pnpm 9+ 与 Node.js 22+/24）。

```bash
cd labelU-Kit
pnpm install
```

- 构建所有 SDK 包：

```bash
pnpm run build
```

- 启动 Playground 进行本地调试：

```bash
pnpm --filter @labelu/website start
```

> 由于 `apps/website` 使用了 [vite-plugin-ts-mono-alias](https://www.npmjs.com/package/vite-plugin-ts-mono-alias)，启动 Playground 可以直接使用 `packages/*` 下的组件源码进行实时调试开发。

## 整体架构

![Architecture](./images/architecture.svg)

### 说明

- `packages/*` 是面向外部集成与 LabelU Web 应用复用的 `@labelu/*` 标注 SDK；
- `apps/website` 是标注套件的在线 Playground；
- `@labelu/audio-annotator-react` 有大部分代码与 `@labelu/video-annotator-react` 相似，因此可以共享一些代码；
- 大部分相似的界面 UI 元素都在 `@labelu/components-react` 中实现。

### @labelu/image

在阅读 `@labelu/image` 代码之前，建议安装 [classdiagram-ts](https://marketplace.visualstudio.com/items?itemName=AlexShen.classdiagram-ts) 插件将 ts class 转换成类图来查看图片标注引擎代码库的整体结构。

在图片标注中，有以下几个基本要素：

- `Renderer` 渲染器
- `Axis` 坐标系
- `Shape` 图形
- `Event` 事件

另外，还抽象了以下几个概念：

- `Tool` 工具（画笔）
- `Draft` 草稿（正式的图形选中后进入的编辑状态）
- `Sketch` 草图（使用画笔绘制中的图形）
- `Drawing` 定稿（正式的图形）

![Image](./images/image-state.svg)

在理解上述概念后，再阅读 [packages/image](./packages/image/src) 整体的代码结构会更加容易。

## 分支说明

- `release` 为默认主分支，日常 PR 直接合入 `release` 并通过 Changesets 管理发版；
- `online` 为历史线上版保留分支，待 `opendatalab/labelU` 的 `online` 流水线切换验证完成后再行清理。

## 提交规范与 Changesets 发版

我们使用 [commitlint](https://commitlint.js.org/) 规范提交信息，使用 [Changesets](https://github.com/changesets/changesets) 管理 `packages/*` 的语义化版本与发版。

具体的 commitlint 规则请查看 [commitlint-config](./.commitlintrc)。

当你的 PR 修改了 `packages/*` 下任意公开包并需要发布新版本时，请运行：

```bash
pnpm changeset
```

按交互提示选择受影响的包、版本级别（`patch` / `minor` / `major`）并填写变更说明，将生成的 `.changeset/*.md` 文件一并提交到 PR 中。

## CI/CD

### [build-package-test](./.github/workflows/build-package-test.yml)

PR 及开发分支推送时自动构建所有 `packages/*` 与 Playground（`apps/website`），并检查 Changeset 状态。

### [pr-preview-build](./.github/workflows/pr-preview-build.yml) & [pr-preview-deploy](./.github/workflows/pr-preview-deploy.yml)

为 PR 构建并部署独立的 Playground 预览站点到 GitHub Pages（`pr-preview/pr-<number>/`）。

### [playground](./.github/workflows/playground.yml)

当 `release` 更新时，自动构建并部署正式 Playground 到 [https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/)。

### [release-packages](./.github/workflows/release-packages.yml)

当 `release` 分支更新时，自动运行 [Changesets Action](https://github.com/changesets/action)：

1. 若存在未消费的 `.changeset/*.md`，自动创建或更新 `chore(workspace): version packages` 发版 PR；
2. 合并该发版 PR 后，自动执行 `changeset publish` 将更新的 `@labelu/*` 包发布至 npm（携带 SLSA Provenance），创建对应的 Git Tag 与 GitHub Release；
3. 发布成功后，通过 `repository_dispatch`（`event_type: kit-packages-released`）通知 `opendatalab/labelU` 自动同步前端依赖版本。

> 前置条件：
> - npm 发布采用 **npm Trusted Publishing（OIDC，免长期 Token、永不过期）**，无需维护 `NPM_TOKEN` / `NODE_AUTH_TOKEN`；在 npmjs.com 上为 `packages/*` 下各公开包配置 Trusted Publisher（Provider: GitHub Actions，Owner: `opendatalab`，Repository: `labelU-Kit`，Workflow filename: `release-packages.yml`）。**请勿重命名 `.github/workflows/release-packages.yml`**。
> - GitHub 仓库 Secrets 保留 `GH_TOKEN` 用于绕过分支规则集（`GH013`）推送版本 PR/Tag 及触发 `opendatalab/labelU` 的 `repository_dispatch`。
