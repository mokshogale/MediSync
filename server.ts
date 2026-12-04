import path from 'node:path';
import express from 'express';
import { config } from './backend/config/env.ts';
import { logger } from './backend/config/logger.ts';
import { createApiApp } from './backend/app.ts';
import { initSchema, seedDatabase } from './backend/db.ts';
import { errorHandler } from './backend/middlewares/errorHandler.ts';

async function startServer() {
  initSchema();
  seedDatabase();

  const app = createApiApp();

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(errorHandler);

  app.listen(config.port, '0.0.0.0', () => {
    logger.info('server_started', {
      port: config.port,
      nodeEnv: config.nodeEnv,
      demoLoginEnabled: config.demoLoginEnabled,
    });
  });
}

startServer().catch((err) => {
  logger.error('server_start_failed', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
