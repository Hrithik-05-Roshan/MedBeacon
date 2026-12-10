/**
 * Static asset server, SPA history fallback for /app/* routes,
 * Cache-Control header policy, and branded 404.html fallback.
 */

import path from 'node:path';
import express, { Router, type Request, type Response } from 'express';

const FONT_MAX_AGE_SECONDS = 31_536_000;
const HTTP_NOT_FOUND = 404;

function applyCacheControl(res: Response, filePath: string): void {
  if (filePath.endsWith('.woff2')) {
    res.setHeader('Cache-Control', `public, max-age=${String(FONT_MAX_AGE_SECONDS)}, immutable`);
    return;
  }
  res.setHeader('Cache-Control', 'no-cache');
}

/** Creates static site Express router serving public/ assets, /app/* shell, and 404.html. */
export function createStaticSiteRouter(publicDir: string = path.resolve(process.cwd(), 'public')): Router {
  const router = Router();
  const appHtmlPath = path.join(publicDir, 'app.html');
  const notFoundHtmlPath = path.join(publicDir, '404.html');

  router.use(
    express.static(publicDir, {
      dotfiles: 'deny',
      etag: true,
      index: ['index.html'],
      setHeaders: (res, filePath) => {
        applyCacheControl(res, filePath);
      },
    }),
  );

  router.get(['/app', '/app/{*rest}'], (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(appHtmlPath);
  });

  router.use((_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.status(HTTP_NOT_FOUND).sendFile(notFoundHtmlPath);
  });

  return router;
}
