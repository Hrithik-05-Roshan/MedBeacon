# Technical Reference Document (TRD) — MedBeacon

## 1. Layered Dependency Direction

- `src/domain/`: Pure mathematical core and Zod schemas (`dates.ts`, `entitySchema.ts`, `schema.ts`, `apiSchema.ts`, `forecastTypes.ts`, `planningTypes.ts`, `intelligenceTypes.ts`, `auth.ts`, `inventory.ts`, `demandSeries.ts`, `forecastModels.ts`, `forecastProbability.ts`, `forecastExplanation.ts`, `fefoTrajectory.ts`, `forecasting.ts`, `expiry.ts`, `redistributionScorer.ts`, `redistributionConstraints.ts`, `redistribution.ts`, `transferWorkflow.ts`, `procurementExplanation.ts`, `procurement.ts`, `explainabilityTopics.ts`, `explainabilityAnswers.ts`, `explainability.ts`, `simulationShocks.ts`, `simulation.ts`, `intelligence.ts`).
- `src/data/`: Deterministic seeded PRNG (`prng.ts`), static network catalog (`seedCatalog.ts`, `seedNetwork.ts`), static entity/order fixtures (`seedFixtures.ts`), and dataset generator (`seedDataset.ts`).
- `src/services/`: Stateful transactional store (`store.ts`), memoized snapshot cache (`intelligenceService.ts`), prompt guardrails (`prompt.ts`), optional `@google/genai` wrapper (`gemini.ts`), and hybrid advisor (`advisor.ts`).
- `src/middleware/` & `src/routes/`: Express 5 middleware (`requestId.ts`, `security.ts`, `auth.ts`, `errorHandler.ts`) and routers (`meta.ts`, `network.ts`, `inventory.ts`, `redistribution.ts`, `procurement.ts`, `simulation.ts`, `advisor.ts`, `reports.ts`).
- `public/`: Static HTML (`index.html`, `app.html`, `404.html`), self-hosted WOFF2 fonts, modular CSS design system (`base.css`, `landing.css`, `landing-sections.css`, `app-shell.css`, `app-shell-main.css`, `app-pages.css`, `app-badges.css`, `app-workspace.css`, `notFound.css`), and unbundled TypeScript-checked ES modules (`checkJs: true`), including controllers/routing under `public/js/app/` (`routes.js`, `contextTypes.js`, `views/inventoryForm.js`) and CSP-safe DOM/SVG renderers under `public/js/render/` (`chartBase.js`, `charts.js`, `procurement.js`, `dashboard.js`, `advisorSim.js`, `workspaces.js`, `views.js`, `parts.js`, `labels.js`, `icons.js`).

## 2. Persistence & Memoization

- `SupplyChainStore` serializes all mutations through an internal promise queue (`runTransaction`), validates batch non-negativity and `reservedQuantity <= quantityOnHand`, appends an `AuditLogEntry`, optionally atomically persists JSON via temp-write + `fs.rename` (`DATA_FILE_PATH`), and increments `version`.
- `IntelligenceService` caches `NetworkIntelligenceSnapshot` keyed by `(store.version, horizonDays)`.

## 3. Canonical Error Envelope & Guard Helpers (`src/errors.ts`)

All `/api/*` errors return `{ "error": { "code", "message", "requestId", "details"? } }` with HTTP status mapped cleanly (`400`, `401`, `403`, `404`, `409`, `413`, `429`, `500`, `503`, `504`). Low-level filesystem probes (`server.ts`, `store.ts`) use typed narrowing (`isEnoentError(err: unknown)`) rather than unchecked casts.

## 4. Cross-Cutting Engineering Pillars

- **Code Quality**: [docs/CODE_QUALITY.md](CODE_QUALITY.md) (ESLint complexity thresholds, TypeScript/`checkJs` rules, 0-cycle module verification, Vitest 99%/98% gates, CI & Husky workflows).
- **Security**: [SECURITY.md](../SECURITY.md) & [docs/SECURITY.md](SECURITY.md) (RBAC scoping, `SafeIdSchema` / `OptionalFilterIdSchema` validation, CSP/Helmet sync, `dotfiles: 'deny'`, open-redirect blocking, CSV formula escaping, and LLM prompt guardrails).
- **Accessibility**: [docs/ACCESSIBILITY.md](ACCESSIBILITY.md) (WCAG 2.2 AA landmarks, keyboard & `inert` drawer trapping, contextual `aria-label` naming, `aria-live="polite"` output regions, SVG data-table disclosures, and automated `axe-core` + contrast checks).
