import path from 'node:path';
import express from 'express';
import { correlationMiddleware } from './server/auth.ts';
import { initSchema, seedDatabase } from './server/db.ts';
import { apiRouter } from './server/routes.ts';

async function startServer() {
  initSchema();
  seedDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(correlationMiddleware);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'medisync-api' });
  });

  app.use('/api/v1', apiRouter);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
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

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediSync server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MediSync server:', err);
  process.exit(1);
});
