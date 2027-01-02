English | [简体中文](./CONTRIBUTION_GUIDE.md)

# Contribution Guide

labelU-Kit is the core frontend annotation SDK monorepo for [LabelU](https://github.com/opendatalab/labelU), housing 10 public `@labelu/*` packages (`packages/*`) and the interactive Playground (`apps/website`, live at [https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/)). It is an open-source project by [OpenDataLab](https://opendatalab.com/), and contributions are warmly welcomed.

> **Migration Notice**: The full LabelU Web App (formerly `apps/frontend`) has moved with full Git history to [`opendatalab/labelU/tree/main/frontend`](https://github.com/opendatalab/labelU/tree/main/frontend). Please submit Web App features, bug fixes, and app UI copy changes directly to [`opendatalab/labelU`](https://github.com/opendatalab/labelU).

## 1. Local Development Guide

### Prerequisites

- **Node.js 24** (matches CI and npm OIDC release environments)
- **pnpm 9** (workspace package manager)

> Note: `.npmrc` enables `link-workspace-packages=true` so pnpm 9 links internal `packages/*` locally instead of fetching from npm. `pnpm-lock.yaml` is intentionally `.gitignore`d in this repo.

### Common Commands

```bash
# Clone the repository (default and single main branch: release)
git clone https://github.com/opendatalab/labelU-Kit.git
cd labelU-Kit

# Install all workspace dependencies
pnpm install

# Build all 10 @labelu/* SDK packages in dependency order
pnpm run build

# Start the Playground dev server (default: http://localhost:3000/labelU-Kit/)
pnpm --filter @labelu/website start

# Build the production Playground bundle (outputs to apps/website/dist)
pnpm run build:website

# Test the PR preview subpath build locally (matches pr-preview-build.yml)
VITE_BASE_URL=/labelU-Kit/pr-preview/pr-test/ \
  pnpm --filter @labelu/website exec vite build --base="$VITE_BASE_URL"

# Lint and clean
pnpm run lint:packages
pnpm run lint:style
pnpm run clean
```

> Because `apps/website` uses [vite-plugin-ts-mono-alias](https://www.npmjs.com/package/vite-plugin-ts-mono-alias) and depends on workspace SDK packages via `workspace:*`, running the Playground lets you develop directly against `packages/*/src` with live reload.

### i18n Responsibility Boundary

- **`packages/i18n` (`@labelu/i18n`)**: Stores **only** translation keys shared by `@labelu/*` annotation SDK components (toolbars, attribute panels, common annotator prompts).
- **LabelU Web App copy**: Lives in [`opendatalab/labelU/frontend/src/locales/{en-US,zh-CN}.json`](https://github.com/opendatalab/labelU/tree/main/frontend/src/locales) and is merged into the `@labelu/i18n` instance at app startup via `i18n.addResourceBundle(..., true, true)`. Updating LabelU Web App copy does **not** require touching `labelU-Kit` or releasing `@labelu/i18n`.

## 2. Directory Structure & Architecture

```text
labelU-Kit/
├── packages/
│   ├── interface/             # @labelu/interface — core TypeScript interfaces
│   ├── i18n/                  # @labelu/i18n — SDK-shared i18n bundles
│   ├── formatter/             # @labelu/formatter — data formatters
│   ├── image/                 # @labelu/image — canvas image annotation engine
│   ├── components-react/      # @labelu/components-react — shared React primitives
│   ├── image-annotator-react/ # @labelu/image-annotator-react — image annotator suite
│   ├── audio-react/           # @labelu/audio-react — core audio React component
│   ├── audio-annotator-react/ # @labelu/audio-annotator-react — audio annotator suite
│   ├── video-react/           # @labelu/video-react — core video React component
│   └── video-annotator-react/ # @labelu/video-annotator-react — video annotator suite
├── apps/
│   └── website/               # @labelu/website — interactive Playground (private)
├── .changeset/                # Changesets config (baseBranch: release)
└── .github/workflows/         # GitHub Actions pipelines
```

![Architecture](./images/architecture.svg)

> Note: The top `frontend` application layer shown in the diagram now lives in `opendatalab/labelU/frontend`; this repository owns all underlying SDK packages and the Playground (`apps/website`).

### Package Relationships

- `packages/*` contains the 10 public `@labelu/*` packages consumed by external integrators and the `opendatalab/labelU` Web App.
- `apps/website` is the private Playground site showcasing image, audio, and video annotators.
- `@labelu/audio-annotator-react` and `@labelu/video-annotator-react` share most of their annotation shell logic.
- Shared UI elements live in `@labelu/components-react`.

### `@labelu/image` Core Concepts

Before reading [packages/image/src](./packages/image/src), it helps to understand its two layers of abstraction (you can also visualize classes with the [classdiagram-ts](https://marketplace.visualstudio.com/items?itemName=AlexShen.classdiagram-ts) VS Code extension):

- Core primitives: `Renderer`, `Axis`, `Shape`, `Event`
- Annotation lifecycle: `Tool` (brush/interaction), `Sketch` (in-progress drawing), `Drawing` (committed graphic), `Draft` (selected/editable state)

![Image](./images/image-state.svg)

## 3. Branching & Commit Conventions

### Branches

- **`release`**: Default and single main branch (the legacy `main` branch has been retired). Open all PRs against `release`.
- **`gh-pages`**: GitHub Pages branch hosting the production Playground and `pr-preview/pr-<number>/` previews.
- **`online` (temporary)**: Preserved temporarily alongside `.github/workflows/release-online.yml` for zero-downtime continuity until `opendatalab/labelU`'s `online` workflow and secrets are migrated and verified.

### Commitlint

Commits are validated via [commitlint](./.commitlintrc) + husky using `<type>(<scope>): <subject>`:

- Allowed `type`: `feat`, `update`, `fix`, `refactor`, `optimize`, `style`, `docs`, `chore`, `test`, `perf`, `revert`
- Allowed `scope`: `workspace`, `website`, `i18n`, `components`, `image`, `formatter`, `utils`, `annotation`, `interface`, `components-react`, `image-annotator-react`, `audio-react`, `audio-annotator-react`, `video-react`, `video-annotator-react` (or run `pnpm run commit` for interactive prompts)

## 4. PR Preview Environments (GitHub Pages)

PR previews run on a two-stage workflow (`pr-preview-build.yml` + `pr-preview-deploy.yml`, with zero `pull_request_target`):

- **Same-repo PRs**: Automatically build and deploy to `https://opendatalab.github.io/labelU-Kit/pr-preview/pr-<number>/` and comment the link (with Image / Audio / Video quick links) on the PR. Automatically removed from `gh-pages` when the PR is closed or merged.
- **Fork PRs**: Not auto-deployed for security. Maintainers (`OWNER`, `MEMBER`, `COLLABORATOR`) can:
  - Add the `preview` label or comment `/preview` on the PR to build and deploy a preview;
  - Comment `/preview destroy` (or `/preview clean` / `/preview remove`) to remove the preview.

## 5. Release Guide (Changesets + npm OIDC Trusted Publishing)

Releases for `packages/*` are managed via **Changesets** (`@changesets/cli@^2.31.1` + `changesets/action@v1`) and published to npm via **npm OIDC Trusted Publishing** (zero long-lived npm tokens).

### Step 1 (Contributors): Add a Changeset in Your PR

1. If your PR changes any publishable package under `packages/*`, run:

   ```bash
   pnpm changeset
   ```

2. Select the affected package(s), choose the semver bump (`patch`, `minor`, or `major`), and write a concise summary.
3. Commit the generated `.changeset/<id>.md` file with your PR. (Docs-only, CI-only, or Playground-only PRs do not need a changeset; `@labelu/website` is ignored in `.changeset/config.json`.)

### Step 2 (Automated): "Version Packages" PR

- When PRs with pending `.changeset/*.md` files merge into `release`, [`.github/workflows/release-packages.yml`](./.github/workflows/release-packages.yml) runs `changesets/action@v1`.
- Changesets consumes the `.changeset/*.md` files, bumps affected packages, cascades internal `@labelu/*` dependency updates (`updateInternalDependencies: "patch"`), updates each package's `CHANGELOG.md`, and opens/updates a PR titled **`chore(workspace): version packages`** (authenticated via `secrets.GH_TOKEN` so branch ruleset `GH013` is bypassed).

### Step 3 (Automated): npm OIDC Publish & GitHub Releases

- Merging the **`chore(workspace): version packages`** PR into `release` re-triggers `release-packages.yml`.
- With no pending changesets remaining, the workflow builds all packages and runs `pnpm exec changeset publish` under **Node.js 24 + pnpm 9 + `npm@11` (asserting `11.5.1 <= npm < 12`)**.
- With `permissions: id-token: write`, `NPM_CONFIG_PROVENANCE=true`, `npm_config_registry=https://registry.npmjs.org/`, and **no `NPM_TOKEN` / `NODE_AUTH_TOKEN`**, npm performs native OIDC Trusted Publishing with **SLSA Provenance**, then `changesets/action@v1` pushes package git tags and creates GitHub Releases.
  > Why `npm@11`: `@changesets/cli@2.31.1` invokes `pnpm publish --no-git-checks`, which `pnpm@9` forwards to `npm publish`. `npm@11` (`>= 11.5.1`) supports OIDC Trusted Publishing and accepts the flag, whereas `npm@12` fails with `EUNKNOWNCONFIG`.

### Step 4 (Automated): Downstream Sync to `opendatalab/labelU`

- Whenever `steps.changesets.outputs.published == 'true'`, `release-packages.yml` sends a `repository_dispatch` (`event_type: kit-packages-released`, passing `publishedPackages`) to `opendatalab/labelU` using `secrets.GH_TOKEN` (`continue-on-error: true` so a dispatch issue never fails publishing).
- `opendatalab/labelU`'s `sync-kit-deps.yml` automatically updates `@labelu/*` versions in `frontend/package.json` + `frontend/pnpm-lock.yaml`, verifies the build, and opens a sync PR (which also spawns a live Render preview environment).

### Critical Maintainer Constraints

- **NEVER rename `.github/workflows/release-packages.yml`**: npmjs.com Trusted Publisher rules for `@labelu/*` packages bind to the exact filename `release-packages.yml` (Provider: GitHub Actions, Owner: `opendatalab`, Repository: `labelU-Kit`, Workflow: `release-packages.yml`).
- **NEVER add `NPM_TOKEN`, `NODE_AUTH_TOKEN`, or `setup-node` `registry-url`**: writing a static `_authToken` line into `.npmrc` interferes with npm OIDC token exchange.
- **Keep `GH_TOKEN` repository secret**: required to push Version Packages PR branches/tags past repo ruleset `GH013` and to dispatch `kit-packages-released` to `opendatalab/labelU`.

## 6. CI/CD Workflows Overview

| Workflow | Trigger | Purpose |
| --- | --- | --- |
| [`build-package-test.yml`](./.github/workflows/build-package-test.yml) | PR to `release` / non-release `push` | Builds all `packages/*` and Playground on Node 24 + pnpm 9 and checks Changeset status |
| [`pr-preview-build.yml`](./.github/workflows/pr-preview-build.yml) | `pull_request` / `workflow_dispatch` | Builds subpath Playground preview bundle and uploads artifact (zero `pull_request_target`) |
| [`pr-preview-deploy.yml`](./.github/workflows/pr-preview-deploy.yml) | `workflow_run` / `issue_comment` (`/preview`) | Deploys PR previews to `gh-pages/pr-preview/pr-<number>/`, posts preview comment, cleans up on close |
| [`playground.yml`](./.github/workflows/playground.yml) | Push to `release` / `workflow_dispatch` | Deploys production Playground to [https://opendatalab.github.io/labelU-Kit/](https://opendatalab.github.io/labelU-Kit/) (preserving `pr-preview/`) |
| [`release-packages.yml`](./.github/workflows/release-packages.yml) | Push to `release` / `workflow_dispatch` | Changesets Version PR, npm OIDC Trusted Publishing, GitHub Releases, and `kit-packages-released` dispatch |
| [`release-online.yml`](./.github/workflows/release-online.yml) | Push to `online` (temporary) | Legacy online deployment workflow; retained until `opendatalab/labelU`'s `online` workflow & secrets are verified |
