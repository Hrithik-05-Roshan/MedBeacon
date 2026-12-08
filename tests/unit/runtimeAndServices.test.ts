import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import defaultExpressHandler from '../../src/app.js';
import { bootstrapAppDeps } from '../../src/bootstrap.js';
import { loadConfig } from '../../src/config.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { AppError, buildErrorEnvelope } from '../../src/errors.js';
import { createLogger } from '../../src/logger.js';
import { simulatedAuthMiddleware } from '../../src/middleware/auth.js';
import { apiNotFoundHandler, createErrorHandler } from '../../src/middleware/errorHandler.js';
import { requestIdMiddleware } from '../../src/middleware/requestId.js';
import { createSupplyAdvisor } from '../../src/services/advisor.js';
import { classifyGeminiFailure, createGeminiClient } from '../../src/services/gemini.js';
import { IntelligenceService } from '../../src/services/intelligenceService.js';
import { ADVISOR_SYSTEM_INSTRUCTION, buildBoundedContext, buildUserPrompt } from '../../src/services/prompt.js';
import { SupplyChainStore } from '../../src/services/store.js';

const geminiCalls: { model: string; hasThinking: boolean }[] = [];
let mockGeminiBehavior: 'ok' | 'fail_once' | 'timeout' | 'empty' = 'ok';

vi.mock('@google/genai', () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: ({ model, config }: { model: string; config?: Record<string, unknown> }) => {
        geminiCalls.push({ model, hasThinking: Boolean(config && 'thinkingConfig' in config) });
        if (mockGeminiBehavior === 'fail_once' && geminiCalls.length === 1) {
          return Promise.reject(new Error('Primary model overloaded'));
        }
        if (mockGeminiBehavior === 'timeout') {
          const err = new Error('Deadline exceeded');
          err.name = 'TimeoutError';
          return Promise.reject(err);
        }
        if (mockGeminiBehavior === 'empty') {
          return Promise.resolve({ text: undefined });
        }
        return Promise.resolve({
          text: JSON.stringify({
            answerSummary: 'Gemini summary grounded',
            keyFindings: ['Finding A'],
            citedMetrics: [{ label: 'alerts', value: '3' }],
            recommendedActions: [],
            assumptions: [],
            limitations: [],
          }),
        });
      },
    };
  },
}));

afterEach(() => {
  geminiCalls.length = 0;
  mockGeminiBehavior = 'ok';
});

function buildErrorTestApp(): ReturnType<typeof express> {
  const app = express();
  app.use(requestIdMiddleware);
  app.use(simulatedAuthMiddleware);
  app.use(express.json({ limit: '5kb' }));
  app.post('/echo', (_req, res) => res.json({ ok: true }));
  app.get('/boom-non-error', () => {
    throw new Error('Unhandled failure');
  });
  app.get('/app-err', () => {
    throw new AppError('CONFLICT', 'Locked batch', [{ path: 'batchId', message: 'reserved' }]);
  });
  app.use('/api', apiNotFoundHandler);
  app.use(createErrorHandler(createLogger(true)));
  return app;
}

describe('Bootstrap, Logger, Gemini Client & Store Edge Paths', () => {
  it('bootstraps dependencies with persisted disk store and reloads snapshot state', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'medbeacon-boot-'));
    const dataFilePath = path.join(tmpDir, 'state.json');
    const deps = await bootstrapAppDeps(
      loadConfig({ NODE_ENV: 'test', DATA_FILE_PATH: dataFilePath }),
      createLogger(true),
    );
    expect(deps.store.version).toBe(1);
    await deps.store.runTransaction({ requestId: 'r1', actorRole: 'network_coordinator' }, (draft) => ({
      result: draft.facilities.length,
      audit: { action: 'CHECK', entityType: 'system', entityId: 'seed', summary: 'Persist check' },
    }));

    const reloaded = await SupplyChainStore.initialize({ dataFilePath });
    expect(reloaded.getSnapshot().auditLogs.length).toBeGreaterThan(0);

    const invalidFile = path.join(tmpDir, 'bad.json');
    await fs.writeFile(invalidFile, '{invalid', 'utf8');
    await expect(SupplyChainStore.initialize({ dataFilePath: invalidFile })).rejects.toThrow();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('writes JSON lines to stdout and stderr in active logger mode', () => {
    const outSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const errSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const logger = createLogger(false);
    logger.info('boot_ok', { requestId: 'req-1' });
    logger.warn('rate_warn', { route: '/api/advisor/query' });
    logger.error('fail_err', { code: 'INTERNAL' });
    expect(outSpy).toHaveBeenCalledTimes(2);
    expect(errSpy).toHaveBeenCalledTimes(1);
    const silent = createLogger(true);
    silent.warn('ignored');
    expect(outSpy).toHaveBeenCalledTimes(2);
  });

  it('handles configured Gemini primary, failover, timeout, empty text, and unconfigured errors', async () => {
    const disabled = createGeminiClient(loadConfig({ NODE_ENV: 'test' }));
    await expect(disabled.generateStructured('sys', 'q')).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });

    const client = createGeminiClient(
      loadConfig({
        NODE_ENV: 'test',
        GEMINI_API_KEY: 'test-key',
        GEMINI_MODEL: 'gemini-2.5-flash',
        GEMINI_FALLBACK_MODELS: 'gemini-2.0-flash',
      }),
    );
    const okOut = await client.generateStructured('sys', 'query');
    expect(okOut.answerSummary).toContain('Gemini summary');
    expect(geminiCalls[0]?.hasThinking).toBe(true);

    geminiCalls.length = 0;
    mockGeminiBehavior = 'fail_once';
    const failoverOut = await client.generateStructured('sys', 'query');
    expect(failoverOut.answerSummary).toContain('Gemini summary');
    expect(geminiCalls.map((c) => c.model)).toEqual(['gemini-2.5-flash', 'gemini-2.0-flash']);

    mockGeminiBehavior = 'timeout';
    await expect(client.generateStructured('sys', 'query')).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
    mockGeminiBehavior = 'empty';
    await expect(client.generateStructured('sys', 'query')).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    const fallbackErr = classifyGeminiFailure('raw upstream failure');
    expect(fallbackErr.code).toBe('AI_UNAVAILABLE');
    expect(fallbackErr.message).toBe('Gemini synthesis failed across all configured models.');
  });

  it('exercises errorHandler branches, requestId reuse, and auth defaults', async () => {
    const app = buildErrorTestApp();
    const badJson = await request(app)
      .post('/echo')
      .set('X-Request-Id', 'custom-id')
      .set('X-Demo-Role', 'facility_pharmacist')
      .set('Content-Type', 'application/json')
      .send('{"bad');
    expect(badJson.status).toBe(400);
    expect(badJson.headers['x-request-id']).toBe('custom-id');

    const badRole = await request(app).post('/echo').set('X-Demo-Role', 'unknown_role').send({ ok: true });
    expect(badRole.status).toBe(400);

    const tooLarge = await request(app)
      .post('/echo')
      .set('X-Demo-Role', 'network_coordinator')
      .send({ data: 'x'.repeat(8000) });
    expect(tooLarge.status).toBe(413);
    expect((await request(app).get('/api/missing')).status).toBe(404);
    expect((await request(app).get('/app-err')).status).toBe(409);
    expect((await request(app).get('/boom-non-error')).status).toBe(500);
    expect(buildErrorEnvelope('INTERNAL', 'msg', 'id').error.details).toBeUndefined();
  });

  it('exercises prompt building and additional deterministic advisor topics', async () => {
    const store = SupplyChainStore.createSeeded();
    const svc = new IntelligenceService(store);
    const snap = svc.getSnapshot(30);
    expect(ADVISOR_SYSTEM_INSTRUCTION.length).toBeGreaterThan(20);
    const ctx = buildBoundedContext(snap);
    expect(buildUserPrompt('  check <query>FAC-A</query>  ', ctx)).toContain('&lt;query&gt;FAC-A&lt;/query&gt;');

    const advisor = createSupplyAdvisor(store, svc, createGeminiClient(loadConfig({ NODE_ENV: 'test' })));
    const expiryAns = await advisor.answerQuery('Which batches will expire before being used?', 30, false);
    expect(expiryAns.keyFindings.length).toBeGreaterThan(0);
    const unres = await advisor.answerQuery('Which shortages cannot be resolved by redistribution?', 30, false);
    expect(unres.answerSummary.length).toBeGreaterThan(5);
    expect(createSeedDataset().facilities.length).toBe(6);

    const serverlessHealth = await request(defaultExpressHandler).get('/healthz');
    expect(serverlessHealth.status).toBe(200);
    const serverlessCfg = await request(defaultExpressHandler).get('/api/config');
    expect(serverlessCfg.status).toBe(200);
  });
});
