# Forecasting & FEFO Math (`src/domain/forecastModels.ts`, `src/domain/fefoTrajectory.ts`)

## 1. Preprocessing (`buildContinuousSeries`)

- Excludes adjustment rows (`isCorrection === true`) and rows after `referenceDate`.
- Builds continuous UTC calendar dates up to trailing 90 days, explicitly preserving `missing: true` versus genuine zero consumption (`quantity: 0`).

## 2. Candidate Models & Selection

- **Dormant (`zero_demand`)**: Trailing 30 non-missing days sum to `0` -> `forecastDailyDemand = 0`, `daysOfStockRemaining = null`, `urgency = 'low'`.
- **Sparse (`sparse_mean`)**: `< 7` observed days -> arithmetic mean, `calibrationMethod = 'insufficient_history'`, `stockoutProbability = null`.
- **WMA-14 (`wma_14`)**: Linear weights $w_i = i$ over trailing $k = \min(14, n)$ observed days.
- **Damped Holt (`damped_holt`)**: $\alpha = 0.35$, $\beta = 0.12$, $\phi = 0.85$.
- **Rolling-Origin Backtest**: When `n >= 21`, evaluates origins $t \in [\max(7, n - 15), n - 2]$ over `1..7` step horizons with strictly causal slices (`observed.slice(0, origin + 1)`), recording `MAE`, `RMSE`, and `WAPE`. Selects `damped_holt` only when `holtWape < wmaWape - 0.005`.

## 3. Demand Spike Detection

Flags `spikeDetected = true` when 7-day mean $\mu_7$ versus pre-spike 30-day baseline ($\mu_{\text{base}}, \sigma_{\text{base}}$) satisfies $\mu_7 / \mu_{\text{base}} \ge 1.35$ AND $(\mu_7 - \mu_{\text{base}}) / \max(\sigma_{\text{base}}, 0.25) \ge 1.75$.

## 4. FEFO Day-by-Day Depletion & Empirical Probability

- Simulates daily `expireLotsForDay`, `addInboundForDay`, and earliest-expiring-first `consumeLotsFefo`.
- Computes `stockoutProbability` via normal exceedance $1 - \Phi((I_{\text{eff}} - \mu_L)/(\text{RMSE}\sqrt{L}))$ ONLY when `residualCount >= 10` and `RMSE > 0`; otherwise withholds (`null`).
