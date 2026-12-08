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

## Coding Conventions

- Application functions in `src/` and `public/js/` MUST satisfy `complexity <= 8`, `max-depth <= 3`, `max-params <= 5`, `max-statements <= 20`, `max-lines-per-function <= 50`, and `max-lines <= 300`.
- Numeric domain thresholds, weights, and window sizes MUST be declared as named constants.
- Every `public/js/**/*.js` file MUST start with `// @ts-check` and annotate public functions with JSDoc `@param` / `@returns` types.
- CSS custom properties in `public/css/base.css` and `public/css/app-shell.css` MUST maintain a single canonical owner and meet WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` UI borders/focus).
