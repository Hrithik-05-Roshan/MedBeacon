# Changelog

## 1.0.0 — 2026-12-08

- Initial release of **MedBeacon — Predictive Medicine Supply Intelligence**.
- Added deterministic FEFO stockout forecasting engine (`WMA-14`, `Damped Holt`, chronological rolling backtesting, spike detector, empirical residual gating).
- Added batch-level expiry intelligence engine with strict exclusion of `expired`, `quarantined`, and `recalled` stock.
- Added 8-constraint smart redistribution planner, multi-factor scorer, non-double-allocating planner, and atomic transfer workflow state machine.
- Added deduplicated procurement engine netting confirmed POs and planned transfers with shelf-life absorption caps.
- Added isolated what-if scenario simulator and hybrid deterministic + optional verified Gemini AI advisor.
- Built Express 5 REST API with Helmet strict CSP, simulated RBAC boundaries, rate limiting, formula-safe CSV exports, and atomic JSON snapshot persistence.
- Built editorial-light accessible frontend (`/`, `/app/*`, `/404`) with pure SVG charts, synchronized data tables, self-hosted fonts, and full automated test + `axe-core` + contrast suites.
