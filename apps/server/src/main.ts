import 'dotenv/config';
import { loadConfig } from './infrastructure/config/env.js';
import { PostgresReadinessProbe } from './infrastructure/health/postgresProbe.js';
import { RedisReadinessProbe } from './infrastructure/health/redisProbe.js';
import { PinoLoggerAdapter, createPinoInstance } from './infrastructure/logger/pinoLogger.js';
import { createApp } from './transport/http/app.js';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const pinoInstance = createPinoInstance(config.LOG_LEVEL, config.NODE_ENV !== 'production');
  const logger = new PinoLoggerAdapter(pinoInstance);

  const postgresProbe = new PostgresReadinessProbe(config.DATABASE_URL);
  const redisProbe = new RedisReadinessProbe(config.REDIS_URL);

  const app = createApp({
    logger,
    pinoInstance,
    readinessProbes: [postgresProbe, redisProbe],
  });

  const server = app.listen(config.PORT, () => {
    logger.info('PulseSieve server listening', {
      port: config.PORT,
      env: config.NODE_ENV,
      feedMode: config.FEED_MODE,
    });
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Received shutdown signal, draining connections', { signal });

    server.close(async () => {
      await Promise.allSettled([postgresProbe.close(), redisProbe.close()]);
      logger.info('Graceful shutdown complete');
      process.exit(0);
    });

    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
