<div align="center">
  <article style="display: flex; flex-direction: column; align-items: center; justify-content: center;">
      <p align="center"><img width="300" src="./images/labelU-logo.svg" /></p>
      <p>
      LabelU-Kit is the frontend annotation SDK and Playground for LabelU, supporting 2D bounding boxes, points, lines, polygons, cuboids, mixed image annotation tools, and audio/video annotation components out of the box.</p>
  </article>
  English | <a href="./README.md">简体中文</a>
</div>

> **Repository Notice**: The full LabelU Web App (formerly `apps/frontend`) has moved to [`opendatalab/labelU/tree/main/frontend`](https://github.com/opendatalab/labelU/tree/main/frontend). This repository focuses on the `@labelu/*` annotation SDK packages (`packages/*`) and the interactive Playground (`apps/website`).

## Features

- Supports 2D bounding box, point, line (spline), cuboid, and polygon (closed-spline) and relation (for bbox / polygon) annotation for images
- Supports video annotation
- Supports audio annotation
- Modular components that can be freely combined

## Getting Started

- [Playground](https://opendatalab.github.io/labelU-Kit/)
- [LabelU Main Repository (Backend + Web App)](https://github.com/opendatalab/labelU)
- [LabelU online](https://labelu.shlab.tech/)

## Packages

| Name | Version | Description |
| --- | --- | --- |
| [@labelu/image](./packages/image) | [![npm](https://img.shields.io/npm/v/%40labelu/image.svg)](https://www.npmjs.com/package/@labelu/image) | Image annotation engine |
| [@labelu/i18n](./packages/i18n) | [![npm](https://img.shields.io/npm/v/%40labelu/i18n.svg)](https://www.npmjs.com/package/@labelu/i18n) | i18n language packs |
| [@labelu/interface](./packages/interface) | [![npm](https://img.shields.io/npm/v/%40labelu/interface.svg)](https://www.npmjs.com/package/@labelu/interface) | Basic TypeScript interfaces for annotators |
| [@labelu/formatter](./packages/formatter) | [![npm](https://img.shields.io/npm/v/%40labelu/formatter.svg)](https://www.npmjs.com/package/@labelu/formatter) | Annotation data formatters |
| [@labelu/components-react](./packages/components-react) | [![npm](https://img.shields.io/npm/v/%40labelu/components-react.svg)](https://www.npmjs.com/package/@labelu/components-react) | Basic React components for other packages |
| [@labelu/image-annotator-react](./packages/image-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/image-annotator-react.svg)](https://www.npmjs.com/package/@labelu/image-annotator-react) | Image Annotator for React |
| [@labelu/audio-react](./packages/audio-react) | [![npm](https://img.shields.io/npm/v/%40labelu/audio-react.svg)](https://www.npmjs.com/package/@labelu/audio-react) | Basic React components for Audio annotator |
| [@labelu/audio-annotator-react](./packages/audio-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/audio-annotator-react.svg)](https://www.npmjs.com/package/@labelu/audio-annotator-react) | Audio annotator for React |
| [@labelu/video-react](./packages/video-react) | [![npm](https://img.shields.io/npm/v/%40labelu/video-react.svg)](https://www.npmjs.com/package/@labelu/video-react) | Basic React components for Video annotator |
| [@labelu/video-annotator-react](./packages/video-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/video-annotator-react.svg)](https://www.npmjs.com/package/@labelu/video-annotator-react) | Video annotator for React |

## License

This project is released under the Apache 2.0 license.
