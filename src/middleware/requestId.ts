/**
 * Express middleware assigning a safe X-Request-Id header and requestId property.
 */

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const SAFE_REQUEST_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;

/** Attaches req.requestId and mirrors X-Request-Id on every HTTP response. */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('X-Request-Id');
  const requestId = incoming && SAFE_REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

/** Reads the verified requestId attached by requestIdMiddleware. */
export function getRequestId(res: Response): string {
  const value: unknown = res.locals.requestId;
  return typeof value === 'string' && value.length > 0 ? value : 'unknown';
}
