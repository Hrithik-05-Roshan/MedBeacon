import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTestDeps } from '../helpers/appFixtures.js';

function parseHeadersFile(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === '/*') {
      continue;
    }
    const idx = trimmed.indexOf(':');
    if (idx > 0) {
      result[trimmed.slice(0, idx).trim().toLowerCase()] = trimmed.slice(idx + 1).trim();
    }
  }
  return result;
}

function normalizeCsp(value: string): string {
  return value
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .sort()
    .join('; ');
}

describe('Security Headers & public/_headers Sync', () => {
  it('matches Helmet CSP and security headers against public/_headers', async () => {
    const app = createApp(createTestDeps());
    const rawHeaders = await fs.readFile(path.resolve(process.cwd(), 'public/_headers'), 'utf8');
    const fileHeaders = parseHeadersFile(rawHeaders);

    const res = await request(app).get('/healthz').set('X-Request-Id', 'req-sync-check');
    expect(res.headers['x-request-id']).toBe('req-sync-check');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(normalizeCsp(String(res.headers['content-security-policy']))).toBe(
      normalizeCsp(fileHeaders['content-security-policy'] ?? ''),
    );
    expect(res.headers['x-content-type-options']).toBe(fileHeaders['x-content-type-options']);
    expect(res.headers['x-frame-options']).toBe(fileHeaders['x-frame-options']);
    expect(res.headers['referrer-policy']).toBe(fileHeaders['referrer-policy']);
    expect(res.headers['strict-transport-security']).toBe(fileHeaders['strict-transport-security']);
    expect(res.headers['permissions-policy']).toBe(fileHeaders['permissions-policy']);
  });
});
