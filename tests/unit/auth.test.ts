import { describe, expect, it } from 'vitest';
import {
  assertCanManageProcurement,
  assertCanMutateFacilityInventory,
  assertCanProposeTransfer,
  assertCanTransitionTransfer,
  assertNetworkCoordinator,
} from '../../src/domain/auth.js';

describe('Simulated RBAC Boundary Enforcement', () => {
  it('allows coordinator full actions and blocks auditor from all mutations', () => {
    const coord = { role: 'network_coordinator' as const };
    const auditor = { role: 'auditor' as const };

    expect(() => {
      assertCanMutateFacilityInventory(coord, 'FAC-A');
    }).not.toThrow();
    expect(() => {
      assertCanTransitionTransfer(coord, 'FAC-B', 'FAC-A', 'approved');
    }).not.toThrow();
    expect(() => {
      assertCanManageProcurement(coord);
    }).not.toThrow();
    expect(() => {
      assertNetworkCoordinator(coord, 'reset');
    }).not.toThrow();

    expect(() => {
      assertCanMutateFacilityInventory(auditor, 'FAC-A');
    }).toThrow();
    expect(() => {
      assertCanProposeTransfer(auditor, 'FAC-B', 'FAC-A');
    }).toThrow();
    expect(() => {
      assertCanTransitionTransfer(auditor, 'FAC-B', 'FAC-A', 'approved');
    }).toThrow();
    expect(() => {
      assertCanManageProcurement(auditor);
    }).toThrow();
    expect(() => {
      assertNetworkCoordinator(auditor, 'import');
    }).toThrow();
  });

  it('scopes facility pharmacist strictly to assigned facility and forbids network approval', () => {
    const pharmA = { role: 'facility_pharmacist' as const, facilityId: 'FAC-A' };
    const procOfficer = { role: 'procurement_officer' as const };

    expect(() => {
      assertCanMutateFacilityInventory(pharmA, 'FAC-A');
    }).not.toThrow();
    expect(() => {
      assertCanMutateFacilityInventory(pharmA, 'FAC-B');
    }).toThrow();
    expect(() => {
      assertCanProposeTransfer(pharmA, 'FAC-B', 'FAC-A');
    }).not.toThrow();
    expect(() => {
      assertCanProposeTransfer(pharmA, 'FAC-B', 'FAC-C');
    }).toThrow();
    expect(() => {
      assertCanTransitionTransfer(pharmA, 'FAC-B', 'FAC-A', 'approved');
    }).toThrow();
    expect(() => {
      assertCanTransitionTransfer(pharmA, 'FAC-B', 'FAC-A', 'completed');
    }).not.toThrow();
    expect(() => {
      assertCanTransitionTransfer(pharmA, 'FAC-B', 'FAC-A', 'in_transit');
    }).toThrow();
    expect(() => {
      assertCanManageProcurement(pharmA);
    }).toThrow();
    expect(() => {
      assertCanManageProcurement(procOfficer);
    }).not.toThrow();
  });
});
