# Operational Process Flows — MedBeacon

## 1. HTTP Request & Intelligence Lifecycle

```mermaid
sequenceDiagram
  participant UI as Workspace (/app/*)
  participant MW as Middleware (requestId, helmet, simulatedAuth)
  participant RT as Express Router + Zod
  participant ST as SupplyChainStore (Mutex)
  participant IN as IntelligenceService

  UI->>MW: POST /api/redistribution/:id/transition
  MW->>RT: Resolve X-Demo-Role & X-Request-Id
  RT->>ST: runTransaction() validate RBAC & state machine
  ST-->>ST: Clone draft, reserve batch qty, write AuditLogEntry
  ST-->>RT: Commit & increment store.version
  RT-->>UI: 200 TransferRecord
  UI->>IN: GET /api/forecasts (invalidated cache recomputes snapshot)
  IN-->>UI: Updated FEFO trajectory & days remaining
```

## 2. Transfer State Machine (`src/domain/transferWorkflow.ts`)

- `proposed -> under_review | approved | rejected | cancelled`
- `under_review -> approved | rejected | cancelled`
- `approved -> in_transit | cancelled` (`approved` reserves `batch.reservedQuantity`; `cancelled` releases reservation)
- `in_transit -> completed` (`in_transit` decrements source `quantityOnHand` & `reservedQuantity`; `completed` creates destination lot preserving `lotNumber` and `expiryDate`)
