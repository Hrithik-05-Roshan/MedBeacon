// @ts-check
/**
 * Typed HTTP API client with AbortController timeout, simulated RBAC headers,
 * and canonical ErrorEnvelope parsing.
 */

import { isRecord, str } from '../safe.js';

const REQUEST_TIMEOUT_MS = 15_000;
const HTTP_ERROR_START = 400;

/** Structured error thrown by the MedBeacon frontend API client. */
export class ApiClientError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {string} requestId
   * @param {number} status
   */
  constructor(code, message, requestId, status) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.requestId = requestId;
    this.status = status;
  }
}

/**
 * Builds request headers carrying simulated role and optional facility scope.
 * @param {import('../types.js').SessionState} session
 * @param {boolean} hasBody
 * @returns {Record<string, string>}
 */
function buildHeaders(session, hasBody) {
  /** @type {Record<string, string>} */
  const headers = {
    Accept: 'application/json',
    'X-Demo-Role': session.role,
  };
  if (session.role === 'facility_pharmacist' && session.facilityId) {
    headers['X-Demo-Facility'] = session.facilityId;
  }
  if (hasBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

/**
 * Combines timeout signal with an optional external AbortSignal cleanly.
 * @param {AbortSignal | undefined} outerSignal
 * @returns {{ signal: AbortSignal; cleanup: () => void }}
 */
function combineSignal(outerSignal) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const onOuterAbort = () => {
    controller.abort();
  };
  if (outerSignal) {
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (outerSignal) {
        outerSignal.removeEventListener('abort', onOuterAbort);
      }
    },
  };
}

/**
 * Parses an error envelope response into ApiClientError.
 * @param {Response} res
 * @returns {Promise<ApiClientError>}
 */
async function parseErrorResponse(res) {
  try {
    const body = /** @type {unknown} */ (await res.json());
    if (isRecord(body) && isRecord(body.error)) {
      return new ApiClientError(
        str(body.error.code, 'HTTP_ERROR'),
        str(body.error.message, `Request failed (${String(res.status)})`),
        str(body.error.requestId, 'unknown'),
        res.status,
      );
    }
  } catch {
    return new ApiClientError('HTTP_ERROR', `Request failed (${String(res.status)})`, 'unknown', res.status);
  }
  return new ApiClientError('HTTP_ERROR', `Request failed (${String(res.status)})`, 'unknown', res.status);
}

/**
 * Creates a typed API client bound to window.fetch and session state getter.
 * @param {Window} win
 * @param {() => import('../types.js').SessionState} getSession
 */
export function createApiClient(win, getSession) {
  /** @param {AbortSignal | undefined} sig */
  function throwIfAborted(sig) {
    if (sig?.aborted) {
      const err = new Error('Request aborted');
      err.name = 'AbortError';
      throw err;
    }
  }

  /**
   * @template T
   * @param {string} method
   * @param {string} path
   * @param {unknown} [body]
   * @param {AbortSignal} [outerSignal]
   * @returns {Promise<T>}
   */
  async function requestJson(method, path, body, outerSignal) {
    throwIfAborted(outerSignal);
    const { signal, cleanup } = combineSignal(outerSignal);
    try {
      const hasBody = body !== undefined;
      const res = await win.fetch(path, {
        method,
        headers: buildHeaders(getSession(), hasBody),
        body: hasBody ? JSON.stringify(body) : undefined,
        signal,
      });
      throwIfAborted(outerSignal);
      if (res.status >= HTTP_ERROR_START || !res.ok) {
        throw await parseErrorResponse(res);
      }
      const parsed = /** @type {T} */ (await res.json());
      throwIfAborted(outerSignal);
      return parsed;
    } finally {
      cleanup();
    }
  }

  return {
    /** @template T @param {string} path @param {AbortSignal} [signal] @returns {Promise<T>} */
    get: (path, signal) => requestJson('GET', path, undefined, signal),
    /** @template T @param {string} path @param {unknown} body @param {AbortSignal} [signal] @returns {Promise<T>} */
    post: (path, body, signal) => requestJson('POST', path, body, signal),
  };
}
