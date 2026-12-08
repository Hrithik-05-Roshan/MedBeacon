# CLAUDE.md — MedBeacon Developer & Agent Guide

## Architectural Invariants (MUST Enforce)

1. **`src/domain/` MUST remain pure**: Zero filesystem I/O, zero Express imports, zero `@google/genai` imports, zero mutable module globals. All calculations MUST be deterministic given `SupplyChainDataset` and `referenceDate`.
2. **No fabricated intelligence**: Every stockout date, urgency tier, wastage unit, transfer proposal, and simulation delta MUST be computed dynamically from store state and historical time-series. Withhold `stockoutProbability` (`null`) whenever rolling backtest `residualCount < 10`.
3. **Expired/quarantined/recalled exclusion**: Non-usable or expired (`expiryDate <= referenceDate`) batches MUST NEVER be counted toward usable stock, FEFO dispensing, or transfer recommendations.
4. **Network inventory conservation**: `sum(batches.quantityOnHand) + sum(in_transit transfers)` MUST remain strictly conserved across `proposed -> approved -> in_transit -> completed` and `approved -> cancelled`.
5. **Strict frontend CSP & XSS safety**: `public/js/` MUST NOT use `innerHTML`, `outerHTML`, `document.write`, inline `style=""` attributes, or `on*` handlers. Use `textContent` and realm-safe DOM checks (`isDomElement` in `public/js/dom.js`).

## Mandatory Verification Gate

Before concluding any change, run:

```bash
npm run check
npm run build
```

`eslint-disable` comments MUST NOT be added and coverage thresholds in `vitest.config.ts` MUST NOT be lowered.
