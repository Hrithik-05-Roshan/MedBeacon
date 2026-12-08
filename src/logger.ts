/**
 * Structured JSON-line logger compatible with Cloud Logging.
 * Writes directly to stdout/stderr without logging secrets or raw payloads.
 */

/** Log severity levels matching Cloud Logging severity names. */
export type LogSeverity = 'INFO' | 'WARNING' | 'ERROR';

/** Structured log entry payload. */
export interface LogRecord {
  readonly severity: LogSeverity;
  readonly timestamp: string;
  readonly message: string;
  readonly requestId?: string;
  readonly route?: string;
  readonly status?: number;
  readonly latencyMs?: number;
  readonly actorRole?: string;
  readonly code?: string;
}

/** Minimal logger abstraction injected into app, services, and bootstrap. */
export interface AppLogger {
  info(message: string, meta?: Omit<LogRecord, 'severity' | 'timestamp' | 'message'>): void;
  warn(message: string, meta?: Omit<LogRecord, 'severity' | 'timestamp' | 'message'>): void;
  error(message: string, meta?: Omit<LogRecord, 'severity' | 'timestamp' | 'message'>): void;
}

function writeLine(
  stream: NodeJS.WriteStream,
  severity: LogSeverity,
  message: string,
  meta?: Omit<LogRecord, 'severity' | 'timestamp' | 'message'>,
): void {
  const entry: LogRecord = {
    severity,
    timestamp: new Date().toISOString(),
    message,
    ...meta,
  };
  stream.write(`${JSON.stringify(entry)}\n`);
}

/** Creates a production JSON-line logger writing INFO/WARNING to stdout and ERROR to stderr. */
export function createLogger(silent = false): AppLogger {
  if (silent) {
    return {
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
    };
  }
  return {
    info: (message, meta) => {
      writeLine(process.stdout, 'INFO', message, meta);
    },
    warn: (message, meta) => {
      writeLine(process.stdout, 'WARNING', message, meta);
    },
    error: (message, meta) => {
      writeLine(process.stderr, 'ERROR', message, meta);
    },
  };
}
