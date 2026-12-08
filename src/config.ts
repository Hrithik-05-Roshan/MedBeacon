/**
 * Zod-validated frozen application configuration loader.
 */

import { z } from 'zod';

const DEFAULT_PORT = 8080;
const MAX_PORT = 65_535;
const DEFAULT_GEMINI_TIMEOUT_MS = 20_000;
const MIN_TIMEOUT_MS = 1000;
const MAX_TIMEOUT_MS = 120_000;
const DEFAULT_RATE_LIMIT = 120;
const DEFAULT_AI_RATE_LIMIT = 10;
const MAX_RATE_LIMIT = 10_000;

const RawEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATA_FILE_PATH: z.string().trim().optional(),
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.1-flash-lite'),
  GEMINI_FALLBACK_MODELS: z.string().trim().default('gemini-3.5-flash-lite,gemini-2.5-flash'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(MIN_TIMEOUT_MS).max(MAX_TIMEOUT_MS).default(DEFAULT_GEMINI_TIMEOUT_MS),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(MAX_RATE_LIMIT).default(DEFAULT_RATE_LIMIT),
  RATE_LIMIT_AI_PER_MINUTE: z.coerce.number().int().min(1).max(MAX_RATE_LIMIT).default(DEFAULT_AI_RATE_LIMIT),
});

/** Validated immutable server runtime configuration. */
export interface AppConfig {
  readonly port: number;
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly dataFilePath: string | null;
  readonly geminiApiKey: string | null;
  readonly geminiModel: string;
  readonly geminiFallbackModels: readonly string[];
  readonly geminiTimeoutMs: number;
  readonly rateLimitPerMinute: number;
  readonly rateLimitAiPerMinute: number;
}

function parseFallbacks(raw: string): readonly string[] {
  return Object.freeze(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0),
  );
}

/** Validates process.env (or supplied env record) and returns a deeply frozen AppConfig. */
export function loadConfig(env: Readonly<Record<string, string | undefined>> = process.env): AppConfig {
  const parsed = RawEnvSchema.parse(env);
  const dataFilePath = parsed.DATA_FILE_PATH && parsed.DATA_FILE_PATH.length > 0 ? parsed.DATA_FILE_PATH : null;
  const geminiApiKey = parsed.GEMINI_API_KEY && parsed.GEMINI_API_KEY.length > 0 ? parsed.GEMINI_API_KEY : null;

  return Object.freeze({
    port: parsed.PORT,
    nodeEnv: parsed.NODE_ENV,
    dataFilePath,
    geminiApiKey,
    geminiModel: parsed.GEMINI_MODEL,
    geminiFallbackModels: parseFallbacks(parsed.GEMINI_FALLBACK_MODELS),
    geminiTimeoutMs: parsed.GEMINI_TIMEOUT_MS,
    rateLimitPerMinute: parsed.RATE_LIMIT_PER_MINUTE,
    rateLimitAiPerMinute: parsed.RATE_LIMIT_AI_PER_MINUTE,
  });
}
