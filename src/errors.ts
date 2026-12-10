/**
 * Typed error codes, AppError class, and canonical API error envelope builder.
 */

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_INTERNAL = 500;
const HTTP_SERVICE_UNAVAILABLE = 503;
const HTTP_GATEWAY_TIMEOUT = 504;

/** Canonical machine-readable error codes returned by MedBeacon APIs. */
export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'AI_UNAVAILABLE'
  | 'AI_TIMEOUT'
  | 'INTERNAL';

/** Optional validation or contextual detail item attached to an ErrorEnvelope. */
export interface ErrorDetail {
  readonly path?: string;
  readonly message: string;
}

/** Standard canonical JSON error envelope. */
export interface ErrorEnvelope {
  readonly error: {
    readonly code: ErrorCode;
    readonly message: string;
    readonly requestId: string;
    readonly details?: readonly ErrorDetail[];
  };
}

const STATUS_BY_CODE: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_ERROR: HTTP_BAD_REQUEST,
  UNAUTHORIZED: HTTP_UNAUTHORIZED,
  FORBIDDEN: HTTP_FORBIDDEN,
  NOT_FOUND: HTTP_NOT_FOUND,
  CONFLICT: HTTP_CONFLICT,
  PAYLOAD_TOO_LARGE: HTTP_PAYLOAD_TOO_LARGE,
  RATE_LIMITED: HTTP_TOO_MANY_REQUESTS,
  INTERNAL: HTTP_INTERNAL,
  AI_UNAVAILABLE: HTTP_SERVICE_UNAVAILABLE,
  AI_TIMEOUT: HTTP_GATEWAY_TIMEOUT,
};

/** Maps an ErrorCode to its canonical HTTP status code. */
export function httpStatusForCode(code: ErrorCode): number {
  return STATUS_BY_CODE[code];
}

/** Typed domain/application error converted cleanly by errorHandler middleware. */
export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: readonly ErrorDetail[];

  public constructor(code: ErrorCode, message: string, details?: readonly ErrorDetail[]) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = httpStatusForCode(code);
    if (details !== undefined) {
      this.details = details;
    }
  }
}

/** Builds a canonical ErrorEnvelope from error attributes and requestId. */
export function buildErrorEnvelope(
  code: ErrorCode,
  message: string,
  requestId: string,
  details?: readonly ErrorDetail[],
): ErrorEnvelope {
  const payload: ErrorEnvelope['error'] = details
    ? { code, message, requestId, details }
    : { code, message, requestId };
  return { error: payload };
}

/** Returns true when an unknown error value carries an ENOENT filesystem error code. */
export function isEnoentError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 'ENOENT';
}
