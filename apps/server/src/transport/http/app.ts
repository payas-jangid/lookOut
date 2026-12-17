import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { Logger as PinoInstance } from 'pino';
import type {
  LoggerPort,
  ReadinessProbePort,
  TokenServicePort,
} from '../../application/ports/index.js';
import type { AlertRuleService } from '../../application/useCases/alertRuleService.js';
import type { AuthService } from '../../application/useCases/authService.js';
import type { FeedService } from '../../application/useCases/feedService.js';
import type { IngestService } from '../../application/useCases/ingestService.js';
import type { PollSourceService } from '../../application/useCases/pollSourceService.js';
import type { SourceService } from '../../application/useCases/sourceService.js';
import type { WatchlistService } from '../../application/useCases/watchlistService.js';
import { createAuthMiddleware } from './middleware/authMiddleware.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { openApiSpec } from './openapi.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createFeedRouter } from './routes/feedRoutes.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createSourceRouter } from './routes/sourceRoutes.js';
import { createWatchlistRouter } from './routes/watchlistRoutes.js';

export interface ApiServices {
  readonly tokens: TokenServicePort;
  readonly authService: AuthService;
  readonly sourceService: SourceService;
  readonly watchlistService: WatchlistService;
  readonly alertRuleService: AlertRuleService;
  readonly ingestService: IngestService;
  readonly feedService: FeedService;
  readonly pollSourceService?: PollSourceService;
}

export interface CreateAppDeps {
  readonly logger: LoggerPort;
  readonly readinessProbes: readonly ReadinessProbePort[];
  readonly pinoInstance?: PinoInstance;
  readonly api?: ApiServices;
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

  app.get('/openapi.json', (_req, res) => {
    res.status(200).json(openApiSpec);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  if (deps.api) {
    const requireAuth = createAuthMiddleware(deps.api.tokens);
    const v1 = express.Router();

    v1.use('/auth', createAuthRouter(deps.api.authService, deps.api.tokens));
    v1.use(
      '/sources',
      requireAuth,
      createSourceRouter(deps.api.sourceService, deps.api.pollSourceService),
    );
    v1.use(
      '/',
      requireAuth,
      createWatchlistRouter(deps.api.watchlistService, deps.api.alertRuleService),
    );
    v1.use('/', requireAuth, createFeedRouter(deps.api.feedService, deps.api.ingestService));

    app.use('/api/v1', v1);
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  app.use(createErrorHandler(deps.logger));

  return app;
}
