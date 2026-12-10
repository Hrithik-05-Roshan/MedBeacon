# MedBeacon — Predictive Medicine Supply Intelligence

MedBeacon is a predictive, explainable healthcare supply-chain decision-support platform designed to anticipate essential medicine stockouts before reorder windows close, project batch-level FEFO expiry wastage, orchestrate constraint-checked inter-facility stock redistribution, plan deduplicated procurement, and run isolated what-if simulations on deterministic synthetic data.

> **Simulation & Safety Notice:** MedBeacon operates strictly on synthetic healthcare supply-chain data. It contains **zero** real patient data or protected health information (PHI), offers **no** clinical prescribing or dosing advice, uses **simulated** role-based headers (`X-Demo-Role` / `X-Demo-Facility`), and executes **no** physical stock movement or external supplier purchase orders.

## Core Capabilities

1. **Predictive Stockout Intelligence (`src/domain/forecastModels.ts`, `src/domain/forecasting.ts`)**:
   - Constructs continuous UTC calendar daily consumption series (`src/domain/dates.ts`), excluding adjustment corrections (`isCorrection: true`) from demand rates.
   - Evaluates **WMA-14** and **Holt's Damped Linear Trend** ($\alpha = 0.35$, $\beta = 0.12$, $\phi = 0.85$) over a chronological rolling-origin backtest (14 origins, 1–7d horizon, zero future leakage) exposing `MAE`, `RMSE`, and `WAPE`.
   - Detects demand spikes (`ratio >= 1.35` and `z >= 1.75`) and gracefully handles dormant (`zero_demand`) and sparse (`< 7` days -> `sparse_mean`) items without fabricated stockout probabilities.
   - Simulates day-by-day **FEFO (First-Expiry-First-Out)** lot depletion (`src/domain/fefoTrajectory.ts`) incorporating batch expirations, confirmed incoming POs, and approved/in-transit inbound transfers.
2. **Batch Expiry Intelligence (`src/domain/expiry.ts`)**:
   - Models local FEFO absorption before each lot's `expiryDate` across configurable windows (`7`, `15`, `30`, `60`, `90` days) and flags unabsorbed units at risk (`unitsAtRisk`, `estimatedLossUsd`).
   - Strictly excludes `expired`, `quarantined`, and `recalled` batches from usable coverage, dispensing, and inter-facility transfers.
3. **Smart Resource Redistribution (`src/domain/redistribution.ts`, `src/domain/redistributionScorer.ts`, `src/domain/transferWorkflow.ts`)**:
   - Matches facility deficits with eligible donor batches across **8 hard constraints** (exact medicine identity/unit, batch usability, `cold_chain_2_8c` route/storage compatibility, active route capacity, donor lead-time + safety reserve lock, arrival timing, minimum remaining shelf life at arrival & consumption capacity, and non-double-allocation).
   - Ranks eligible candidates via weighted scoring (`0.35` expiry wastage recovery + `0.30` transit speed + `0.20` donor buffer cushion + `0.15` transport cost efficiency).
   - Executes an atomic workflow state machine (`proposed -> under_review -> approved -> in_transit -> completed`, plus `rejected` / `cancelled`) conserving total network inventory.
4. **Intelligent Procurement Planning (`src/domain/procurement.ts`)**:
   - Computes `Inventory Position = usableOnHand + incomingConfirmedPoUnits + incomingApprovedTransferUnits - reservedOutboundTransferUnits` and `ROP = LeadTimeDemand + SafetyStock`.
   - Nets planned redistribution offers before triggering simulated POs and caps recommended quantities against shelf-life absorption velocity (`0.75 * standardShelfLifeDays * dailyDemand`).
5. **Explainable AI & Isolated What-If Simulator (`src/domain/explainability.ts`, `src/domain/simulation.ts`, `src/services/advisor.ts`)**:
   - Operates 100% locally with zero external dependencies via the deterministic grounded Q&A engine; optionally synthesizes narrative prose via `@google/genai` when `GEMINI_API_KEY` is provided, enforcing prompt-injection neutralization and post-generation numeric verification.

## Reference 3-Facility Walkthrough (`src/data/seedDataset.ts`)

With `DEFAULT_REFERENCE_DATE = '2026-12-08'` across 6 synthetic facilities (`FAC-A` through `FAC-F`) and 9 essential medicines:

- **Facility A (`FAC-A`) · `MED-X` (`Ceftriaxone 1g Vial`)**: Holds `5` vials (`BATCH-AX-1`, expires `+60d`) burning at `~1.28 vials/day` -> FEFO simulation predicts stockout in **4 days** (`2026-12-12`), inside its `10`-day supplier lead time (`critical`).
- **Facility B (`FAC-B`) · `MED-X`**: Holds `100` vials across `BATCH-BX-1` (`40` vials, expires `+22d`) and `BATCH-BX-2` (`60` vials, expires `+150d`) burning at `1.0 vials/day` -> FEFO simulation flags **18 vials** of `BATCH-BX-1` at risk of expiring unused while `FAC-B` retains surplus above its `24`-unit lead/safety protection reserve.
- **Smart Redistribution Match**: Recommends transferring **15 vials** of `BATCH-BX-1` from `FAC-B` to `FAC-A` over `RTE-B-A` (`6h` transit), eliminating `FAC-A`'s 4-day stockout, preserving `FAC-B`'s reserve, and preventing `15` expiring vials from going unused.
- **Additional Scenarios**: `FAC-D` `MED-EPI` (no eligible donor -> `IMMEDIATE` procurement), `FAC-E` `MED-OXY` (cold-chain route constraint rejection -> procurement escalation), `FAC-C` `MED-AMOX` (confirmed `PO-SEED-1` deduplication), `FAC-D` `MED-AZI` (`+75%` demand spike), `FAC-F` `MED-DORM` (dormant zero demand), `FAC-D` `MED-NEW` (`4`-day sparse history), and excluded `expired` / `quarantined` lots.

## Architecture

```mermaid
flowchart LR
  Browser["Static HTML + Vanilla ES Modules (/app/*)"] -->|JSON + X-Demo-Role| Express["Express 5 API + Helmet CSP + Rate Limit"]
  Express --> Store["SupplyChainStore (Atomic Queue + Optional JSON Snapshot)"]
  Express --> Intel["IntelligenceService (Memoized per storeVersion, horizonDays)"]
  Intel --> Domain["Pure Domain Core (Forecasting, Expiry, Redistribution, Procurement, Simulation)"]
  Express --> Advisor["Hybrid SupplyAdvisor (Deterministic Grounded + Optional @google/genai)"]
```

## Quickstart

```bash
npm ci
npm run dev        # Starts dev server on http://localhost:8080
npm run check      # Runs format:check, lint, typecheck (server + frontend checkJs), and vitest --coverage
npm run build      # Compiles TypeScript to dist/
npm start          # Runs compiled production server
```

## API Quick Reference

| Method | Path                                 | Role Scope                                   | Purpose                                                                                                |
| ------ | ------------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `GET`  | `/healthz`                           | Public                                       | Server liveness, store version, and AI mode (`deterministic_only` \| `gemini_enabled`)                 |
| `GET`  | `/api/config`                        | Public                                       | Reference date, simulated role profiles, horizons, expiry windows, limits                              |
| `GET`  | `/api/dashboard?horizonDays=30`      | Any                                          | Network KPIs, facility health matrix, priority action feed, 30-day timeline                            |
| `GET`  | `/api/forecasts`                     | Any                                          | Stockout predictions, rolling backtest `MAE`/`RMSE`/`WAPE`, FEFO trajectories                          |
| `GET`  | `/api/expiry?windowDays=30`          | Any                                          | Batch expiry risk classifications and excluded non-usable stock                                        |
| `GET`  | `/api/redistribution`                | Any                                          | Ranked constraint-verified transfer candidates, disqualified donors, active transfers                  |
| `POST` | `/api/redistribution/propose`        | `network_coordinator`, `facility_pharmacist` | Stages a new simulated transfer proposal                                                               |
| `POST` | `/api/redistribution/:id/transition` | Role + Facility Rules                        | Transitions transfer state with atomic batch reservation/movement                                      |
| `GET`  | `/api/procurement`                   | Any                                          | Deduplicated procurement recommendations and simulated purchase orders                                 |
| `POST` | `/api/procurement/order`             | `network_coordinator`, `procurement_officer` | Creates a simulated PO draft or submitted order                                                        |
| `POST` | `/api/procurement/:id/transition`    | `network_coordinator`, `procurement_officer` | Advances PO lifecycle and adds batch on `received`                                                     |
| `POST` | `/api/inventory/consume`             | Scoped Mutator                               | Records simulated FEFO dispensing                                                                      |
| `POST` | `/api/inventory/batches`             | Scoped Mutator                               | Adds a received inventory batch                                                                        |
| `POST` | `/api/inventory/import`              | `network_coordinator`                        | Atomically imports validated JSON or CSV batch rows                                                    |
| `POST` | `/api/simulate`                      | Any                                          | Executes isolated baseline vs scenario simulation without mutating live state                          |
| `POST` | `/api/advisor/query`                 | Any                                          | Answers grounded supply-chain queries (`deterministic`, `gemini_verified`, or fallback)                |
| `GET`  | `/api/reports/export`                | Any                                          | Downloads JSON or formula-safe CSV reports (`stockout`, `expiry`, `transfers`, `procurement`, `audit`) |
| `GET`  | `/api/audit`                         | Any                                          | Paginated immutable audit log                                                                          |
| `POST` | `/api/system/reset`                  | `network_coordinator`                        | Restores clean seeded baseline state                                                                   |

## Engineering Pillars & Verification Gates

- **Code Quality ([docs/CODE_QUALITY.md](docs/CODE_QUALITY.md))**: Strict one-way layered architecture with **0 circular imports** across `96` application files (`src/` + `public/js/`), ESLint 9 complexity gates (`complexity <= 8`, `max-depth <= 3`, `max-params <= 5`, `max-statements <= 20`, `max-lines <= 300`, `max-lines-per-function <= 50`, `no-magic-numbers`, zero `eslint-disable`), strict TypeScript + frontend `checkJs`, and Vitest V8 thresholds (`99%` lines/functions/statements, `98%` branches).
- **Security ([SECURITY.md](SECURITY.md), [docs/SECURITY.md](docs/SECURITY.md))**: Server-enforced simulated RBAC & facility scoping (`X-Demo-Role` / validated `X-Demo-Facility` via `SafeIdSchema`), Zod `.strict()` runtime schemas, temporal inventory date checks, open-redirect and prototype-pollution hardening, strict self-hosted Helmet CSP matching [public/_headers](public/_headers), `dotfiles: 'deny'`, formula-safe CSV escaping, bounded audit log (`2000`), prompt-injection guardrails, and non-root `USER node` Docker execution.
- **Accessibility ([docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md))**: **WCAG 2.2 Level AA** architecture featuring skip links, single-`<h1>` route focus, `Escape` focus restoration, `inert` mobile drawer trapping, unique `aria-label` action names matching visible labels, `aria-live="polite"` async regions, SVG chart `aria-controls` / `aria-expanded` data-table toggles, color-blind-safe badges, verified `>= 4.5:1` text contrast & `>= 3.0:1` UI border/focus contrast, and automated `axe-core` coverage across landing, `404`, and all `/app/*` views.

## Documentation Index

| Document                                                                                                    | Scope                                                                                                              |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [docs/CODE_QUALITY.md](docs/CODE_QUALITY.md)                                                                | Architectural layering, ESLint complexity thresholds, TypeScript/`checkJs` rules, V8 coverage gates, and CI checks |
| [SECURITY.md](SECURITY.md) & [docs/SECURITY.md](docs/SECURITY.md)                                           | Threat boundaries, simulated RBAC matrix, input/redirect/XSS/CSV defenses, CSP headers, and AI guardrails          |
| [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)                                                              | WCAG 2.2 AA compliance details, keyboard navigation, live regions, chart disclosures, and test coverage            |
| [docs/TRD.md](docs/TRD.md)                                                                                  | Technical reference covering dependency direction, atomic persistence, memoization, and error envelopes            |
| [docs/FORECASTING.md](docs/FORECASTING.md) & [docs/REDISTRIBUTION_ENGINE.md](docs/REDISTRIBUTION_ENGINE.md) | Mathematical models, backtesting, FEFO depletion, constraints, and scoring weights                                 |
| [docs/openapi.yaml](docs/openapi.yaml)                                                                      | OpenAPI contract specification                                                                                     |
| [docs/PRD.md](docs/PRD.md), [docs/MVP.md](docs/MVP.md) & [docs/TRACEABILITY.md](docs/TRACEABILITY.md)       | Product requirements, MVP boundaries, and requirement-to-code traceability                                         |
| [CONTRIBUTING.md](CONTRIBUTING.md) & [CHANGELOG.md](CHANGELOG.md)                                           | Development workflow, coding standards, git hooks, and release history                                             |
