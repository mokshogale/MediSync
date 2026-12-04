import express from 'express';
import { db } from './db.ts';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.ts';
import {
  correlationMiddleware,
  corsMiddleware,
  securityHeadersMiddleware,
} from './middlewares/security.ts';
import { apiRouter } from './routes.ts';

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(securityHeadersMiddleware);
  app.use(corsMiddleware);
  app.use(express.json({ limit: '1mb' }));
  app.use(correlationMiddleware);

  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({
        status: 'ok',
        service: 'medisync-api',
        db: 'connected',
        uptimeSec: Math.round(process.uptime()),
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        service: 'medisync-api',
        db: 'disconnected',
      });
    }
  });

  app.use('/api/v1', apiRouter);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
