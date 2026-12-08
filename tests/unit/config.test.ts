import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { createGeminiClient } from '../../src/services/gemini.js';

describe('Configuration Validation & Optional Gemini Client', () => {
  it('loads frozen defaults and parses fallback model lists', () => {
    const cfg = loadConfig({});
    expect(Object.isFrozen(cfg)).toBe(true);
    expect(cfg.port).toBe(8080);
    expect(cfg.geminiApiKey).toBeNull();
    expect(cfg.geminiFallbackModels).toEqual(['gemini-3.5-flash-lite', 'gemini-2.5-flash']);

    const custom = loadConfig({
      PORT: '9090',
      NODE_ENV: 'production',
      DATA_FILE_PATH: ' ./data/test.json ',
      GEMINI_API_KEY: 'test-key',
      GEMINI_FALLBACK_MODELS: 'gemini-2.5-flash, ',
    });
    expect(custom.port).toBe(9090);
    expect(custom.dataFilePath).toBe('./data/test.json');
    expect(custom.geminiFallbackModels).toEqual(['gemini-2.5-flash']);
  });

  it('rejects invalid port and produces disabled Gemini client without API key', async () => {
    expect(() => loadConfig({ PORT: '99999' })).toThrow();
    const disabled = createGeminiClient(loadConfig({}));
    expect(disabled.enabled).toBe(false);
    await expect(disabled.generateStructured('sys', 'user')).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
  });
});
