# Changesets

This repository uses [Changesets](https://github.com/changesets/changesets) (`@changesets/cli@^2.31.1` + `changesets/action@v1`) to version and publish the 10 public `@labelu/*` SDK packages under `packages/*` (`@labelu/website` is ignored).

## Adding a Changeset

When your PR modifies any publishable package under `packages/*`, run from the repository root:

```bash
pnpm changeset
```

Follow the prompts to select the affected package(s), choose the semver bump (`patch`, `minor`, or `major`), and write a concise changelog summary. Commit the generated `.changeset/*.md` file with your PR.

## Release Flow

1. **Version Packages PR**: When PRs containing `.changeset/*.md` files are merged into `release`, [`.github/workflows/release-packages.yml`](../.github/workflows/release-packages.yml) automatically opens or updates a **`chore(workspace): version packages`** PR (updating package versions, internal `@labelu/*` dependencies, and per-package `CHANGELOG.md`).
2. **npm OIDC Publish**: Merging that PR into `release` builds all packages and runs `pnpm exec changeset publish` under **Node.js 24 + pnpm 9 + `npm@11`** (`11.5.1 <= npm < 12`), publishing via **npm OIDC Trusted Publishing** with **SLSA Provenance** (zero static npm tokens) and creating Git tags + GitHub Releases.
3. **Downstream Sync**: On successful publish, the workflow dispatches `kit-packages-released` (with `publishedPackages`) to `opendatalab/labelU`, which opens an automated `@labelu/*` dependency-sync PR with a live Render preview.

> **Important**: Never rename `.github/workflows/release-packages.yml` — npmjs.com OIDC Trusted Publisher rules for `@labelu/*` packages are bound to that exact workflow filename.
