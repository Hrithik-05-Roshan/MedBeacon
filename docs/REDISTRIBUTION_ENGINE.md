# Smart Redistribution & Optimization Engine (`src/domain/redistribution.ts`)

## 1. Donor Reserve & Recipient Need

- **Recipient Need**: Target coverage window $T_{\text{target}} = \max(\text{leadTime}_R + \text{safetyDays}_R, 14)$, $\text{ROP}_R = \lceil \hat{d}_R L_R \rceil + \text{Safety}_R$, $\text{Need} = \max(0, \max(\lceil \hat{d}_R T_{\text{target}} \rceil, \text{ROP}_R) - \text{Usable}_R - \text{Inbound}_R - \text{Queued}_R)$.
- **Donor Reserve**: $T_{\text{protect}} = \max(L_D, 14)$, $\text{Reserve}_D = \lceil \hat{d}_D T_{\text{protect}} \rceil + \text{Safety}_D$.

## 2. Eight Hard Constraints (`evaluateBatchCandidate`)

1. Exact `medicineId` & `unitOfMeasure` match.
2. Usable batch status (`status === 'usable'`, `expiryDate > referenceDate`, free unreserved qty `> 0`).
3. Cold-chain (`cold_chain_2_8c`) requires `route.supportsColdChain === true` AND `recipient.coldStorageEnabled === true`.
4. Active route and `quantity <= route.maxUnitsPerShipment`.
5. Donor usable stock remaining `>= Reserve_D`.
6. Arrival day `ceil(transitHours / 24)` tracked against recipient stockout day (`arrivesAfterStockoutWarning` flagged if late).
7. Remaining shelf life at arrival `>= 7` days AND quantity capped to recipient consumption capacity before expiry.
8. Greedy network-wide allocation tracks `virtualBatchAllocated` to guarantee zero double allocation.

## 3. Scoring Weights (`src/domain/redistributionScorer.ts`)

$$\text{Score} = 0.35 \cdot S_{\text{wastage}} + 0.30 \cdot S_{\text{transit}} + 0.20 \cdot S_{\text{buffer}} + 0.15 \cdot S_{\text{cost}}$$
