import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { runScenarioSimulation } from '../../src/domain/simulation.js';

describe('Isolated What-If Scenario Simulation Engine', () => {
  it('evaluates demand shocks, supplier delays, and route outages without mutating baseline state', () => {
    const base = createSeedDataset();
    const beforeSnapshot = JSON.stringify(base);

    const shockOnly = runScenarioSimulation(base, {
      horizonDays: 30,
      demandMultiplier: 1.5,
      targetMedicineId: 'MED-X',
      supplierDelayDays: 5,
      disabledRouteIds: ['RTE-B-A'],
      additionalTransitHours: 0,
      disabledDonorFacilityIds: [],
      applyRecommendedInterventions: false,
    });

    const withInterventions = runScenarioSimulation(base, {
      horizonDays: 30,
      demandMultiplier: 1.25,
      supplierDelayDays: 0,
      disabledRouteIds: [],
      additionalTransitHours: 4,
      disabledDonorFacilityIds: [],
      safetyStockDaysOverride: 10,
      applyRecommendedInterventions: true,
    });

    expect(JSON.stringify(base)).toBe(beforeSnapshot);
    expect(shockOnly.simulated.totalShortageUnits).toBeGreaterThanOrEqual(shockOnly.baseline.totalShortageUnits);
    expect(withInterventions.deltas.shortageUnitsReduced).toBeGreaterThan(0);
    expect(withInterventions.deltas.expiryWastageUnitsAvoided).toBeGreaterThan(0);
    expect(withInterventions.disclaimer).toContain('live inventory and transfer records remain unchanged');
  });
});
