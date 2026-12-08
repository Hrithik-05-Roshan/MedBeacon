/**
 * Meta, configuration, audit log, and system demo-reset routes.
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { ALLOWED_HORIZONS } from '../domain/apiSchema.js';
import { assertNetworkCoordinator, ROLE_PROFILES } from '../domain/auth.js';
import { EXPIRY_WINDOWS } from '../domain/expiry.js';
import { getActor, getActorTransactionMeta } from '../middleware/auth.js';
import type { SupplyAdvisor } from '../services/advisor.js';
import type { SupplyChainStore } from '../services/store.js';

const CONFIG_CACHE_SECONDS = 300;
const MAX_IMPORT_ROWS = 200;
const MAX_QUERY_LENGTH = 500;
const DEFAULT_AUDIT_LIMIT = 50;
const MAX_AUDIT_LIMIT = 200;

const AuditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_AUDIT_LIMIT).default(DEFAULT_AUDIT_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Creates meta router for /api/config, /api/audit, and /api/system/reset. */
export function createMetaRouter(store: SupplyChainStore, config: AppConfig, advisor: SupplyAdvisor): Router {
  const router = Router();

  router.get('/config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', `public, max-age=${String(CONFIG_CACHE_SECONDS)}`);
    res.json({
      referenceDate: store.getSnapshot().referenceDate,
      roles: ROLE_PROFILES,
      horizons: ALLOWED_HORIZONS,
      expiryWindows: EXPIRY_WINDOWS,
      aiAvailable: advisor.llmEnabled,
      simulatedAuthNotice:
        'Simulated RBAC role context for decision-support workflows only; no clinical actions or live supplier dispatch occur.',
      limits: {
        maxImportRows: MAX_IMPORT_ROWS,
        maxQueryLength: MAX_QUERY_LENGTH,
        rateLimitPerMinute: config.rateLimitPerMinute,
        rateLimitAiPerMinute: config.rateLimitAiPerMinute,
      },
    });
  });

  router.get('/audit', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const query = AuditQuerySchema.parse(req.query);
    const logs = store.getSnapshot().auditLogs;
    res.json({
      entries: logs.slice(query.offset, query.offset + query.limit),
      total: logs.length,
      limit: query.limit,
      offset: query.offset,
    });
  });

  router.post('/system/reset', async (_req: Request, res: Response) => {
    const actor = getActor(res);
    assertNetworkCoordinator(actor, 'reset simulated baseline state');
    await store.resetDemo(getActorTransactionMeta(res));
    const fresh = store.getSnapshot();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok', version: store.version, referenceDate: fresh.referenceDate });
  });

  return router;
}
