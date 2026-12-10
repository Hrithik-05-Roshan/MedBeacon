/**
 * Simulated RBAC request resolver reading X-Demo-Role and X-Demo-Facility headers.
 * Explicitly non-production simulated decision-support identity context.
 */

import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors.js';
import { SafeIdSchema } from '../domain/apiSchema.js';
import type { ActorContext } from '../domain/auth.js';
import { RoleSchema } from '../domain/schema.js';
import type { TransactionMeta } from '../services/store.js';
import { getRequestId } from './requestId.js';

const DEFAULT_DEMO_ROLE = 'network_coordinator';

function parseFacilityHeader(req: Request): string | undefined {
  const rawFacility = req.header('X-Demo-Facility')?.trim();
  if (!rawFacility) {
    return undefined;
  }
  if (!SafeIdSchema.safeParse(rawFacility).success) {
    throw new AppError('VALIDATION_ERROR', 'Invalid X-Demo-Facility header value.');
  }
  return rawFacility;
}

/** Parses X-Demo-Role and X-Demo-Facility headers into res.locals.actor. */
export function simulatedAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const rawRole = req.header('X-Demo-Role');
  const parsed = RoleSchema.safeParse(rawRole ? rawRole.trim() : DEFAULT_DEMO_ROLE);

  if (!parsed.success) {
    next(new AppError('VALIDATION_ERROR', `Invalid X-Demo-Role header value: ${String(rawRole)}.`));
    return;
  }

  try {
    const facilityId = parseFacilityHeader(req);
    const actor: ActorContext = { role: parsed.data, ...(facilityId ? { facilityId } : {}) };
    res.locals.actor = actor;
    next();
  } catch (err) {
    next(err);
  }
}

/** Retrieves the resolved simulated ActorContext for the current request. */
export function getActor(res: Response): ActorContext {
  const actor = res.locals.actor as ActorContext | undefined;
  return actor ?? { role: DEFAULT_DEMO_ROLE };
}

/** Builds normalized audit/transaction actor metadata from request locals. */
export function getActorTransactionMeta(res: Response): TransactionMeta {
  const actor = getActor(res);
  return {
    requestId: getRequestId(res),
    actorRole: actor.role,
    ...(actor.facilityId ? { actorFacilityId: actor.facilityId } : {}),
  };
}
