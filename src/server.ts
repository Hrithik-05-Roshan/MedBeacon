/**
 * Production Node HTTP entrypoint: loads optional .env, validates config,
 * initializes dependencies, starts Express server, and handles SIGTERM/SIGINT gracefully.
 */

import { createApp } from './app.js';
import { bootstrapAppDeps } from './bootstrap.js';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';

const EXIT_CODE_ERROR = 1;

function loadOptionalEnvFile(): void {
  try {
    process.loadEnvFile();
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      throw err;
    }
  }
}

async function main(): Promise<void> {
  loadOptionalEnvFile();
  const config = loadConfig();
  const logger = createLogger();
  const deps = await bootstrapAppDeps(config, logger);
  const app = createApp(deps);

  const server = app.listen(config.port, () => {
    logger.info('server_listening', { route: '/healthz', status: config.port });
  });

  const shutdown = (signal: string): void => {
    logger.info(`shutdown_${signal.toLowerCase()}`);
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => {
    shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    shutdown('SIGINT');
  });
}

main().catch((err: unknown) => {
  const logger = createLogger();
  logger.error('server_startup_failed', {
    code: err instanceof Error ? err.name : 'STARTUP_ERROR',
  });
  process.exit(EXIT_CODE_ERROR);
});
