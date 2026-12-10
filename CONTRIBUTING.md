# Contributing to MedBeacon

## Workflow

1. Install dependencies with `npm ci` (requires Node.js `>= 22`).
2. Run local dev watch server with `npm run dev`.
3. Run all verification gates before opening a PR:
   - `npm run format:check` (Prettier formatting)
   - `npm run lint` (ESLint 9 strict type-checked TypeScript + JS complexity/magic-number gates)
   - `npm run typecheck` (`tsc` across `tsconfig.json` and `tsconfig.frontend.json` `checkJs`)
   - `npm test` (`vitest` unit, API integration, static headers, WCAG contrast, and `axe-core` accessibility tests with V8 coverage)
   - `npm run build` (Production build to `dist/`)

## Coding Conventions & Verification Details

- Application functions in `src/` and `public/js/` MUST satisfy `complexity <= 8`, `max-depth <= 3`, `max-params <= 5`, `max-statements <= 20`, `max-nested-callbacks <= 3`, `max-lines-per-function <= 50`, and `max-lines <= 300`, with zero `eslint-disable` comments.
- Numeric domain thresholds, weights, and window sizes MUST be declared as named constants (`no-magic-numbers`).
- Every `public/js/**/*.js` file MUST start with `// @ts-check` and annotate public functions with JSDoc `@param` / `@returns` types (`checkJs: true` via `tsconfig.frontend.json`).
- CSS custom properties in `public/css/base.css` and `public/css/app-shell.css` MUST maintain a single canonical owner and meet WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` UI borders/focus).
- Vitest enforces V8 coverage gates (`99%` lines, `99%` functions, `98%` branches, `99%` statements), run automatically by Husky `.husky/pre-push` (`npm run check`) alongside staged Prettier/ESLint checks in `.husky/pre-commit`.

See [docs/CODE_QUALITY.md](docs/CODE_QUALITY.md), [docs/SECURITY.md](docs/SECURITY.md), and [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) for complete engineering reference standards.
