/**
 * Defensive HTTP security headers (Helmet strict CSP + Permissions-Policy)
 * and per-IP rate limiting middleware returning canonical ErrorEnvelope responses.
 */

import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as helmetNs from 'helmet';
import { buildErrorEnvelope, httpStatusForCode } from '../errors.js';
import { getRequestId } from './requestId.js';

const RATE_WINDOW_MS = 60_000;
const HSTS_MAX_AGE_SECONDS = 31_536_000;

/** Canonical Content-Security-Policy string shared across Helmet and header tests. */
export const CSP_DIRECTIVES = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'"],
  imgSrc: ["'self'", 'data:', 'blob:'],
  connectSrc: ["'self'"],
  fontSrc: ["'self'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  upgradeInsecureRequests: [] as string[],
};

/** Canonical Permissions-Policy header shared across middleware and static _headers. */
export const PERMISSIONS_POLICY_VALUE = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';

/** Creates Helmet security header middleware matching public/_headers. */
export function createSecurityHeadersMiddleware(): RequestHandler {
  return helmetNs.default({
    contentSecurityPolicy: { useDefaults: false, directives: CSP_DIRECTIVES },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: { maxAge: HSTS_MAX_AGE_SECONDS, includeSubDomains: true },
    frameguard: { action: 'deny' },
    noSniff: true,
  });
}

/** Applies strict Permissions-Policy header on all responses. */
export function permissionsPolicyMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Permissions-Policy', PERMISSIONS_POLICY_VALUE);
  next();
}

/** Creates an IP-based rate limiter emitting canonical 429 ErrorEnvelope payloads. */
export function createRateLimiter(maxPerMinute: number, scopeLabel: string): RequestHandler {
  return rateLimit({
    windowMs: RATE_WINDOW_MS,
    limit: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => {
      const requestId = getRequestId(res);
      res
        .status(httpStatusForCode('RATE_LIMITED'))
        .json(buildErrorEnvelope('RATE_LIMITED', `Rate limit exceeded for ${scopeLabel}.`, requestId));
    },
  });
}
