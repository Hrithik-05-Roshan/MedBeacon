/**
 * Pure Express 5 application factory with full dependency injection.
 */

import compression from 'compression';
import express, { type Express, type Request, type Response } from 'express';
import type { AppConfig } from './config.js';
import type { AppLogger } from './logger.js';
import { simulatedAuthMiddleware } from './middleware/auth.js';
import { apiNotFoundHandler, createErrorHandler, createRequestLogMiddleware } from './middleware/errorHandler.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import {
  createRateLimiter,
  createSecurityHeadersMiddleware,
  permissionsPolicyMiddleware,
} from './middleware/security.js';
import { createAdvisorRouter } from './routes/advisor.js';
import { createInventoryRouter } from './routes/inventory.js';
import { createMetaRouter } from './routes/meta.js';
import { createNetworkRouter } from './routes/network.js';
import { createProcurementRouter } from './routes/procurement.js';
import { createRedistributionRouter } from './routes/redistribution.js';
import { createReportsRouter } from './routes/reports.js';
import { createSimulationRouter } from './routes/simulation.js';
import type { SupplyAdvisor } from './services/advisor.js';
import type { IntelligenceService } from './services/intelligenceService.js';
import type { SupplyChainStore } from './services/store.js';
import { createStaticSiteRouter } from './staticSite.js';

/** Injected runtime dependencies required by createApp(). */
export interface AppDeps {
  readonly config: AppConfig;
  readonly logger: AppLogger;
  readonly store: SupplyChainStore;
  readonly intelligence: IntelligenceService;
  readonly advisor: SupplyAdvisor;
  readonly publicDir?: string;
}

function mountApiRouters(app: Express, deps: AppDeps): void {
  const apiLimiter = createRateLimiter(deps.config.rateLimitPerMinute, 'API');
  const aiLimiter = createRateLimiter(deps.config.rateLimitAiPerMinute, 'AI Advisor');

  app.use('/api', apiLimiter);
  app.use('/api', express.json({ limit: '5mb' }));
  app.use('/api', createMetaRouter(deps.store, deps.config, deps.advisor));
  app.use('/api', createNetworkRouter(deps.store, deps.intelligence));
  app.use('/api/inventory', createInventoryRouter(deps.store));
  app.use('/api/reports', createReportsRouter(deps.store, deps.intelligence));
  app.use('/api/redistribution', createRedistributionRouter(deps.store, deps.intelligence));
  app.use('/api/procurement', createProcurementRouter(deps.store, deps.intelligence));
  app.use('/api/simulate', createSimulationRouter(deps.store));
  app.use('/api/advisor', aiLimiter, createAdvisorRouter(deps.advisor));
  app.use('/api/{*rest}', apiNotFoundHandler);
}

/** Builds and wires the Express 5 application with middleware, API routers, and static site. */
export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(createSecurityHeadersMiddleware());
  app.use(permissionsPolicyMiddleware);
  app.use(compression());
  app.use(simulatedAuthMiddleware);
  app.use(createRequestLogMiddleware(deps.logger));

  app.get('/healthz', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      version: deps.store.version,
      aiMode: deps.advisor.llmEnabled ? 'gemini_enabled' : 'deterministic_only',
    });
  });

  mountApiRouters(app, deps);
  app.use(createStaticSiteRouter(deps.publicDir));
  app.use(createErrorHandler(deps.logger));
  return app;
}
