# Security Policy & Threat Boundaries

## 1. Explicit Scope & Non-Production Auth Disclaimer

- **Simulated RBAC (`src/middleware/auth.ts`, `src/domain/auth.ts`)**: `X-Demo-Role` (`network_coordinator`, `facility_pharmacist`, `procurement_officer`, `auditor`) and `X-Demo-Facility` headers model operational role and facility boundaries for interactive decision-support evaluation. These headers are **simulated identity context** and MUST be replaced with verified session/OIDC/JWT authentication before any real-world production deployment.
- **Synthetic Supply-Chain Data Only**: All facilities, medicine SKUs, batch lots, demand histories, transfers, and purchase orders are deterministic synthetic datasets. **Zero** real patient data, protected health information (PHI), clinical prescribing/dosing directives, physical inventory movements, or real vendor orders occur.

---

## 2. Server-Side Authorization & State Conservation

Authorization is enforced on the Express middleware + pure domain layers (`src/domain/auth.ts`), never solely in client UI controls:

- **Role Matrix (`src/domain/auth.ts`)**:
  - `network_coordinator`: Full network mutations, batch CSV/JSON import (`POST /api/inventory/import`), transfer proposals/approvals, procurement management, and baseline reset (`POST /api/system/reset`).
  - `facility_pharmacist`: Scoped by validated `X-Demo-Facility`; can record local dispensing/batches and propose/acknowledge facility-owned transfers (`assertCanProposeTransfer`, `assertCanTransitionTransfer`), blocked (`403 FORBIDDEN`) from cross-facility mutation or non-facility actions.
  - `procurement_officer`: Can create and transition simulated POs (`assertCanManageProcurement`), blocked from unauthorized inventory/transfer actions.
  - `auditor`: Strict read-only inspection across operational metrics and immutable audit logs (`403 FORBIDDEN` on all state-mutating endpoints).
- **Transfer & Stock Invariants (`src/domain/transferWorkflow.ts`, `src/domain/inventory.ts`)**: State transitions preserve total network unit conservation, maintain batch `TransferReservation` locks to prevent double-allocation, and enforce `0 <= reservedQuantity <= quantityOnHand`.

---

## 3. Input Validation, Boundary Safety & Injection Resistance

- **Validated Identity & Route Identifiers (`src/domain/apiSchema.ts`)**:
  - `SafeIdSchema` (`^[A-Za-z0-9._-]{1,64}$`) validates `X-Demo-Facility` inside `parseFacilityHeader` (`src/middleware/auth.ts`), `:id` path parameters across network/redistribution/procurement routes, and route filters (`OptionalFilterIdSchema` rejects invalid query IDs with `400 VALIDATION_ERROR`).
  - Request bodies use Zod `.strict()` schemas rejecting unexpected fields, `NaN`/`Infinity`, negative counts, invalid ISO dates, and oversized payloads (`5 MB` Express JSON limit).
- **Temporal & Usability Batch Invariants (`src/routes/inventory.ts`, `src/routes/procurement.ts`)**:
  - `createBatchRecord` enforces `receivedDate <= referenceDate` and `receivedDate <= expiryDate` on both `POST /api/inventory/batches` and `POST /api/inventory/import`.
  - PO receipts (`POST /api/procurement/:id/transition` -> `received`) validate usable future expiry dates, and expired/quarantined/recalled lots are permanently excluded from usable dispensing/redistribution coverage.
- **XSS, Open-Redirect & Prototype-Pollution Prevention (`public/js/dom.js`, `public/js/safe.js`, `src/services/prompt.ts`)**:
  - Frontend code uses zero `innerHTML`, `outerHTML`, `document.write`, `eval`, or inline `style` attributes; text renders solely through `textContent`.
  - `lookup` uses `Object.hasOwn` (null-prototype maps in stock aggregation) to eliminate prototype pollution.
  - `safeHttpUrl` enforces `/^\/(?![/\\])/` on local routes to block protocol-relative (`//evil`) and backslash (`/\evil`) open-redirect vectors; `isSafeAppRoute` validates `/app/*` AI action links, rejecting `..` traversal, backslashes, and control characters.
- **CSV Formula Injection Neutralization (`src/domain/inventory.ts`, `public/js/safe.js`)**: Exported CSV cells matching leading `=`, `+`, `-`, `@`, `\t`, `\r`, `\n` (including after leading whitespace) are prefixed with `'`.
- **Zero SQL / Shell Surfaces**: Pure in-memory + atomic JSON persistence (`fs.rename`) with zero database drivers or shell command execution.

---

## 4. HTTP Headers, Rate Limiting & Container Hardening

- **Strict CSP & Security Headers ([src/middleware/security.ts](src/middleware/security.ts), [public/\_headers](public/_headers))**:
  - `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Origin-Agent-Cluster: ?1`, and `X-Powered-By` disabled (`app.disable('x-powered-by')`).
- **Static Asset & Operational Cache Controls ([src/staticSite.ts](src/staticSite.ts))**: Express static middleware explicitly enforces `dotfiles: 'deny'` (`404` on dotfiles); live API responses set `Cache-Control: no-store`.
- **Rate Limiting & Trust Proxy ([src/app.ts](src/app.ts), [src/middleware/security.ts](src/middleware/security.ts))**: `trust proxy` set to `1`; `/api/*` and `/api/advisor/*` apply per-IP `express-rate-limit` policies (`RATE_LIMIT_PER_MINUTE`, `RATE_LIMIT_AI_PER_MINUTE`).
- **Container & Dependency Posture**: `Dockerfile` runs as unprivileged `USER node`; `.github/workflows/ci.yml` verifies `whoami = node` and zero high+ prod dependency vulnerabilities (`npm audit` currently reports `0` vulnerabilities).

---

## 5. AI Prompt & Grounding Safeguards (`src/services/prompt.ts`, `src/services/advisor.ts`)

When `GEMINI_API_KEY` is configured (`gemini.ts`), all queries pass through strict server guardrails and cleanly fall back to deterministic local computation (`deterministic_only`) when disabled or ungrounded:

1. Input control-character stripping, delimiter escaping (`neutralizeDelimiters`), and `<query>` isolation.
2. Prompt-injection detection (`detectPromptInjection`) blocking override attempts.
3. Strict Zod `AdvisorOutputSchema` response parsing.
4. Clinical-dosing/prescribing rejection and automated numeric grounding (`verifyLlmOutputGrounded`) checking numbers in generated text against computed snapshot ground truth.

---

## 6. Verification Suite Mapping

- [tests/integration/headers.test.ts](tests/integration/headers.test.ts): Exact match between runtime Helmet headers and `public/_headers`.
- [tests/unit/securityHardening.test.ts](tests/unit/securityHardening.test.ts): Header `SafeIdSchema` rejection, query filter rejection, open-redirect URL neutralization, `dotfiles: 'deny'`, batch date invariants, CSV formula safety, prototype-key safety, audit retention cap (`2000`), and AI grounding checks.
- [tests/unit/auth.test.ts](tests/unit/auth.test.ts) & [tests/integration/api.test.ts](tests/integration/api.test.ts): Cross-facility scoping and role `403 FORBIDDEN` enforcement.
- [tests/unit/inventory.test.ts](tests/unit/inventory.test.ts) & [tests/unit/advisor.test.ts](tests/unit/advisor.test.ts): CSV formula neutralization and deterministic advisor fallback guarantees.
