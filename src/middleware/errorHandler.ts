/**
 * API 404 handler, request completion structured logger, and central error-to-envelope mapper.
 */

import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, buildErrorEnvelope, httpStatusForCode, type ErrorCode } from '../errors.js';
import type { AppLogger } from '../logger.js';
import { getActor } from './auth.js';
import { getRequestId } from './requestId.js';

/** Logs request completion timing and actor role for /api/* routes. */
export function createRequestLogMiddleware(logger: AppLogger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.originalUrl.startsWith('/api/') || req.originalUrl === '/healthz') {
        logger.info('http_request', {
          requestId: getRequestId(res),
          route: req.path,
          status: res.statusCode,
          latencyMs: Date.now() - start,
          actorRole: getActor(res).role,
        });
      }
    });
    next();
  };
}

/** Handles unmatched /api/* routes with canonical 404 ErrorEnvelope. */
export function apiNotFoundHandler(req: Request, res: Response): void {
  const requestId = getRequestId(res);
  res
    .status(httpStatusForCode('NOT_FOUND'))
    .json(buildErrorEnvelope('NOT_FOUND', `API route not found: ${req.method} ${req.path}`, requestId));
}

function mapBodyParserError(err: unknown): AppError | null {
  if (typeof err === 'object' && err !== null && 'type' in err) {
    const errType = (err as { type?: string }).type;
    if (errType === 'entity.too.large') {
      return new AppError('PAYLOAD_TOO_LARGE', 'Request payload exceeds 5 MB limit.');
    }
    if (errType === 'entity.parse.failed') {
      return new AppError('VALIDATION_ERROR', 'Malformed JSON request body.');
    }
  }
  return null;
}

interface NormalizedError {
  readonly code: ErrorCode;
  readonly message: string;
  readonly details?: { path?: string; message: string }[];
}

function normalizeError(err: unknown): NormalizedError {
  if (err instanceof AppError) {
    return {
      code: err.code,
      message: err.message,
      ...(err.details ? { details: [...err.details] } : {}),
    };
  }
  if (err instanceof ZodError) {
    return {
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed.',
      details: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    };
  }
  const bodyErr = mapBodyParserError(err);
  if (bodyErr) {
    return { code: bodyErr.code, message: bodyErr.message };
  }
  return { code: 'INTERNAL', message: 'An unexpected internal error occurred.' };
}

/** Central Express 5 error handler converting exceptions to canonical ErrorEnvelope. */
export function createErrorHandler(logger: AppLogger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const requestId = getRequestId(res);
    const { code, message, details } = normalizeError(err);
    const status = httpStatusForCode(code);
    logger.error('http_error', { requestId, route: req.path, status, code, actorRole: getActor(res).role });
    res.status(status).json(buildErrorEnvelope(code, message, requestId, details));
  };
}
