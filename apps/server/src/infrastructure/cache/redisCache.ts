import type { Redis } from 'ioredis';
import type { CachePort, LoggerPort } from '../../application/ports/index.js';

export class RedisCacheAdapter implements CachePort {
  constructor(
    private readonly redis: Redis,
    private readonly logger: LoggerPort,
  ) {}

  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.redis.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch (err) {
      this.logger.warn('Redis cache get failed, falling back to source', {
        key,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', Math.max(1, Math.floor(ttlSeconds)));
    } catch (err) {
      this.logger.warn('Redis cache set failed', {
        key,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch (err) {
      this.logger.warn('Redis cache del failed', {
        key,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  async delByPrefix(prefix: string): Promise<void> {
    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await this.redis.scan(
          cursor,
          'MATCH',
          `${prefix}*`,
          'COUNT',
          100,
        );
        cursor = nextCursor;
        if (keys.length > 0) {
          await this.redis.del(...keys);
        }
      } while (cursor !== '0');
    } catch (err) {
      this.logger.warn('Redis cache prefix invalidation failed', {
        prefix,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }
}
