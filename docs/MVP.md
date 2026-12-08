# Minimum Viable Product (MVP) Scope — MedBeacon

## Verification Baseline

The MVP ships complete local execution with zero external API keys or databases:

1. Calibrated synthetic dataset (`createSeedDataset` in `src/data/seedDataset.ts`) demonstrating Facility A `MED-X` 4-day stockout, Facility B `18`-unit near-expiry wastage, `15`-unit redistribution resolving the shortage, Facility D `MED-EPI` procurement-only escalation, Facility E `MED-OXY` cold-chain route rejection, confirmed PO deduplication (`FAC-C` `MED-AMOX`), demand spike (`FAC-D` `MED-AZI`), dormant (`FAC-F` `MED-DORM`), sparse history (`FAC-D` `MED-NEW`), and excluded expired/quarantined lots.
2. Complete REST API (`createApp` in `src/app.ts`) and SPA workspace (`public/app.html`, `public/js/app.js`) across `/`, `/app`, `/app/forecasts`, `/app/inventory`, `/app/facilities/:id`, `/app/expiry`, `/app/redistribution`, `/app/procurement`, `/app/advisor`, `/app/simulate`, `/app/reports`, `/app/methodology`, and `/404`.
3. Full test and accessibility gates (`npm run check`, `npm run build`).
