import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTestDeps } from '../helpers/appFixtures.js';

describe('Static Site Routing, SPA Fallback & Cache-Control Policy', () => {
  it('serves landing, /app/* SPA fallback, immutable fonts, no-cache HTML, and branded 404.html', async () => {
    const tmpPublic = await fs.mkdtemp(path.join(os.tmpdir(), 'medbeacon-pub-'));
    try {
      await fs.mkdir(path.join(tmpPublic, 'fonts'), { recursive: true });
      await fs.writeFile(path.join(tmpPublic, 'index.html'), '<!doctype html><title>Home</title>', 'utf8');
      await fs.writeFile(path.join(tmpPublic, 'app.html'), '<!doctype html><title>App</title>', 'utf8');
      await fs.writeFile(path.join(tmpPublic, '404.html'), '<!doctype html><title>NotFound</title>', 'utf8');
      await fs.writeFile(path.join(tmpPublic, 'fonts', 'test.woff2'), 'woff2-bytes', 'utf8');

      const app = createApp(createTestDeps({ publicDir: tmpPublic }));

      const home = await request(app).get('/');
      expect(home.status).toBe(200);
      expect(home.headers['cache-control']).toBe('no-cache');

      const spa = await request(app).get('/app/forecasts');
      expect(spa.status).toBe(200);
      expect(spa.text).toContain('App');
      expect(spa.headers['cache-control']).toBe('no-cache');

      const font = await request(app).get('/fonts/test.woff2');
      expect(font.status).toBe(200);
      expect(font.headers['cache-control']).toBe('public, max-age=31536000, immutable');

      const missing = await request(app).get('/does-not-exist');
      expect(missing.status).toBe(404);
      expect(missing.text).toContain('NotFound');
    } finally {
      await fs.rm(tmpPublic, { recursive: true, force: true });
    }
  });
});
