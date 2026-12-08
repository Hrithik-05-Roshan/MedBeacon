# Product Requirements Document (PRD) — MedBeacon

## 1. Mission & Problem Statement

Regional healthcare facilities experience preventable medicine stockouts while identical usable units sit idle or near expiration in nearby facilities. MedBeacon MUST provide an integrated, explainable operational decision-support system implementing the closed loop: **Observe -> Predict -> Explain -> Recommend -> Approve -> Simulate -> Monitor**.

## 2. Simulated User Roles (`src/domain/auth.ts`)

- **`network_coordinator`**: Full network visibility; MAY mutate any facility inventory, import CSV/JSON batches, approve/reject transfers, create/transition simulated POs, and reset baseline demo state.
- **`facility_pharmacist`**: Scoped via `X-Demo-Facility`; MAY log dispensing/batches for their assigned facility and propose/dispatch (`in_transit`) or receive (`completed`) transfers involving their facility; MUST NOT approve transfers (`403 FORBIDDEN`).
- **`procurement_officer`**: MAY create and advance simulated purchase orders; MUST NOT mutate batch dispensing directly or approve transfers.
- **`auditor`**: Read-only visibility across all intelligence views and audit trails; MUST NOT execute any state mutation (`403 FORBIDDEN`).

## 3. Mandatory Functional Capabilities

- **M-1 Predictive Stockout Engine (`src/domain/forecasting.ts`)**: Dynamic FEFO trajectory modeling over `14`, `30`, `60`, `90` day horizons with spike detection, dormant/sparse handling, and rolling backtest metrics (`MAE`, `RMSE`, `WAPE`).
- **M-2 Batch Expiry Intelligence (`src/domain/expiry.ts`)**: Configurable `7`/`15`/`30`/`60`/`90` day windows modeling local FEFO absorption and strictly excluding `expired`, `quarantined`, and `recalled` stock.
- **M-3 Smart Resource Redistribution (`src/domain/redistribution.ts`, `src/domain/transferWorkflow.ts`)**: 8 hard constraints, weighted donor scoring, non-double-allocating planner, and atomic transfer workflow state machine.
- **M-4 Intelligent Procurement Planning (`src/domain/procurement.ts`)**: Reorder-point netting confirmed POs and valid redistribution offers to prevent duplicate ordering.
- **M-5 Explainable AI & Decision Center (`src/domain/explainability.ts`, `src/services/advisor.ts`)**: Grounded `DecisionExplanation` on every output and hybrid deterministic + optional Gemini Q&A.
- **M-6 Reproducible 3-Facility Scenario (`src/data/seedDataset.ts`)**: Facility A `MED-X` (`5` units, `~1.28/day` -> 4d stockout), Facility B `MED-X` (`100` units with `40` expiring in `22d` -> `18` at risk), resolving safely via `15`-unit transfer.
