# @labelu/i18n [![npm](https://img.shields.io/npm/v/%40labelu/i18n.svg)](https://www.npmjs.com/package/@labelu/i18n)

## Description

Shared internationalization (i18n) package for `@labelu/*` annotation SDK components (`en-US` and `zh-CN`).

## Scope & Boundary

- **`@labelu/i18n` (this package)** holds translation keys shared across `@labelu/*` annotation SDK components (`packages/*`).
- **LabelU Web App-specific strings** live in [`opendatalab/labelU/frontend/src/locales/`](https://github.com/opendatalab/labelU/tree/main/frontend/src/locales) and are registered onto the `@labelu/i18n` instance at app startup via `i18n.addResourceBundle(..., true, true)`.
- Only add or edit keys here when they are used by SDK components in `labelU-Kit`.
