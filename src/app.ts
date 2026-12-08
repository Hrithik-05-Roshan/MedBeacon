/**
 * Pure Express 5 application factory with full dependency injection.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import compression from 'compression';
import express, { type Express, type Request, type Response } from 'express';
import { loadConfig, type AppConfig } from './config.js';
import { createLogger, type AppLogger } from './logger.js';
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
import { createSupplyAdvisor, type SupplyAdvisor } from './services/advisor.js';
import { createGeminiClient } from './services/gemini.js';
import { IntelligenceService } from './services/intelligenceService.js';
import { SupplyChainStore } from './services/store.js';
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

let cachedDefaultApp: Express | null = null;

function getOrCreateDefaultApp(): Express {
  if (!cachedDefaultApp) {
    const config = loadConfig();
    const store = SupplyChainStore.createSeeded();
    const intelligence = new IntelligenceService(store);
    const advisor = createSupplyAdvisor(store, intelligence, createGeminiClient(config));
    cachedDefaultApp = createApp({
      config,
      logger: createLogger(process.env.NODE_ENV === 'test'),
      store,
      intelligence,
      advisor,
    });
  }
  return cachedDefaultApp;
}

/** Default Node HTTP / Express handler entrypoint auto-detected by serverless platforms (e.g., Vercel). */
export default function defaultExpressHandler(req: IncomingMessage, res: ServerResponse): void {
  getOrCreateDefaultApp()(req, res);
}
