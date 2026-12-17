import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { AlertRuleService } from './application/useCases/alertRuleService.js';
import { AuthService } from './application/useCases/authService.js';
import { FeedService } from './application/useCases/feedService.js';
import { IngestService } from './application/useCases/ingestService.js';
import { PollSourceService } from './application/useCases/pollSourceService.js';
import { SourceService } from './application/useCases/sourceService.js';
import { WatchlistService } from './application/useCases/watchlistService.js';
import { JwtTokenService } from './infrastructure/auth/jwtTokenService.js';
import { ScryptPasswordHasher } from './infrastructure/auth/scryptHasher.js';
import { RedisCacheAdapter } from './infrastructure/cache/redisCache.js';
import { loadConfig } from './infrastructure/config/env.js';
import { FeedAdapterRegistry } from './infrastructure/feeds/feedRegistry.js';
import { PostgresReadinessProbe } from './infrastructure/health/postgresProbe.js';
import { RedisReadinessProbe } from './infrastructure/health/redisProbe.js';
import { ShutdownCoordinator } from './infrastructure/lifecycle/shutdownCoordinator.js';
import { PinoLoggerAdapter, createPinoInstance } from './infrastructure/logger/pinoLogger.js';
import { InMemoryMetricsRegistry } from './infrastructure/metrics/inMemoryMetrics.js';
import {
  PrismaAlertHitRepository,
  PrismaAlertRuleRepository,
  PrismaClusterRepository,
  PrismaSourceRepository,
  PrismaUserRepository,
  PrismaWatchlistRepository,
  createPrismaClient,
} from './infrastructure/persistence/prisma/prismaRepositories.js';
import {
  BullMqIngestionQueue,
  PollScheduler,
  createBullMqConnection,
  createPollWorker,
} from './infrastructure/queue/bullmqIngestion.js';
import { RedisSlidingWindowRateLimiter } from './infrastructure/rateLimit/redisRateLimiter.js';
import { RedisPubSubEventBus } from './infrastructure/realtime/redisEventBus.js';
import { createApp } from './transport/http/app.js';
import { attachWebSocketGateway } from './transport/ws/wsGateway.js';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const pinoInstance = createPinoInstance(config.LOG_LEVEL, config.NODE_ENV !== 'production');
  const logger = new PinoLoggerAdapter(pinoInstance);
  const metrics = new InMemoryMetricsRegistry();

  const postgresProbe = new PostgresReadinessProbe(config.DATABASE_URL);
  const redisProbe = new RedisReadinessProbe(config.REDIS_URL);

  const prisma = createPrismaClient(config.DATABASE_URL);
  const redis = new Redis(config.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });
  redis.on('error', () => {});

  const userRepo = new PrismaUserRepository(prisma);
  const sourceRepo = new PrismaSourceRepository(prisma);
  const watchlistRepo = new PrismaWatchlistRepository(prisma);
  const ruleRepo = new PrismaAlertRuleRepository(prisma);
  const clusterRepo = new PrismaClusterRepository(prisma);
  const alertHitRepo = new PrismaAlertHitRepository(prisma);
  const cache = new RedisCacheAdapter(redis, logger);
  const rateLimiter = new RedisSlidingWindowRateLimiter(redis, logger);
  const hasher = new ScryptPasswordHasher();
  const tokens = new JwtTokenService(config.JWT_SECRET);

  const eventBus = new RedisPubSubEventBus(config.REDIS_URL, logger);
  await eventBus.connect().catch((err) => {
    logger.warn('Redis Pub/Sub unavailable on startup; continuing degraded', {
      error: err instanceof Error ? err.message : 'Unknown error',
    });
  });

  const feedRegistry = new FeedAdapterRegistry(config.FEED_MODE);
  const ingestService = new IngestService(
    sourceRepo,
    watchlistRepo,
    ruleRepo,
    clusterRepo,
    alertHitRepo,
    cache,
    eventBus,
    metrics,
  );
  const pollSourceService = new PollSourceService(sourceRepo, feedRegistry, ingestService, logger);

  const queueConn = createBullMqConnection(config.REDIS_URL);
  const workerConn = createBullMqConnection(config.REDIS_URL);
  const pollQueue = new BullMqIngestionQueue(queueConn, logger);
  const pollWorker = createPollWorker(workerConn, pollSourceService, logger);
  const pollScheduler = new PollScheduler(pollSourceService, pollQueue, logger, 30_000);
  pollScheduler.start();

  const shutdown = new ShutdownCoordinator(logger, 10_000);

  const app = createApp({
    logger,
    pinoInstance,
    readinessProbes: [postgresProbe, redisProbe],
    metrics,
    isDraining: () => shutdown.isShuttingDown,
    rateLimit: {
      limiter: rateLimiter,
      windowSeconds: config.RATE_LIMIT_WINDOW_SEC,
      maxRequests: config.RATE_LIMIT_MAX_REQUESTS,
      ingestMaxRequests: config.RATE_LIMIT_INGEST_MAX,
    },
    api: {
      tokens,
      authService: new AuthService(userRepo, hasher, tokens, randomUUID),
      sourceService: new SourceService(sourceRepo),
      watchlistService: new WatchlistService(watchlistRepo, sourceRepo, cache),
      alertRuleService: new AlertRuleService(ruleRepo, watchlistRepo),
      ingestService,
      feedService: new FeedService(clusterRepo, watchlistRepo, alertHitRepo, cache),
      pollSourceService,
    },
  });

  const server = app.listen(config.PORT, () => {
    logger.info('lookOut server listening', {
      port: config.PORT,
      env: config.NODE_ENV,
      feedMode: config.FEED_MODE,
    });
  });

  const wsGateway = attachWebSocketGateway(server, {
    tokens,
    eventBus,
    logger,
  });

  shutdown.register({ name: 'pollScheduler', close: () => pollScheduler.stop() });
  shutdown.register({ name: 'wsGateway', close: () => wsGateway.close() });
  shutdown.register({
    name: 'httpServer',
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  });
  shutdown.register({ name: 'pollWorker', close: () => pollWorker.close() });
  shutdown.register({ name: 'pollQueue', close: () => pollQueue.close() });
  shutdown.register({ name: 'eventBus', close: () => eventBus.close() });
  shutdown.register({ name: 'postgresProbe', close: () => postgresProbe.close() });
  shutdown.register({ name: 'redisProbe', close: () => redisProbe.close() });
  shutdown.register({ name: 'prisma', close: () => prisma.$disconnect() });
  shutdown.register({ name: 'redis', close: () => redis.disconnect() });

  process.on('SIGINT', () => void shutdown.shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown.shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
