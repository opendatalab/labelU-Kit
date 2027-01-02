<div align="center">
  <article style="display: flex; flex-direction: column; align-items: center; justify-content: center;">
      <p align="center"><img width="300" src="./images/labelU-logo.svg" /></p>
      <p>
      LabelU-Kit is the reusable React annotation SDK monorepo and Playground for LabelU, supporting 2D bounding boxes, points, lines, polygons, cuboids, relations, and audio/video annotation components out of the box.</p>
  </article>
  English | <a href="./README.md">简体中文</a>
</div>

> **Repository Scope & Migration Notice**:
> - This repository (`opendatalab/labelU-Kit`) focuses exclusively on the reusable `@labelu/*` React annotation SDK packages (`packages/*`) and the interactive Playground (`apps/website`, live at [https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/)).
> - The full **LabelU Web App** (formerly `apps/frontend`) has moved with full Git history to [`opendatalab/labelU/tree/main/frontend`](https://github.com/opendatalab/labelU/tree/main/frontend). Please open issues and PRs for the LabelU Web App in [`opendatalab/labelU`](https://github.com/opendatalab/labelU).

## Features

- **Image Annotation**: 2D bounding box, point, line (spline), polygon (closed-spline), cuboid, and relation (for bbox / polygon) tools
- **Video Annotation**: Segment, frame/timestamp, and global classification/text annotation
- **Audio Annotation**: Waveform zoom, segment, timestamp, and global classification/text annotation
- **Modular Architecture**: Composable core engines, shared UI primitives, and high-level React annotator suites

## Quick Links

- **Live Playground**: [https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/)
- **LabelU Main Repository (Backend + Web App)**: [https://github.com/opendatalab/labelU](https://github.com/opendatalab/labelU)
- **LabelU Online**: [https://labelu.shlab.tech/](https://labelu.shlab.tech/)
- **Contribution & Developer Guide**: [CONTRIBUTION_GUIDE_en-US.md](./CONTRIBUTION_GUIDE_en-US.md) ([简体中文](./CONTRIBUTION_GUIDE.md))

## Repository Structure & Packages

`release` is the default and single main branch of this repository (the legacy `main` branch has been retired):

```text
labelU-Kit/
├── packages/                 # 10 public @labelu/* SDK packages published to npm
│   ├── interface/            # Core TypeScript interfaces
│   ├── i18n/                 # SDK-shared i18n bundles
│   ├── formatter/            # Annotation data formatters
│   ├── image/                # Core canvas image annotation engine
│   ├── components-react/     # Shared React UI primitives
│   ├── image-annotator-react/# Image React annotator suite
│   ├── audio-react/          # Core audio React component
│   ├── audio-annotator-react/# Audio React annotator suite
│   ├── video-react/          # Core video React component
│   └── video-annotator-react/# Video React annotator suite
├── apps/
│   └── website/              # Interactive Playground (@labelu/website, private)
├── .changeset/               # Changesets configuration & pending changesets
└── .github/workflows/        # CI builds, PR previews, Playground deploy & OIDC releases
```

| Name | Version | Description |
| --- | --- | --- |
| [@labelu/image](./packages/image) | [![npm](https://img.shields.io/npm/v/%40labelu/image.svg)](https://www.npmjs.com/package/@labelu/image) | Image annotation engine |
| [@labelu/i18n](./packages/i18n) | [![npm](https://img.shields.io/npm/v/%40labelu/i18n.svg)](https://www.npmjs.com/package/@labelu/i18n) | SDK-shared i18n language packs |
| [@labelu/interface](./packages/interface) | [![npm](https://img.shields.io/npm/v/%40labelu/interface.svg)](https://www.npmjs.com/package/@labelu/interface) | Basic TypeScript interfaces for annotators |
| [@labelu/formatter](./packages/formatter) | [![npm](https://img.shields.io/npm/v/%40labelu/formatter.svg)](https://www.npmjs.com/package/@labelu/formatter) | Annotation data formatters |
| [@labelu/components-react](./packages/components-react) | [![npm](https://img.shields.io/npm/v/%40labelu/components-react.svg)](https://www.npmjs.com/package/@labelu/components-react) | Basic React components for other packages |
| [@labelu/image-annotator-react](./packages/image-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/image-annotator-react.svg)](https://www.npmjs.com/package/@labelu/image-annotator-react) | Image annotator suite for React |
| [@labelu/audio-react](./packages/audio-react) | [![npm](https://img.shields.io/npm/v/%40labelu/audio-react.svg)](https://www.npmjs.com/package/@labelu/audio-react) | Basic React components for audio annotation |
| [@labelu/audio-annotator-react](./packages/audio-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/audio-annotator-react.svg)](https://www.npmjs.com/package/@labelu/audio-annotator-react) | Audio annotator suite for React |
| [@labelu/video-react](./packages/video-react) | [![npm](https://img.shields.io/npm/v/%40labelu/video-react.svg)](https://www.npmjs.com/package/@labelu/video-react) | Basic React components for video annotation |
| [@labelu/video-annotator-react](./packages/video-annotator-react) | [![npm](https://img.shields.io/npm/v/%40labelu/video-annotator-react.svg)](https://www.npmjs.com/package/@labelu/video-annotator-react) | Video annotator suite for React |

## Local Development

Recommended toolchain: **Node.js 24** and **pnpm 9**.

```bash
# 1. Install workspace dependencies (.npmrc sets link-workspace-packages=true)
pnpm install

# 2. Build all 10 @labelu/* SDK packages in dependency order
pnpm run build

# 3. Start the interactive Playground dev server (live-linked to packages/*/src)
pnpm --filter @labelu/website start

# 4. Build the production Playground bundle
pnpm run build:website

# 5. Test the PR preview subpath build locally
VITE_BASE_URL=/labelU-Kit/pr-preview/pr-test/ \
  pnpm --filter @labelu/website exec vite build --base="$VITE_BASE_URL"
```

> **i18n Boundary**: `packages/i18n` (`@labelu/i18n`) holds only translation keys shared by `@labelu/*` SDK components. LabelU Web App-specific UI copy lives in [`opendatalab/labelU/frontend/src/locales/`](https://github.com/opendatalab/labelU/tree/main/frontend/src/locales), so Web App copy updates do not require a PR here.

## PR Preview Environments (GitHub Pages)

- **Same-repo PRs**: Automatically build and deploy an isolated Playground preview at `https://opendatalab.github.io/labelU-Kit/pr-preview/pr-<number>/` and post the link on the PR; automatically cleaned up when the PR is closed or merged.
- **Fork PRs**: Maintainers can add the `preview` label or comment `/preview` to deploy a preview, and comment `/preview destroy` to remove it.

## Releases & Downstream Sync (Changesets + npm OIDC)

Package versioning and publishing are automated with **Changesets** and **npm OIDC Trusted Publishing** (Node 24 + `npm@11`, zero static npm tokens, SLSA Provenance enabled):

1. In any PR that modifies publishable `packages/*`, run `pnpm changeset` and commit the generated `.changeset/*.md` file.
2. When PRs with changesets merge into `release`, [`.github/workflows/release-packages.yml`](./.github/workflows/release-packages.yml) (`changesets/action@v1`) opens or updates a `"chore(workspace): version packages"` PR.
3. Merging that Version Packages PR publishes updated `@labelu/*` packages to npm via OIDC Trusted Publishing, pushes git tags, and creates GitHub Releases.
4. On successful publish, the workflow dispatches `kit-packages-released` to `opendatalab/labelU`, automatically opening a `@labelu/*` dependency-sync PR (with a Render preview environment).

See [CONTRIBUTION_GUIDE_en-US.md](./CONTRIBUTION_GUIDE_en-US.md) for the complete contributor and maintainer workflow.

## License

This project is released under the [Apache 2.0](./LICENSE) license.
