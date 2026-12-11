// @ts-check
/**
 * Canonical JSDoc typedef mirrors of src/domain/schema.ts and intelligenceTypes.ts
 * used by TypeScript checkJs across public/js/.
 */

/**
 * @typedef {'network_coordinator' | 'facility_pharmacist' | 'procurement_officer' | 'auditor'} Role
 * @typedef {'critical' | 'high' | 'moderate' | 'low'} UrgencyTier
 * @typedef {'proposed' | 'under_review' | 'approved' | 'in_transit' | 'completed' | 'rejected' | 'cancelled'} TransferStatus
 * @typedef {'draft' | 'submitted' | 'confirmed' | 'received' | 'cancelled'} PurchaseOrderStatus
 */

/**
 * @typedef {object} DecisionExplanation
 * @property {string} summary
 * @property {string} whatDetected
 * @property {string} entityContext
 * @property {string[]} triggeredDrivers
 * @property {string} urgencyLabel
 * @property {string} preferredAction
 * @property {string} rationale
 * @property {string[]} alternativesAndConstraints
 * @property {string} estimatedImpact
 * @property {string[]} assumptions
 */

/**
 * @typedef {object} FefoTrajectoryPoint
 * @property {number} dayIndex
 * @property {string} date
 * @property {number} projectedDemand
 * @property {number} projectedInventory
 * @property {number} expiredOnDay
 * @property {number} inboundArrived
 * @property {number | null} lowerBound80
 * @property {number | null} upperBound80
 */

/**
 * @typedef {object} StockoutForecast
 * @property {string} facilityId
 * @property {string} medicineId
 * @property {string} referenceDate
 * @property {number} horizonDays
 * @property {number} usableOnHand
 * @property {number} reservedOnHand
 * @property {number} excludedExpiredOrQuarantined
 * @property {number} incomingConfirmedPoUnits
 * @property {number} incomingApprovedTransferUnits
 * @property {number} safetyStockDays
 * @property {number} safetyStockUnits
 * @property {number} leadTimeDays
 * @property {number} forecastDailyDemand
 * @property {string} modelUsed
 * @property {string} dataQuality
 * @property {number} observedDaysCount
 * @property {number} missingDaysCount
 * @property {boolean} spikeDetected
 * @property {number | null} spikeRatio
 * @property {number | null} spikeZScore
 * @property {number | null} daysOfStockRemaining
 * @property {number | null} exactDaysRemaining
 * @property {string | null} estimatedStockoutDate
 * @property {UrgencyTier} urgency
 * @property {number} expectedShortageUnits
 * @property {string | null} interventionDeadlineDate
 * @property {number | null} stockoutProbability
 * @property {string} calibrationMethod
 * @property {{ windowDays: number; residualCount: number; mae: number | null; rmse: number | null; wape: number | null }} backtest
 * @property {string[]} contributingFactors
 * @property {{ date: string; quantity: number; missing: boolean }[]} observedSeries
 * @property {FefoTrajectoryPoint[]} trajectory
 * @property {DecisionExplanation} explanation
 */

/**
 * @typedef {object} BatchExpiryAssessment
 * @property {string} batchId
 * @property {string} lotNumber
 * @property {string} facilityId
 * @property {string} medicineId
 * @property {string} expiryDate
 * @property {number} daysToExpiry
 * @property {number} quantityOnHand
 * @property {number} reservedQuantity
 * @property {number} availableQuantity
 * @property {'usable' | 'expired' | 'quarantined' | 'recalled'} status
 * @property {string} category
 * @property {number} projectedLocalConsumptionBeforeExpiry
 * @property {number} unitsAtRisk
 * @property {number} estimatedLossUsd
 * @property {string} recommendedAction
 * @property {boolean} excludedFromUsableStock
 * @property {DecisionExplanation} explanation
 */

/**
 * @typedef {object} RedistributionCandidate
 * @property {string} candidateId
 * @property {string} sourceFacilityId
 * @property {string} destinationFacilityId
 * @property {string} medicineId
 * @property {string} batchId
 * @property {string} lotNumber
 * @property {number} quantity
 * @property {number} score
 * @property {number} transitHours
 * @property {string} estimatedArrivalDate
 * @property {number} simulatedTransportCostUsd
 * @property {number} remainingShelfLifeAtArrivalDays
 * @property {number} donorStockBeforeTransfer
 * @property {number} donorRequiredReserve
 * @property {number} donorStockAfterTransfer
 * @property {number | null} recipientDaysBefore
 * @property {number} recipientDaysAfter
 * @property {number} recipientDaysGained
 * @property {number} wastageAvoidedUnits
 * @property {number} wastageAvoidedUsd
 * @property {boolean} arrivesAfterStockoutWarning
 * @property {{ constraint: string; passed: boolean; detail: string }[]} constraints
 * @property {DecisionExplanation} explanation
 */

/**
 * @typedef {object} TransferRecord
 * @property {string} id
 * @property {string} sourceFacilityId
 * @property {string} destinationFacilityId
 * @property {string} medicineId
 * @property {string} batchId
 * @property {string} lotNumber
 * @property {number} quantity
 * @property {TransferStatus} status
 * @property {number} transitHours
 * @property {string} estimatedArrivalDate
 * @property {number} simulatedTransportCostUsd
 * @property {number} remainingShelfLifeAtArrivalDays
 * @property {number} donorStockAfterTransfer
 * @property {number} recipientDaysGained
 * @property {number} wastageAvoidedUnits
 * @property {DecisionExplanation} explanation
 */

/**
 * @typedef {object} RedistributionShortageReport
 * @property {string} destinationFacilityId
 * @property {string} medicineId
 * @property {number} recipientNeedUnits
 * @property {number} resolvedUnits
 * @property {number} unresolvedUnits
 */

/**
 * @typedef {object} ProcurementRecommendation
 * @property {string} recommendationId
 * @property {string} facilityId
 * @property {string} medicineId
 * @property {string} supplierId
 * @property {number} usableOnHand
 * @property {number} incomingConfirmedPoUnits
 * @property {number} approvedInboundTransferUnits
 * @property {number} coveredByRedistributionUnits
 * @property {number} inventoryPosition
 * @property {number} effectivePositionAfterRedistribution
 * @property {number} safetyStockUnits
 * @property {number} reorderPoint
 * @property {number} leadTimeDays
 * @property {number} recommendedOrderQty
 * @property {number} estimatedCostUsd
 * @property {string} suggestedOrderDate
 * @property {string} expectedReplenishmentDate
 * @property {UrgencyTier} urgency
 * @property {string} redistributionEvaluation
 * @property {string} reason
 * @property {DecisionExplanation} explanation
 */

/**
 * @typedef {object} PurchaseOrder
 * @property {string} id
 * @property {string} facilityId
 * @property {string} medicineId
 * @property {string} supplierId
 * @property {number} quantity
 * @property {number} estimatedCostUsd
 * @property {PurchaseOrderStatus} status
 * @property {string} orderDate
 * @property {string} expectedArrivalDate
 * @property {string} reason
 */

/**
 * @typedef {object} InventoryBatch
 * @property {string} id
 * @property {string} lotNumber
 * @property {string} medicineId
 * @property {string} facilityId
 * @property {number} quantityOnHand
 * @property {number} reservedQuantity
 * @property {string} expiryDate
 * @property {string} receivedDate
 * @property {string} storageClass
 * @property {'usable' | 'expired' | 'quarantined' | 'recalled'} status
 */

/**
 * @typedef {object} FacilityHealthEntry
 * @property {{ id: string; code: string; name: string; type: string; region: string; coldStorageEnabled: boolean; coldStorageCapacityUnits: number }} facility
 * @property {number} criticalCount
 * @property {number} highCount
 * @property {number} moderateCount
 * @property {number} healthyCount
 * @property {number} totalUsableUnits
 * @property {number} expiringUnits30d
 * @property {number} excludedUnits
 */

/**
 * @typedef {object} AuditLogEntry
 * @property {string} id
 * @property {string} timestamp
 * @property {string} requestId
 * @property {Role} actorRole
 * @property {string} [actorFacilityId]
 * @property {string} action
 * @property {string} entityType
 * @property {string} entityId
 * @property {string} summary
 */

/**
 * @typedef {object} SessionState
 * @property {Role} role
 * @property {string} facilityId
 * @property {number} horizonDays
 * @property {string} searchQuery
 */

export {};
