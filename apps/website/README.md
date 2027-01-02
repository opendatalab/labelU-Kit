# `@labelu/website` (LabelU-Kit Playground)

LabelU-Kit 在线标注体验站点（Playground），用于展示与联调 `packages/*` 中的图片、音频和视频标注 SDK 组件。

Interactive Playground for `@labelu/*` image, audio, and video annotation SDK packages.

- **在线地址 / Live URL**：[https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/)
- **定位说明**：本包为私有包（`"private": true`），已在 `.changeset/config.json` 中忽略，不会发布至 npm。完整的 LabelU Web 应用已迁移至 [`opendatalab/labelU/tree/main/frontend`](https://github.com/opendatalab/labelU/tree/main/frontend)。

## 本地开发 / Local Development

请在仓库根目录使用 **Node.js 24** 与 **pnpm 9** 运行：

```bash
# 1. 在仓库根目录安装全部工作区依赖
pnpm install

# 2. 构建工作区 SDK 包（可选，首次构建生产包前建议执行）
pnpm run build

# 3. 启动本地开发服务器（默认 http://localhost:3000/labelU-Kit/）
#    通过 vite-plugin-ts-mono-alias 直接实时联调 packages/*/src 源码
pnpm --filter @labelu/website start
```

## 构建与分析 / Build & Analyze

```bash
# 生产构建（默认 base 为 /labelU-Kit/，输出至 apps/website/dist）
pnpm run build:website

# 构建并生成打包体积分析报告（apps/website/dist/_report.html）
pnpm --filter @labelu/website run analyze

# 验证 PR 预览子路径构建（与 .github/workflows/pr-preview-build.yml 一致）
VITE_BASE_URL=/labelU-Kit/pr-preview/pr-test/ \
  pnpm --filter @labelu/website exec vite build --base="$VITE_BASE_URL"
```

## 部署与 PR 预览 / Deployment & PR Previews

- **正式站点**：合并至 `release` 分支后，由 [`.github/workflows/playground.yml`](../../.github/workflows/playground.yml) 自动部署至 GitHub Pages（`gh-pages` 分支，保留 `pr-preview/` 目录）。
- **PR 预览**：同仓库 PR 自动部署至 `https://opendatalab.github.io/labelU-Kit/pr-preview/pr-<number>/` 并在关闭后自动清理；Fork PR 可由维护者添加 `preview` 标签或评论 `/preview`（清理评论 `/preview destroy`）。
