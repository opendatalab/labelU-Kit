<div align="center">
  <article style="display: flex; flex-direction: column; align-items: center; justify-content: center;">
      <p align="center"><img width="300" src="./images/labelU-logo.svg" /></p>
      <p>LabelU 前端标注组件库 SDK 与在线 Playground，支持图片 2D 框、点、线、多边形、立体框、关系连线以及音视频标注工具，可用于标注平台开发集成，开箱即用。</p>
  </article>
  <a href="./README_en-US.md">English</a> | 简体中文
</div>

> **仓库定位与架构迁移提示**：
> - 本仓库（`opendatalab/labelU-Kit`）专注于可复用的 `@labelu/*` React 标注 SDK Monorepo（`packages/*`）以及在线体验 Playground（`apps/website`，在线地址：[https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/)）。
> - 完整的 **LabelU Web 应用**（原 `apps/frontend`）已保留完整 Git 历史迁移至主仓库 [`opendatalab/labelU/tree/main/frontend`](https://github.com/opendatalab/labelU/tree/main/frontend)。针对 LabelU 完整应用的 Issue 与 PR 请直接提交至 [`opendatalab/labelU`](https://github.com/opendatalab/labelU)。

## 特性

- **图片标注**：支持 2D 拉框、点、线（包含曲线）、多边形（包含闭合曲线）、立体框，以及目标检测之间的关联关系（Relation）标注
- **视频标注**：支持视频片段分割、时间戳与全局分类/文本标注
- **音频标注**：支持音频波形缩放、片段分割、时间戳与全局分类/文本标注
- **原子化模块**：底层引擎、基础组件与 React 标注套件解耦，可按需自由组合集成

## 快速链接

- **在线 Playground**：[https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/)
- **LabelU 主仓库（后端 + Web 应用）**：[https://github.com/opendatalab/labelU](https://github.com/opendatalab/labelU)
- **LabelU 在线体验版**：[https://labelu.shlab.tech/](https://labelu.shlab.tech/)
- **开发者与贡献指南**：[CONTRIBUTION_GUIDE.md](./CONTRIBUTION_GUIDE.md)（[English](./CONTRIBUTION_GUIDE_en-US.md)）

## 仓库结构与 Packages

本仓库默认且唯一主分支为 **`release`**（历史 `main` 分支已退役）：

```text
labelU-Kit/
├── packages/                 # 10 个公开发布到 npm 的 @labelu/* SDK 包
│   ├── interface/            # 基础 TypeScript 类型定义
│   ├── i18n/                 # SDK 共享国际化语言包
│   ├── formatter/            # 标注数据格式化工具
│   ├── image/                # 图片标注核心 Canvas 引擎
│   ├── components-react/     # 共享 React UI 基础组件
│   ├── image-annotator-react/# 图片 React 标注套件
│   ├── audio-react/          # 音频标注基础 React 组件
│   ├── audio-annotator-react/# 音频 React 标注套件
│   ├── video-react/          # 视频标注基础 React 组件
│   └── video-annotator-react/# 视频 React 标注套件
├── apps/
│   └── website/              # 交互式在线 Playground（@labelu/website，私有）
├── .changeset/               # Changesets 配置与待发版变更集
└── .github/workflows/        # CI 构建、PR 预览、Playground 部署与 OIDC 发版流水线
```

| 名称 | 版本 | 描述 |
| --- | --- | --- |
| [@labelu/image](./packages/image) | [![npm](https://img.shields.io/npm/v/%40labelu/image.svg)](https://www.npmjs.com/package/@labelu/image) | 图片标注引擎 |
| [@labelu/i18n](./packages/i18n) | [![npm](https://img.shields.io/npm/v/%40labelu/i18n.svg)](https://www.npmjs.com/package/@labelu/i18n) | SDK 共享国际化语言包 |
| [@labelu/interface](./packages/interface) | [![npm](https://img.shields.io/npm/v/%40labelu/interface.svg)](https://www.npmjs.com/package/@labelu/interface) | 基础类型定义 |
| [@labelu/formatter](./packages/formatter) | [![npm](https://img.shields.io/npm/v/%40labelu/formatter.svg)](https://www.npmjs.com/package/@labelu/formatter) | 数据格式化工具 |
| [@labelu/components-react](./packages/components-react) | [![npm](https://img.shields.io/npm/v/%40labelu/components-react.svg)](https://www.npmjs.com/package/@labelu/components-react) | 基础 React 组件 |
| [@labelu/image-annotator-react](./packages/image-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/image-annotator-react.svg)](https://www.npmjs.com/package/@labelu/image-annotator-react) | 图片 React 标注套件 |
| [@labelu/audio-react](./packages/audio-react) | [![npm](https://img.shields.io/npm/v/%40labelu/audio-react.svg)](https://www.npmjs.com/package/@labelu/audio-react) | 基础音频标注 React 组件 |
| [@labelu/audio-annotator-react](./packages/audio-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/audio-annotator-react.svg)](https://www.npmjs.com/package/@labelu/audio-annotator-react) | 音频 React 标注套件 |
| [@labelu/video-react](./packages/video-react) | [![npm](https://img.shields.io/npm/v/%40labelu/video-react.svg)](https://www.npmjs.com/package/@labelu/video-react) | 基础视频标注 React 组件 |
| [@labelu/video-annotator-react](./packages/video-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/video-annotator-react.svg)](https://www.npmjs.com/package/@labelu/video-annotator-react) | 视频 React 标注套件 |

## 本地开发

推荐使用 **Node.js 24** 与 **pnpm 9**：

```bash
# 1. 安装工作区依赖（.npmrc 已启用 link-workspace-packages=true）
pnpm install

# 2. 按依赖顺序构建全部 10 个 @labelu/* SDK 包
pnpm run build

# 3. 启动 Playground 本地开发服务器（直接源码联调 packages/*）
pnpm --filter @labelu/website start

# 4. 构建生产版 Playground
pnpm run build:website

# 5. 验证 PR 预览子路径构建
VITE_BASE_URL=/labelU-Kit/pr-preview/pr-test/ \
  pnpm --filter @labelu/website exec vite build --base="$VITE_BASE_URL"
```

> **i18n 职责边界**：`packages/i18n`（`@labelu/i18n`）仅维护 `@labelu/*` 标注 SDK 共享词条；LabelU Web 应用专属文案维护在 [`opendatalab/labelU/frontend/src/locales/`](https://github.com/opendatalab/labelU/tree/main/frontend/src/locales)，修改应用页面文案无需向本仓库提 PR。

## PR 预览环境（GitHub Pages）

- **同仓库 PR**：自动构建并部署独立 Playground 预览站点至 `https://opendatalab.github.io/labelU-Kit/pr-preview/pr-<number>/`，并在 PR 下评论预览链接；PR 关闭/合并后自动清理。
- **Fork PR**：维护者添加 `preview` 标签或在 PR 下评论 `/preview` 触发预览部署；评论 `/preview destroy` 可手动清理预览目录。

## 发版与下游同步（Changesets + npm OIDC）

本仓库使用 **Changesets** 管理 `packages/*` 的版本与 Changelog，并通过 **npm OIDC Trusted Publishing**（Node 24 + `npm@11`，零长期 npm Token，自动附带 SLSA Provenance）自动发布：

1. 在修改了 `packages/*` 的 PR 中运行 `pnpm changeset` 生成变更集文件 `.changeset/*.md` 并一并提交。
2. PR 合入 `release` 后，[`.github/workflows/release-packages.yml`](./.github/workflows/release-packages.yml)（`changesets/action@v1`）自动创建或更新 `"chore(workspace): version packages"` 发版 PR。
3. 合并发版 PR 后，自动发布更新后的 `@labelu/*` 包至 npm、打 Git Tag 并创建 GitHub Release。
4. 发布成功后，自动向 `opendatalab/labelU` 发送 `repository_dispatch`（`event_type: kit-packages-released`），触发下游自动创建 `@labelu/*` 依赖升级 PR 与 Render 预览环境。

完整的开发规范、发版操作与维护者注意事项请参阅 [CONTRIBUTION_GUIDE.md](./CONTRIBUTION_GUIDE.md)。

## 许可证

此项目根据 [Apache 2.0](./LICENSE) 许可证发布。
