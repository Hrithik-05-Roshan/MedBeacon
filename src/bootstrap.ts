/**
 * Application dependency bootstrapper assembling store, intelligence cache,
 * optional Gemini client, advisor service, and structured logger from AppConfig.
 */

import type { AppDeps } from './app.js';
import type { AppConfig } from './config.js';
import { createLogger, type AppLogger } from './logger.js';
import { createSupplyAdvisor } from './services/advisor.js';
import { createGeminiClient } from './services/gemini.js';
import { IntelligenceService } from './services/intelligenceService.js';
import { SupplyChainStore } from './services/store.js';

/** Initializes store, intelligence service, and AI advisor from validated config. */
export async function bootstrapAppDeps(config: AppConfig, logger: AppLogger = createLogger()): Promise<AppDeps> {
  const store = await SupplyChainStore.initialize({ dataFilePath: config.dataFilePath });
  const intelligence = new IntelligenceService(store);
  const llmClient = createGeminiClient(config);
  const advisor = createSupplyAdvisor(store, intelligence, llmClient);
  return { config, logger, store, intelligence, advisor };
}
