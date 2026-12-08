import type { AppDeps } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import type { AdvisorOutput } from '../../src/domain/apiSchema.js';
import { createLogger } from '../../src/logger.js';
import { createSupplyAdvisor } from '../../src/services/advisor.js';
import type { LlmSynthesisClient } from '../../src/services/gemini.js';
import { IntelligenceService } from '../../src/services/intelligenceService.js';
import { SupplyChainStore } from '../../src/services/store.js';

export function createTestDeps(options?: {
  llmClient?: LlmSynthesisClient;
  rateLimitPerMinute?: number;
  rateLimitAiPerMinute?: number;
  publicDir?: string;
}): AppDeps {
  const config = loadConfig({
    NODE_ENV: 'test',
    RATE_LIMIT_PER_MINUTE: String(options?.rateLimitPerMinute ?? 1000),
    RATE_LIMIT_AI_PER_MINUTE: String(options?.rateLimitAiPerMinute ?? 100),
  });
  const logger = createLogger(true);
  const store = SupplyChainStore.createSeeded();
  const intelligence = new IntelligenceService(store);
  const llmClient: LlmSynthesisClient = options?.llmClient ?? {
    enabled: false,
    generateStructured: () => Promise.reject(new Error('LLM disabled in test')),
  };
  const advisor = createSupplyAdvisor(store, intelligence, llmClient);
  return {
    config,
    logger,
    store,
    intelligence,
    advisor,
    ...(options?.publicDir ? { publicDir: options.publicDir } : {}),
  };
}

export function createFakeLlmClient(handler: () => Promise<AdvisorOutput>): LlmSynthesisClient {
  return {
    enabled: true,
    generateStructured: () => handler(),
  };
}
