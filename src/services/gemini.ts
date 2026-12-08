/**
 * Optional @google/genai client wrapper with v1beta JSON schema output,
 * per-model timeout, thinkingBudget disablement on supported Gemini models,
 * and automatic model failover.
 */

import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { AppError } from '../errors.js';
import type { AppConfig } from '../config.js';
import { AdvisorOutputSchema, type AdvisorOutput } from '../domain/apiSchema.js';

const SUPPORTED_THINKING_MODEL_RE = /^gemini-(2\.5|3\.1)-/;
const TEMPERATURE_GROUNDED = 0.1;

/** Minimal interface implemented by GeminiClient (easily fakeable in tests). */
export interface LlmSynthesisClient {
  readonly enabled: boolean;
  generateStructured(systemInstruction: string, userPrompt: string): Promise<AdvisorOutput>;
}

async function callSingleModel(
  ai: GoogleGenAI,
  model: string,
  params: { systemInstruction: string; userPrompt: string; schemaJson: unknown; timeoutMs: number },
): Promise<AdvisorOutput> {
  const response = await ai.models.generateContent({
    model,
    contents: params.userPrompt,
    config: {
      systemInstruction: params.systemInstruction,
      temperature: TEMPERATURE_GROUNDED,
      responseMimeType: 'application/json',
      responseJsonSchema: params.schemaJson,
      abortSignal: AbortSignal.timeout(params.timeoutMs),
      ...(SUPPORTED_THINKING_MODEL_RE.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  });
  return AdvisorOutputSchema.parse(JSON.parse(response.text ?? ''));
}

export function classifyGeminiFailure(lastError: unknown): AppError {
  const isTimeout =
    lastError instanceof Error && (lastError.name === 'TimeoutError' || lastError.name === 'AbortError');
  const message =
    lastError instanceof Error ? lastError.message : 'Gemini synthesis failed across all configured models.';
  return new AppError(isTimeout ? 'AI_TIMEOUT' : 'AI_UNAVAILABLE', message);
}

/** Creates an optional Gemini structured-output client from AppConfig. */
export function createGeminiClient(config: AppConfig): LlmSynthesisClient {
  if (!config.geminiApiKey) {
    return {
      enabled: false,
      generateStructured: (): Promise<AdvisorOutput> =>
        Promise.reject(new AppError('AI_UNAVAILABLE', 'GEMINI_API_KEY is not configured.')),
    };
  }

  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey, apiVersion: 'v1beta' });
  const models = [config.geminiModel, ...config.geminiFallbackModels.filter((m) => m !== config.geminiModel)];
  const schemaJson = z.toJSONSchema(AdvisorOutputSchema);

  return {
    enabled: true,
    async generateStructured(systemInstruction: string, userPrompt: string): Promise<AdvisorOutput> {
      let lastError: unknown;
      for (const model of models) {
        try {
          return await callSingleModel(ai, model, {
            systemInstruction,
            userPrompt,
            schemaJson,
            timeoutMs: config.geminiTimeoutMs,
          });
        } catch (err) {
          lastError = err;
        }
      }
      throw classifyGeminiFailure(lastError);
    },
  };
}
