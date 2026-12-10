# Changelog

## 1.0.1 — 2026-12-10

- **Security Hardening**: Validated `X-Demo-Facility` header (`SafeIdSchema`), `:id` route parameters, and optional query filters (`OptionalFilterIdSchema`); enforced `receivedDate <= referenceDate` and `receivedDate <= expiryDate` batch invariants; tightened `safeHttpUrl` and `isSafeAppRoute` open-redirect/traversal checks; and enforced `dotfiles: 'deny'` in static serving.
- **WCAG 2.2 AA Accessibility**: Added contextual `aria-label` names starting with visible labels on repeated table/feed controls, added `aria-live="polite"` status regions in Advisor and Simulator views, wired `aria-controls`/`aria-expanded`/`tabindex="0"` on chart data-table toggles, raised UI border contrast (`--line-strong: #8a8a85`, interactive landing control borders), and expanded regression assertions.
- **Code Quality & Documentation**: Replaced `NodeJS.ErrnoException` type assertions with typed guard `isEnoentError`, removed redundant header length branch in `auth.ts`, added [docs/CODE_QUALITY.md](docs/CODE_QUALITY.md), and expanded [SECURITY.md](SECURITY.md), [docs/SECURITY.md](docs/SECURITY.md), [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md), [docs/TRD.md](docs/TRD.md), [CONTRIBUTING.md](CONTRIBUTING.md), and [README.md](README.md).

## 1.0.0 — 2026-12-08

- Initial release of **MedBeacon — Predictive Medicine Supply Intelligence**.
- Added deterministic FEFO stockout forecasting engine (`WMA-14`, `Damped Holt`, chronological rolling backtesting, spike detector, empirical residual gating).
- Added batch-level expiry intelligence engine with strict exclusion of `expired`, `quarantined`, and `recalled` stock.
- Added 8-constraint smart redistribution planner, multi-factor scorer, non-double-allocating planner, and atomic transfer workflow state machine.
- Added deduplicated procurement engine netting confirmed POs and planned transfers with shelf-life absorption caps.
- Added isolated what-if scenario simulator and hybrid deterministic + optional verified Gemini AI advisor.
- Built Express 5 REST API with Helmet strict CSP, simulated RBAC boundaries, rate limiting, formula-safe CSV exports, and atomic JSON snapshot persistence.
- Built editorial-light accessible frontend (`/`, `/app/*`, `/404`) with pure SVG charts, synchronized data tables, self-hosted fonts, and full automated test + `axe-core` + contrast suites.
