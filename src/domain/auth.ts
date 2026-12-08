/**
 * Pure simulated RBAC role definitions and authorization assertions.
 * Clearly scoped as decision-support access boundaries for simulated operational roles.
 */

import { AppError } from '../errors.js';
import type { Role, TransferStatus } from './schema.js';

/** Active simulated actor identity extracted from request headers. */
export interface ActorContext {
  readonly role: Role;
  readonly facilityId?: string;
}

/** Human-readable metadata for simulated roles surfaced via /api/config. */
export interface RoleProfile {
  readonly role: Role;
  readonly label: string;
  readonly description: string;
  readonly canMutateInventory: boolean;
  readonly canProposeTransfers: boolean;
  readonly canApproveTransfers: boolean;
  readonly canManageProcurement: boolean;
  readonly canResetDemo: boolean;
}

/** Canonical capability profiles for each simulated MedBeacon role. */
export const ROLE_PROFILES: readonly RoleProfile[] = [
  {
    role: 'network_coordinator',
    label: 'Network Supply Coordinator',
    description: 'Full network visibility; approves transfers, manages procurement, and resets simulated baseline.',
    canMutateInventory: true,
    canProposeTransfers: true,
    canApproveTransfers: true,
    canManageProcurement: true,
    canResetDemo: true,
  },
  {
    role: 'facility_pharmacist',
    label: 'Facility Pharmacist',
    description: 'Scoped to assigned facility; logs local consumption/batches and proposes/acknowledges transfers.',
    canMutateInventory: true,
    canProposeTransfers: true,
    canApproveTransfers: false,
    canManageProcurement: false,
    canResetDemo: false,
  },
  {
    role: 'procurement_officer',
    label: 'Procurement Officer',
    description: 'Reviews, approves, and receives simulated purchase orders across the network.',
    canMutateInventory: false,
    canProposeTransfers: false,
    canApproveTransfers: false,
    canManageProcurement: true,
    canResetDemo: false,
  },
  {
    role: 'auditor',
    label: 'Supply Auditor',
    description: 'Read-only access to forecasts, expiry exposure, redistribution impact, and immutable audit logs.',
    canMutateInventory: false,
    canProposeTransfers: false,
    canApproveTransfers: false,
    canManageProcurement: false,
    canResetDemo: false,
  },
];

function deny(message: string): never {
  throw new AppError('FORBIDDEN', message);
}

/** Ensures actor is authorized to modify inventory at the target facility. */
export function assertCanMutateFacilityInventory(actor: ActorContext, facilityId: string): void {
  if (actor.role === 'network_coordinator') {
    return;
  }
  if (actor.role !== 'facility_pharmacist') {
    deny(`Simulated role '${actor.role}' cannot mutate inventory.`);
  }
  if (!actor.facilityId || actor.facilityId !== facilityId) {
    deny(`Facility pharmacist scope '${actor.facilityId ?? 'unassigned'}' cannot modify '${facilityId}'.`);
  }
}

/** Ensures actor can perform CSV/JSON network-wide inventory import or demo reset. */
export function assertNetworkCoordinator(actor: ActorContext, actionLabel: string): void {
  if (actor.role !== 'network_coordinator') {
    deny(`Simulated role '${actor.role}' is not permitted to ${actionLabel}.`);
  }
}

/** Ensures actor can propose a transfer involving source/destination facilities. */
export function assertCanProposeTransfer(
  actor: ActorContext,
  sourceFacilityId: string,
  destinationFacilityId: string,
): void {
  if (actor.role === 'network_coordinator') {
    return;
  }
  if (actor.role !== 'facility_pharmacist') {
    deny(`Simulated role '${actor.role}' cannot propose redistribution transfers.`);
  }
  const scoped = actor.facilityId;
  if (!scoped || (scoped !== sourceFacilityId && scoped !== destinationFacilityId)) {
    deny(`Facility pharmacist '${scoped ?? 'unassigned'}' can only propose transfers involving their own facility.`);
  }
}

function isPharmacistAllowedTransition(
  scoped: string | undefined,
  sourceFacilityId: string,
  destinationFacilityId: string,
  nextStatus: TransferStatus,
): boolean {
  if (!scoped) {
    return false;
  }
  if (nextStatus === 'in_transit') {
    return scoped === sourceFacilityId;
  }
  if (nextStatus === 'completed') {
    return scoped === destinationFacilityId;
  }
  if (nextStatus === 'under_review' || nextStatus === 'cancelled') {
    return scoped === sourceFacilityId || scoped === destinationFacilityId;
  }
  return false;
}

/** Ensures actor is authorized to transition a transfer into nextStatus. */
export function assertCanTransitionTransfer(
  actor: ActorContext,
  sourceFacilityId: string,
  destinationFacilityId: string,
  nextStatus: TransferStatus,
): void {
  if (actor.role === 'network_coordinator') {
    return;
  }
  if (actor.role !== 'facility_pharmacist') {
    deny(`Simulated role '${actor.role}' cannot transition transfers.`);
  }
  if (nextStatus === 'approved' || nextStatus === 'rejected') {
    deny('Facility pharmacist cannot approve or reject network transfers; Network Coordinator required.');
  }
  if (!isPharmacistAllowedTransition(actor.facilityId, sourceFacilityId, destinationFacilityId, nextStatus)) {
    deny(
      `Facility pharmacist '${actor.facilityId ?? 'unassigned'}' is not authorized to set status '${nextStatus}' on this transfer.`,
    );
  }
}

/** Ensures actor can create or transition simulated purchase orders. */
export function assertCanManageProcurement(actor: ActorContext): void {
  if (actor.role === 'network_coordinator' || actor.role === 'procurement_officer') {
    return;
  }
  deny(`Simulated role '${actor.role}' cannot create or modify simulated purchase orders.`);
}
