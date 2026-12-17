import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import type { Logger as PinoInstance } from 'pino';
import type { LoggerPort, ReadinessProbePort } from '../../application/ports/index.js';
import { createHealthRouter } from './routes/healthRoutes.js';

export interface CreateAppDeps {
  readonly logger: LoggerPort;
  readonly readinessProbes: readonly ReadinessProbePort[];
  readonly pinoInstance?: PinoInstance;
}

export function createApp(deps: CreateAppDeps): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  if (deps.pinoInstance) {
    app.use(
      pinoHttp({
        logger: deps.pinoInstance,
        customLogLevel(_req, res, err) {
          if (err || res.statusCode >= 500) return 'error';
          if (res.statusCode >= 400) return 'warn';
          return 'info';
        },
      }),
    );
  }

  app.use(
    createHealthRouter({
      logger: deps.logger,
      readinessProbes: deps.readinessProbes,
    }),
  );

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not Found' });
  });

  return app;
}
