import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import type {
  AlertHitRepositoryPort,
  AlertRuleRepositoryPort,
  CachePort,
  ClusterRepositoryPort,
  IngestionQueuePort,
  JobOpeningRepositoryPort,
  LatexResumeRepositoryPort,
  RateLimiterPort,
  ReadinessProbePort,
  RealtimeEventBusPort,
  SourceRepositoryPort,
  UserProfileRepositoryPort,
  UserRepositoryPort,
  WatchlistRepositoryPort,
} from './application/ports/index.js';
import { AlertRuleService } from './application/useCases/alertRuleService.js';
import { AuthService } from './application/useCases/authService.js';
import { FeedService } from './application/useCases/feedService.js';
import { IngestService } from './application/useCases/ingestService.js';
import { JobService } from './application/useCases/jobService.js';
import { PollSourceService } from './application/useCases/pollSourceService.js';
import { ProfileService } from './application/useCases/profileService.js';
import { ResumeService } from './application/useCases/resumeService.js';
import { SourceService } from './application/useCases/sourceService.js';
import { WatchlistService } from './application/useCases/watchlistService.js';
import { JwtTokenService } from './infrastructure/auth/jwtTokenService.js';
import { ScryptPasswordHasher } from './infrastructure/auth/scryptHasher.js';
import { InMemoryCacheAdapter } from './infrastructure/cache/inMemoryCache.js';
import { RedisCacheAdapter } from './infrastructure/cache/redisCache.js';
import { loadConfig } from './infrastructure/config/env.js';
import { FeedAdapterRegistry } from './infrastructure/feeds/feedRegistry.js';
import { InMemoryDependencyProbe } from './infrastructure/health/inMemoryProbe.js';
import { PostgresReadinessProbe } from './infrastructure/health/postgresProbe.js';
import { RedisReadinessProbe } from './infrastructure/health/redisProbe.js';
import { SafeJobPageFetcher } from './infrastructure/jobs/jobPageFetcher.js';
import { OptionalLlmJdExtractor } from './infrastructure/jobs/optionalLlmExtractor.js';
import { ShutdownCoordinator } from './infrastructure/lifecycle/shutdownCoordinator.js';
import { PinoLoggerAdapter, createPinoInstance } from './infrastructure/logger/pinoLogger.js';
import { InMemoryMetricsRegistry } from './infrastructure/metrics/inMemoryMetrics.js';
import {
  InMemoryJobOpeningRepository,
  InMemoryLatexResumeRepository,
  InMemoryUserProfileRepository,
} from './infrastructure/persistence/inMemory/inMemoryJobRepositories.js';
import {
  InMemoryAlertHitRepository,
  InMemoryAlertRuleRepository,
  InMemoryClusterRepository,
  InMemorySourceRepository,
  InMemoryState,
  InMemoryUserRepository,
  InMemoryWatchlistRepository,
} from './infrastructure/persistence/inMemory/inMemoryRepositories.js';
import {
  PrismaJobOpeningRepository,
  PrismaLatexResumeRepository,
  PrismaUserProfileRepository,
} from './infrastructure/persistence/prisma/prismaJobRepositories.js';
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
import { InlineIngestionQueue } from './infrastructure/queue/inlineQueue.js';
import { InMemorySlidingWindowRateLimiter } from './infrastructure/rateLimit/inMemoryRateLimiter.js';
import { RedisSlidingWindowRateLimiter } from './infrastructure/rateLimit/redisRateLimiter.js';
import { InMemoryEventBus } from './infrastructure/realtime/inMemoryEventBus.js';
import { RedisPubSubEventBus } from './infrastructure/realtime/redisEventBus.js';
import { createApp } from './transport/http/app.js';
import { attachWebSocketGateway } from './transport/ws/wsGateway.js';

export interface StartServerOverrides {
  readonly storageMode?: 'prisma' | 'memory';
  readonly feedMode?: 'mock' | 'live';
}

export async function startServer(overrides: StartServerOverrides = {}): Promise<void> {
  const config = loadConfig();
  const storageMode = overrides.storageMode ?? config.STORAGE_MODE;
  const feedMode = overrides.feedMode ?? config.FEED_MODE;

  const pinoInstance = createPinoInstance(config.LOG_LEVEL, config.NODE_ENV !== 'production');
  const logger = new PinoLoggerAdapter(pinoInstance);
  const metrics = new InMemoryMetricsRegistry();
  const shutdown = new ShutdownCoordinator(logger, 10_000);

  let userRepo: UserRepositoryPort;
  let sourceRepo: SourceRepositoryPort;
  let watchlistRepo: WatchlistRepositoryPort;
  let ruleRepo: AlertRuleRepositoryPort;
  let clusterRepo: ClusterRepositoryPort;
  let alertHitRepo: AlertHitRepositoryPort;
  let profileRepo: UserProfileRepositoryPort;
  let resumeRepo: LatexResumeRepositoryPort;
  let jobRepo: JobOpeningRepositoryPort;
  let cache: CachePort;
  let rateLimiter: RateLimiterPort;
  let eventBus: RealtimeEventBusPort;
  let readinessProbes: ReadinessProbePort[];

  const postServerHooks: Array<{ readonly name: string; close(): Promise<void> | void }> = [];

  if (storageMode === 'memory') {
    const state = new InMemoryState();
    userRepo = new InMemoryUserRepository(state);
    sourceRepo = new InMemorySourceRepository(state);
    watchlistRepo = new InMemoryWatchlistRepository(state);
    ruleRepo = new InMemoryAlertRuleRepository(state);
    clusterRepo = new InMemoryClusterRepository(state);
    alertHitRepo = new InMemoryAlertHitRepository(state);
    profileRepo = new InMemoryUserProfileRepository(state);
    resumeRepo = new InMemoryLatexResumeRepository(state);
    jobRepo = new InMemoryJobOpeningRepository(state);
    cache = new InMemoryCacheAdapter();
    rateLimiter = new InMemorySlidingWindowRateLimiter();
    eventBus = new InMemoryEventBus();
    readinessProbes = [new InMemoryDependencyProbe('memory_store', 'up')];
  } else {
    const postgresProbe = new PostgresReadinessProbe(config.DATABASE_URL);
    const redisProbe = new RedisReadinessProbe(config.REDIS_URL);
    const prisma = createPrismaClient(config.DATABASE_URL);
    const redis = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      enableReadyCheck: false,
      connectTimeout: 5000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    redis.on('error', () => {});
    await redis.connect().catch((err) => {
      logger.warn('Redis cache/rate-limit unavailable on startup; failing open until ready', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    });

    userRepo = new PrismaUserRepository(prisma);
    sourceRepo = new PrismaSourceRepository(prisma);
    watchlistRepo = new PrismaWatchlistRepository(prisma);
    ruleRepo = new PrismaAlertRuleRepository(prisma);
    clusterRepo = new PrismaClusterRepository(prisma);
    alertHitRepo = new PrismaAlertHitRepository(prisma);
    profileRepo = new PrismaUserProfileRepository(prisma);
    resumeRepo = new PrismaLatexResumeRepository(prisma);
    jobRepo = new PrismaJobOpeningRepository(prisma);
    cache = new RedisCacheAdapter(redis, logger);
    rateLimiter = new RedisSlidingWindowRateLimiter(redis, logger);

    const redisBus = new RedisPubSubEventBus(config.REDIS_URL, logger);
    await redisBus.connect().catch((err) => {
      logger.warn('Redis Pub/Sub unavailable on startup; continuing degraded', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    });
    eventBus = redisBus;
    readinessProbes = [postgresProbe, redisProbe];

    postServerHooks.push(
      { name: 'postgresProbe', close: () => postgresProbe.close() },
      { name: 'redisProbe', close: () => redisProbe.close() },
      { name: 'prisma', close: () => prisma.$disconnect() },
      { name: 'redis', close: () => redis.disconnect() },
    );
  }

  const hasher = new ScryptPasswordHasher();
  const tokens = new JwtTokenService(config.JWT_SECRET);
  const feedRegistry = new FeedAdapterRegistry(feedMode);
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
  const profileService = new ProfileService(profileRepo);
  const resumeService = new ResumeService(resumeRepo);
  const jobPageFetcher = new SafeJobPageFetcher();
  const llmExtractor = new OptionalLlmJdExtractor({
    provider: config.LLM_PROVIDER,
    apiKey: config.LLM_API_KEY,
    model: config.LLM_MODEL,
    baseUrl: config.LLM_BASE_URL,
  });
  const jobService = new JobService(
    jobRepo,
    profileRepo,
    resumeRepo,
    clusterRepo,
    jobPageFetcher,
    llmExtractor,
    logger,
  );

  let pollQueue: IngestionQueuePort;
  let pollScheduler: PollScheduler;

  if (storageMode === 'memory') {
    pollQueue = new InlineIngestionQueue(pollSourceService, logger);
    pollScheduler = new PollScheduler(pollSourceService, pollQueue, logger, config.POLL_TICK_MS);
  } else {
    const queueConn = createBullMqConnection(config.REDIS_URL);
    const workerConn = createBullMqConnection(config.REDIS_URL);
    pollQueue = new BullMqIngestionQueue(queueConn, logger);
    const pollWorker = createPollWorker(workerConn, pollSourceService, logger);
    pollScheduler = new PollScheduler(pollSourceService, pollQueue, logger, config.POLL_TICK_MS);
    postServerHooks.unshift({ name: 'pollWorker', close: () => pollWorker.close() });
  }
  pollScheduler.start();

  const corsOrigins = config.CORS_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const app = createApp({
    logger,
    pinoInstance,
    readinessProbes,
    metrics,
    isDraining: () => shutdown.isShuttingDown,
    corsOrigins,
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
      profileService,
      resumeService,
      jobService,
    },
  });

  const server = app.listen(config.PORT, () => {
    logger.info('lookOut server listening', {
      port: config.PORT,
      env: config.NODE_ENV,
      feedMode,
      storageMode,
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
  for (const hook of postServerHooks) {
    shutdown.register(hook);
  }
  shutdown.register({ name: 'pollQueue', close: () => pollQueue.close() });
  shutdown.register({ name: 'eventBus', close: () => eventBus.close() });

  process.on('SIGINT', () => void shutdown.shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown.shutdown('SIGTERM'));
}
