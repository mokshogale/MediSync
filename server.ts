import path from 'node:path';
import { createServer, type Server } from 'node:http';
import express from 'express';
import { config } from './backend/config/env.ts';
import { provisionInitialAdminPassword } from './backend/bootstrap.ts';
import { logger } from './backend/config/logger.ts';
import { createApiApp } from './backend/app.ts';
import { initSchema, seedDatabase } from './backend/db.ts';
import { errorHandler } from './backend/middlewares/errorHandler.ts';

function listenOnAvailablePort(server: Server, requestedPort: number, allowFallback: boolean): Promise<number> {
  const lastPort = allowFallback ? Math.min(65535, requestedPort + 20) : requestedPort;

  return new Promise((resolve, reject) => {
    let port = requestedPort;

    const listen = () => {
      const onListening = () => {
        server.off('error', onError);
        resolve(port);
      };

      const onError = (error: NodeJS.ErrnoException) => {
        server.off('listening', onListening);
        if (error.code === 'EADDRINUSE' && port < lastPort) {
          logger.warn('server_port_in_use_trying_next', {
            port,
            nextPort: port + 1,
          });
          port += 1;
          listen();
          return;
        }
        reject(error);
      };

      server.once('listening', onListening);
      server.once('error', onError);
      server.listen(port, '0.0.0.0');
    };

    listen();
  });
}

async function startServer() {
  initSchema();
  seedDatabase();
  const initialAdminPasswordProvisioned = provisionInitialAdminPassword(config.initialAdminPassword);
  if (initialAdminPasswordProvisioned) {
    logger.info('initial_admin_password_provisioned');
  }

  const app = createApiApp();
  const server = createServer(app);

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
      },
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

  const port = await listenOnAvailablePort(server, config.port, !config.isProduction);
  logger.info('server_started', {
    port,
    nodeEnv: config.nodeEnv,
  });
}

startServer().catch((err) => {
  logger.error('server_start_failed', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
