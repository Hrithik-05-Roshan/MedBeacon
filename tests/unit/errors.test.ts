import { describe, expect, it } from 'vitest';
import { AppError, buildErrorEnvelope, httpStatusForCode } from '../../src/errors.js';

describe('Canonical Error Envelope & AppError', () => {
  it('maps error codes to exact HTTP statuses and builds standard error envelopes', () => {
    expect(httpStatusForCode('VALIDATION_ERROR')).toBe(400);
    expect(httpStatusForCode('FORBIDDEN')).toBe(403);
    expect(httpStatusForCode('NOT_FOUND')).toBe(404);
    expect(httpStatusForCode('CONFLICT')).toBe(409);
    expect(httpStatusForCode('PAYLOAD_TOO_LARGE')).toBe(413);
    expect(httpStatusForCode('RATE_LIMITED')).toBe(429);
    expect(httpStatusForCode('AI_UNAVAILABLE')).toBe(503);
    expect(httpStatusForCode('AI_TIMEOUT')).toBe(504);

    const err = new AppError('CONFLICT', 'State mismatch', [{ path: 'status', message: 'Invalid' }]);
    expect(err.statusCode).toBe(409);
    expect(err.details).toHaveLength(1);
    expect(buildErrorEnvelope('FORBIDDEN', 'Denied', 'req-123')).toEqual({
      error: { code: 'FORBIDDEN', message: 'Denied', requestId: 'req-123' },
    });
  });
});
