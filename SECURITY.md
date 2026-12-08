# Security Policy & Threat Boundaries

## Explicit Scope Disclaimer

- **Simulated RBAC (`src/middleware/auth.ts`, `src/domain/auth.ts`)**: `X-Demo-Role` (`network_coordinator`, `facility_pharmacist`, `procurement_officer`, `auditor`) and `X-Demo-Facility` headers model operational role boundaries for decision-support testing and demonstration. They MUST NOT be represented or deployed as production identity authentication without replacing `simulatedAuthMiddleware` with verified cryptographic session/OIDC authentication.
- **Synthetic Data Only**: All facility records, inventory lots, consumption series, transfers, and purchase orders are synthetic. No real patient records or protected health information (PHI) are stored or processed.

## Implemented Defensive Controls

- **Strict Content-Security-Policy & Headers (`src/middleware/security.ts`, `public/_headers`)**: Enforces `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS, and restrictive `Permissions-Policy`. Verified by `tests/integration/headers.test.ts`.
- **XSS & Prototype Pollution Mitigation (`public/js/dom.js`, `public/js/safe.js`)**: Zero `innerHTML`, `outerHTML`, `document.write`, or inline `style` attributes. Dictionary lookups use `Object.hasOwn` (`lookup`), URLs are validated (`safeHttpUrl`), and all text writes use `textContent`.
- **Input & CSV Formula Neutralization (`src/domain/apiSchema.ts`, `src/domain/inventory.ts`)**: Every API body uses strict Zod `.strict()` schemas; JSON payloads are capped at `5 MB`; exported CSV cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are neutralized with a leading `'`.
- **AI Prompt Guardrails (`src/services/prompt.ts`, `src/services/advisor.ts`)**: User queries are delimiter-neutralized (`<query>`), scanned for prompt-injection heuristics, restricted by clinical-dosing prohibition rules, and post-verified against ground-truth numbers in the active snapshot before returning `gemini_verified` responses.
- **Rate Limiting & Non-Root Container**: API and AI routes enforce per-IP rate limits (`RATE_LIMIT_PER_MINUTE`, `RATE_LIMIT_AI_PER_MINUTE`). `Dockerfile` executes as unprivileged `USER node`.
