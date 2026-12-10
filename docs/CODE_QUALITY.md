# Code Quality & Engineering Standards (`docs/CODE_QUALITY.md`)

MedBeacon enforces strict architectural boundaries, static analysis thresholds, formatting discipline, type safety, and automated test coverage across both backend TypeScript (`src/`) and frontend TypeScript-checked ES modules (`public/js/`).

---

## 1. Layered Architecture & Dependency Direction

Application modules are organized with strict one-way dependencies and **zero circular imports** across all `96` application files (`src/**/*.ts` and `public/js/**/*.js`):

```text
public/js/*           (Unbundled browser UI: landing/, app/, app/views/, render/, dom.js, safe.js)
   └─> REST JSON API
src/routes/*          (Express 5 HTTP validation & response formatting; zero domain math)
src/middleware/*      (requestId, Helmet CSP + rate limiting, simulated auth, errorHandler)
   └─> calls
src/services/*        (SupplyChainStore mutex + atomic persistence, memoized IntelligenceService, SupplyAdvisor, prompt, gemini)
   └─> delegates to
src/domain/*          (Pure deterministic supply-chain forecasting, expiry, redistribution, procurement, explainability, simulation)
src/data/*            (Deterministic seeded PRNG and reproducible 6-facility synthetic dataset)
```

- **Pure Domain Core (`src/domain/`)**: Contains zero filesystem, environment, network, or HTTP framework dependencies, making all forecasting, FEFO batch depletion, constraint matching, procurement netting, and what-if simulations deterministic and directly unit-testable.
- **Typed Error Narrowing (`src/errors.ts`)**: All application errors map to `AppError` and the canonical `ErrorEnvelope` (`{ error: { code, message, requestId, details? } }`). Low-level OS checks use explicit type-narrowing helpers such as `isEnoentError(err: unknown)` rather than unsafe type assertions.
- **No Duplication of Config/Tokens**: Security headers synchronize between [src/middleware/security.ts](../src/middleware/security.ts) and [public/_headers](../public/_headers); CSS tokens maintain single-owner definitions in [public/css/base.css](../public/css/base.css) and [public/css/app-shell.css](../public/css/app-shell.css).

---

## 2. Static Analysis & Complexity Gates (`eslint.config.js`)

ESLint 9 runs `@eslint/js` recommended rules, `typescript-eslint` (`strictTypeChecked` and `stylisticTypeChecked` on TS files), and `eslint-config-prettier` with **zero `eslint-disable` suppressions**:

### Complexity & Size Thresholds (`src/**/*.ts` and `public/js/**/*.js`)

| Rule                     | Enforced Limit                              | Scope                               |
| ------------------------ | ------------------------------------------- | ----------------------------------- |
| `complexity`             | `<= 8`                                      | All `src/` & `public/js/` functions |
| `max-depth`              | `<= 3`                                      | Block nesting depth                 |
| `max-params`             | `<= 5`                                      | Function parameter count            |
| `max-statements`         | `<= 20`                                     | Statements per function             |
| `max-nested-callbacks`   | `<= 3`                                      | Nested callbacks                    |
| `max-lines`              | `<= 300` (excluding blank lines & comments) | Per source file                     |
| `max-lines-per-function` | `<= 50` (excluding blank lines & comments)  | Per function                        |

### Style, Consistency & Safety Rules

- `eqeqeq: ['error', 'always']`, `curly: ['error', 'all']`, `no-var`, `prefer-const`, `object-shorthand`, `prefer-template`, `no-else-return`, `no-nested-ternary`, `no-console`.
- `@typescript-eslint/explicit-module-boundary-types: 'error'` on `src/**/*.ts`.
- `@typescript-eslint/consistent-type-imports: 'error'` and `@typescript-eslint/switch-exhaustiveness-check: 'error'`.
- `no-magic-numbers` / `@typescript-eslint/no-magic-numbers` enforced (`-1`, `0`, `1`, `2`, array indexes, defaults, enums, and readonly class properties allowed; domain thresholds, weights, and bounds must be named constants).

---

## 3. TypeScript & Frontend `checkJs` Configuration

Two complementary `tsc` projects check every line of server and client code during `npm run typecheck`:

- **Backend & Tests ([tsconfig.json](../tsconfig.json))**: `target: ES2023`, `module: NodeNext`, `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, `verbatimModuleSyntax: true`, `isolatedModules: true`, `forceConsistentCasingInFileNames: true`.
- **Frontend ES Modules ([tsconfig.frontend.json](../tsconfig.frontend.json))**: `allowJs: true`, `checkJs: true`, `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true` across `public/js/**/*.js`. Every client module begins with `// @ts-check` and uses JSDoc `@param` / `@returns` / `@typedef` annotations.
- **Production Emit ([tsconfig.build.json](../tsconfig.build.json))**: Compiles clean ESM build artifacts to `dist/`.

---

## 4. Test Architecture & V8 Coverage Thresholds (`vitest.config.ts`)

Vitest executes unit, mathematical invariant, API integration, HTTP header sync, WCAG `axe-core`, token contrast, and DOM end-to-end tests (`tests/**/*.test.ts`, with `clearMocks: true` and `restoreMocks: true`) under V8 coverage gates:

| Metric     | Minimum Gate (`vitest.config.ts`) | Verified Run (`37` files, `113` tests) |
| ---------- | --------------------------------: | -------------------------------------: |
| Statements |                             `99%` |                                `99.9%` |
| Branches   |                             `98%` |                               `98.22%` |
| Functions  |                             `99%` |                                 `100%` |
| Lines      |                             `99%` |                                `99.9%` |

_(Entrypoint bootstrap wrapper `src/server.ts` is excluded from coverage metrics in `vitest.config.ts`; production dependencies are audited with `npm audit --omit=dev --audit-level=high`.)_

---

## 5. Automated Pre-Commit, Pre-Push & CI Enforcement

- **Pre-commit ([.husky/pre-commit](../.husky/pre-commit))**: Runs `npx lint-staged` (`prettier --write` on staged code/docs/config/assets + `eslint --fix` on staged `.ts`/`.js`).
- **Pre-push ([.husky/pre-push](../.husky/pre-push))**: Runs full `npm run check` (`format:check && lint && typecheck && test`).
- **CI Pipeline ([.github/workflows/ci.yml](../.github/workflows/ci.yml))**:
  1. `quality` job (Node `22`): `npm ci --ignore-scripts` -> `npm run check` -> `npm audit --omit=dev --audit-level=high` -> `npm run build`.
  2. `container` job (depends on `quality`): Builds Docker image, asserts container executes as non-root `node` user (`whoami`), and smoke-tests `/healthz` + `Content-Security-Policy` headers.
