# Security Architecture (`docs/SECURITY.md`)

See root [SECURITY.md](../SECURITY.md) for the complete threat model, non-production simulated identity disclaimer, control architecture, and rate-limit/container posture.

## Defense-in-Depth Control Inventory

1. **Identity & RBAC Boundary (`src/middleware/auth.ts`, `src/domain/auth.ts`)**:
   - `parseFacilityHeader` validates `X-Demo-Facility` against `SafeIdSchema` (`^[A-Za-z0-9._-]{1,64}$`), returning `400 VALIDATION_ERROR` on malformed/injected headers.
   - `simulatedAuthMiddleware` parses `X-Demo-Role` via `RoleSchema`; server-side domain guards enforce facility ownership and read-only `auditor` restrictions (`403 FORBIDDEN`) on every mutating route.
2. **Request, Parameter & Temporal Validation (`src/domain/apiSchema.ts`, `src/routes/*.ts`)**:
   - Path `:id` parameters validate via `SafeIdSchema`; query filters (`facilityId`, `medicineId`) validate via `OptionalFilterIdSchema`.
   - All write endpoints validate `.strict()` Zod payloads within a `5 MB` JSON limit; `createBatchRecord` rejects future `receivedDate` (`receivedDate > referenceDate`) and reversed expiry dates (`receivedDate > expiryDate`).
3. **XSS, Open-Redirect & Formula Safety (`public/js/dom.js`, `public/js/safe.js`, `src/domain/inventory.ts`)**:
   - Zero `innerHTML`, `outerHTML`, `document.write`, or inline `style` attributes.
   - `safeHttpUrl` enforces `/^\/(?![/\\])/` to reject `//host` and `/\host` open redirects; `isSafeAppRoute` validates AI action links.
   - CSV cells with formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`) are escaped cleanly even after leading whitespace.
4. **Transport, Static Serving & Container Security (`src/middleware/security.ts`, `src/staticSite.ts`, `Dockerfile`)**:
   - Helmet headers enforce strict self-hosted CSP (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Permissions-Policy`.
   - Static asset serving enforces `dotfiles: 'deny'`; API responses emit `Cache-Control: no-store`; `X-Powered-By` is suppressed.
   - Docker image builds and executes under non-root `USER node`.
5. **AI Guardrails (`src/services/prompt.ts`, `src/services/advisor.ts`)**:
   - Control-character sanitization, `<query>` delimiter isolation, injection heuristics, Zod output validation, clinical-advice denial, and numeric verification against live server snapshot truth.

## Verification Coverage

- [tests/integration/headers.test.ts](../tests/integration/headers.test.ts): Helmet response headers match [public/_headers](../public/_headers).
- [tests/unit/securityHardening.test.ts](../tests/unit/securityHardening.test.ts): Header/query ID validation, open-redirect checks, dotfile `404` checks, future/reversed batch date rejection, CSV neutralization, prototype-safe maps, bounded `2000`-entry audit retention, and AI output verification.
- [tests/unit/auth.test.ts](../tests/unit/auth.test.ts) & [tests/integration/api.test.ts](../tests/integration/api.test.ts): End-to-end RBAC `403` and cross-facility checks.
- [tests/unit/inventory.test.ts](../tests/unit/inventory.test.ts) & [tests/unit/advisor.test.ts](../tests/unit/advisor.test.ts): CSV formula injection and prompt-injection/fallback tests.
