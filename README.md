<div align="center">
  <article style="display: flex; flex-direction: column; align-items: center; justify-content: center;">
      <p align="center"><img width="300" src="./images/labelU-logo.svg" /></p>
      <p>LabelU 前端标注组件库 SDK 与 Playground，支持图片 2D 框、点、线、多边形、立体框及混合标注工具，以及音频/视频标注组件，可用于标注平台开发集成，开箱即用。</p>
  </article>
  <a href="./README_en-US.md">English</a> | 简体中文

</div>

> **架构迁移提示**：LabelU 完整 Web 应用（原 `apps/frontend`）已迁移至主仓库 [`opendatalab/labelU/tree/main/frontend`](https://github.com/opendatalab/labelU/tree/main/frontend)。本仓库专注于 `@labelu/*` 前端标注 SDK（`packages/*`）与在线体验 Playground（`apps/website`）。

## 特性

- 支持图片 拉框、点、线（包含曲线）、多边形（包含闭合曲线）、立体框，同时支持目标检测之间的关联关系标注
- 支持视频标注
- 支持音频标注
- 原子化模块，可自由组合

## 开始使用

- [Playground](https://opendatalab.github.io/labelU-Kit/)
- [LabelU 主仓库（含后端与 Web 应用）](https://github.com/opendatalab/labelU)
- [LabelU 在线版](https://labelu.shlab.tech/)

## Packages

| 名称 | 版本 | 描述 |
| --- | --- | --- |
| [@labelu/image](./packages/image) | [![npm](https://img.shields.io/npm/v/%40labelu/image.svg)](https://www.npmjs.com/package/@labelu/image) | 图片标注引擎 |
| [@labelu/i18n](./packages/i18n) | [![npm](https://img.shields.io/npm/v/%40labelu/i18n.svg)](https://www.npmjs.com/package/@labelu/i18n) | 国际化语言包 |
| [@labelu/interface](./packages/interface) | [![npm](https://img.shields.io/npm/v/%40labelu/interface.svg)](https://www.npmjs.com/package/@labelu/interface) | 基础类型定义 |
| [@labelu/formatter](./packages/formatter) | [![npm](https://img.shields.io/npm/v/%40labelu/formatter.svg)](https://www.npmjs.com/package/@labelu/formatter) | 数据格式化工具 |
| [@labelu/components-react](./packages/components-react) | [![npm](https://img.shields.io/npm/v/%40labelu/components-react.svg)](https://www.npmjs.com/package/@labelu/components-react) | 基础 React 组件 |
| [@labelu/image-annotator-react](./packages/image-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/image-annotator-react.svg)](https://www.npmjs.com/package/@labelu/image-annotator-react) | 图片 React 标注套件 |
| [@labelu/audio-react](./packages/audio-react) | [![npm](https://img.shields.io/npm/v/%40labelu/audio-react.svg)](https://www.npmjs.com/package/@labelu/audio-react) | 基础音频标注 React 组件 |
| [@labelu/audio-annotator-react](./packages/audio-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/audio-annotator-react.svg)](https://www.npmjs.com/package/@labelu/audio-annotator-react) | 音频 React 标注套件 |
| [@labelu/video-react](./packages/video-react) | [![npm](https://img.shields.io/npm/v/%40labelu/video-react.svg)](https://www.npmjs.com/package/@labelu/video-react) | 基础视频标注 React 组件 |
| [@labelu/video-annotator-react](./packages/video-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/video-annotator-react.svg)](https://www.npmjs.com/package/@labelu/video-annotator-react) | 视频 React 标注套件 |

## 许可证

此项目根据 Apache 2.0 许可证发布
