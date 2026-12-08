/**
 * Isolated What-If Scenario Simulation route.
 */

import { Router, type Request, type Response } from 'express';
import { SimulationRequestSchema } from '../domain/apiSchema.js';
import { runScenarioSimulation } from '../domain/simulation.js';
import type { SupplyChainStore } from '../services/store.js';

/** Creates POST /api/simulate route executing pure isolated scenario simulation. */
export function createSimulationRouter(store: SupplyChainStore): Router {
  const router = Router();

  router.post('/', (req: Request, res: Response) => {
    const params = SimulationRequestSchema.parse(req.body);
    const result = runScenarioSimulation(store.getSnapshot(), params);
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  });

  return router;
}
