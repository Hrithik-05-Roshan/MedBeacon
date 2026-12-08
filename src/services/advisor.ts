/**
 * Hybrid Explainable AI Advisor service.
 * Always computes deterministic grounded truth first, optionally enhances prose
 * via Gemini with strict numeric/entity verification and automatic safe fallback.
 */

import { AppError } from '../errors.js';
import { buildDeterministicAdvisorResponse } from '../domain/explainability.js';
import type { AdvisorQueryResponse } from '../domain/intelligenceTypes.js';
import type { HorizonDays } from '../domain/apiSchema.js';
import {
  ADVISOR_SYSTEM_INSTRUCTION,
  buildBoundedContext,
  buildUserPrompt,
  detectPromptInjection,
  verifyLlmOutputGrounded,
} from './prompt.js';
import type { IntelligenceService } from './intelligenceService.js';
import type { LlmSynthesisClient } from './gemini.js';
import type { SupplyChainStore } from './store.js';

/** Service contract injected into routes/advisor.ts. */
export interface SupplyAdvisor {
  readonly llmEnabled: boolean;
  answerQuery(
    query: string,
    horizonDays: HorizonDays,
    useLlm: boolean,
    requireLlm?: boolean,
  ): Promise<AdvisorQueryResponse>;
}

function fallbackResponse(
  deterministic: ReturnType<typeof buildDeterministicAdvisorResponse>,
  notice: string,
): AdvisorQueryResponse {
  return {
    ...deterministic.output,
    mode: 'deterministic_fallback',
    detectedTopic: deterministic.detectedTopic,
    promptGuardTriggered: false,
    notice,
  };
}

async function synthesizeWithVerification(
  llmClient: LlmSynthesisClient,
  query: string,
  snapshot: ReturnType<IntelligenceService['getSnapshot']>,
  deterministic: ReturnType<typeof buildDeterministicAdvisorResponse>,
): Promise<AdvisorQueryResponse> {
  const contextJson = buildBoundedContext(snapshot);
  const userPrompt = buildUserPrompt(query, contextJson);
  try {
    const llmOutput = await llmClient.generateStructured(ADVISOR_SYSTEM_INSTRUCTION, userPrompt);
    const verification = verifyLlmOutputGrounded(llmOutput, contextJson);
    if (!verification.ok) {
      return fallbackResponse(
        deterministic,
        `LLM output failed grounding verification (${verification.reason}); returned deterministic truth.`,
      );
    }
    return {
      ...llmOutput,
      mode: 'gemini_verified',
      detectedTopic: deterministic.detectedTopic,
      promptGuardTriggered: false,
    };
  } catch {
    return fallbackResponse(
      deterministic,
      'Gemini synthesis unavailable or timed out; served deterministic grounded response.',
    );
  }
}

/** Creates the hybrid deterministic + optional Gemini SupplyAdvisor service. */
export function createSupplyAdvisor(
  store: SupplyChainStore,
  intelligence: IntelligenceService,
  llmClient: LlmSynthesisClient,
): SupplyAdvisor {
  return {
    llmEnabled: llmClient.enabled,
    async answerQuery(
      query: string,
      horizonDays: HorizonDays,
      useLlm: boolean,
      requireLlm = false,
    ): Promise<AdvisorQueryResponse> {
      if (requireLlm && !llmClient.enabled) {
        throw new AppError('AI_UNAVAILABLE', 'GEMINI_API_KEY is not configured on this server.');
      }
      const snapshot = intelligence.getSnapshot(horizonDays);
      const deterministic = buildDeterministicAdvisorResponse(query, store.getSnapshot(), snapshot);
      const promptGuardTriggered = detectPromptInjection(query);

      if (!useLlm || !llmClient.enabled || promptGuardTriggered) {
        return {
          ...deterministic.output,
          mode: 'deterministic',
          detectedTopic: deterministic.detectedTopic,
          promptGuardTriggered,
          ...(promptGuardTriggered
            ? { notice: 'Prompt-injection heuristic triggered; served verified deterministic response.' }
            : {}),
        };
      }
      return synthesizeWithVerification(llmClient, query, snapshot, deterministic);
    },
  };
}
