/**
 * Hybrid Explainable AI Decision Center query route.
 */

import { Router, type Request, type Response } from 'express';
import { AdvisorQueryRequestSchema } from '../domain/apiSchema.js';
import type { SupplyAdvisor } from '../services/advisor.js';

/** Creates POST /api/advisor/query router. */
export function createAdvisorRouter(advisor: SupplyAdvisor): Router {
  const router = Router();

  router.post('/query', async (req: Request, res: Response) => {
    const body = AdvisorQueryRequestSchema.parse(req.body);
    const answer = await advisor.answerQuery(body.query, body.horizonDays, body.useLlm, body.requireLlm);
    res.setHeader('Cache-Control', 'no-store');
    res.json(answer);
  });

  return router;
}
