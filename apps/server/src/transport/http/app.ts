import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { Logger as PinoInstance } from 'pino';
import type {
  LoggerPort,
  MetricsPort,
  RateLimiterPort,
  ReadinessProbePort,
  TokenServicePort,
} from '../../application/ports/index.js';
import type { AlertRuleService } from '../../application/useCases/alertRuleService.js';
import type { AuthService } from '../../application/useCases/authService.js';
import type { FeedService } from '../../application/useCases/feedService.js';
import type { IngestService } from '../../application/useCases/ingestService.js';
import type { JobService } from '../../application/useCases/jobService.js';
import type { PollSourceService } from '../../application/useCases/pollSourceService.js';
import type { ProfileService } from '../../application/useCases/profileService.js';
import type { ResumeService } from '../../application/useCases/resumeService.js';
import type { SourceService } from '../../application/useCases/sourceService.js';
import type { WatchlistService } from '../../application/useCases/watchlistService.js';
import { createAuthMiddleware } from './middleware/authMiddleware.js';
import { correlationIdMiddleware, type CorrelatedRequest } from './middleware/correlationId.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { createRateLimitMiddleware } from './middleware/rateLimitMiddleware.js';
import { openApiSpec } from './openapi.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createFeedRouter } from './routes/feedRoutes.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createJobRouter } from './routes/jobRoutes.js';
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
  readonly profileService?: ProfileService;
  readonly resumeService?: ResumeService;
  readonly jobService?: JobService;
}

export interface RateLimitConfig {
  readonly limiter: RateLimiterPort;
  readonly windowSeconds: number;
  readonly maxRequests: number;
  readonly ingestMaxRequests: number;
}

export interface CreateAppDeps {
  readonly logger: LoggerPort;
  readonly readinessProbes: readonly ReadinessProbePort[];
  readonly pinoInstance?: PinoInstance;
  readonly api?: ApiServices;
  readonly metrics?: MetricsPort;
  readonly rateLimit?: RateLimitConfig;
  readonly isDraining?: () => boolean;
  readonly corsOrigins?: readonly string[];
}

export function createApp(deps: CreateAppDeps): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(correlationIdMiddleware);

  if (deps.corsOrigins && deps.corsOrigins.length > 0) {
    const allowed = new Set(deps.corsOrigins);
    const allowAll = allowed.has('*');
    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin && (allowAll || allowed.has(origin))) {
        res.setHeader('Access-Control-Allow-Origin', allowAll ? '*' : origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Request-Id');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).send();
        return;
      }
      next();
    });
  }

  app.use(express.json({ limit: '1mb' }));

  if (deps.metrics) {
    const metrics = deps.metrics;
    app.use((req, res, next) => {
      const start = performance.now();
      res.on('finish', () => {
        const durationMs = performance.now() - start;
        const routePath =
          typeof req.route?.path === 'string'
            ? `${req.baseUrl}${req.route.path}`
            : req.path || 'unknown';
        metrics.incrementCounter('http_requests_total', {
          method: req.method,
          status: String(res.statusCode),
        });
        metrics.observeDurationMs('http_request_duration_ms', durationMs, {
          method: req.method,
          route: routePath,
        });
      });
      next();
    });
  }

  if (deps.pinoInstance) {
    app.use(
      pinoHttp({
        logger: deps.pinoInstance,
        genReqId: (req) => (req as CorrelatedRequest).correlationId ?? 'unknown',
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
      isDraining: deps.isDraining,
    }),
  );

  if (deps.metrics) {
    const metrics = deps.metrics;
    app.get('/metrics', (_req, res) => {
      res.status(200).type('text/plain; version=0.0.4').send(metrics.toPrometheusText());
    });
    app.get('/metrics/json', (_req, res) => {
      res.status(200).json(metrics.snapshot());
    });
  }

  app.get('/openapi.json', (_req, res) => {
    res.status(200).json(openApiSpec);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  if (deps.api) {
    const requireAuth = createAuthMiddleware(deps.api.tokens);
    const v1 = express.Router();

    const generalLimit = deps.rateLimit
      ? createRateLimitMiddleware({
          limiter: deps.rateLimit.limiter,
          bucket: 'api',
          limit: deps.rateLimit.maxRequests,
          windowSeconds: deps.rateLimit.windowSeconds,
        })
      : undefined;

    const ingestLimit = deps.rateLimit
      ? createRateLimitMiddleware({
          limiter: deps.rateLimit.limiter,
          bucket: 'ingest',
          limit: deps.rateLimit.ingestMaxRequests,
          windowSeconds: deps.rateLimit.windowSeconds,
        })
      : undefined;

    if (generalLimit) {
      v1.use('/auth', generalLimit, createAuthRouter(deps.api.authService, deps.api.tokens));
    } else {
      v1.use('/auth', createAuthRouter(deps.api.authService, deps.api.tokens));
    }

    const authed = express.Router();
    authed.use(requireAuth);
    if (generalLimit) {
      authed.use(generalLimit);
    }
    if (ingestLimit) {
      authed.post('/ingest/batch', ingestLimit);
      authed.post('/sources/:id/poll', ingestLimit);
      authed.post('/jobs/analyze', ingestLimit);
    }

    authed.use('/sources', createSourceRouter(deps.api.sourceService, deps.api.pollSourceService));
    authed.use('/', createWatchlistRouter(deps.api.watchlistService, deps.api.alertRuleService));
    authed.use('/', createFeedRouter(deps.api.feedService, deps.api.ingestService));
    if (deps.api.profileService && deps.api.resumeService && deps.api.jobService) {
      authed.use(
        '/',
        createJobRouter(deps.api.profileService, deps.api.resumeService, deps.api.jobService),
      );
    }

    v1.use('/', authed);
    app.use('/api/v1', v1);
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  app.use(createErrorHandler(deps.logger));

  return app;
}
