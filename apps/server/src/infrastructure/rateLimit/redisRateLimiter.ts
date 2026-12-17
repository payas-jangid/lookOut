import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type {
  LoggerPort,
  RateLimitDecision,
  RateLimiterPort,
} from '../../application/ports/index.js';

/**
 * Atomic Redis Lua sliding-window log rate limiter backed by Sorted Sets (ZSET).
 * Fails open with a warning if Redis is unreachable so temporary cache outages do not
 * take down core API availability.
 */
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

local cutoff = now - windowMs
redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)

if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestScore = now
  if oldest[2] then
    oldestScore = tonumber(oldest[2])
  end
  return {0, 0, oldestScore + windowMs}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, windowMs)
local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local oldestScore = now
if oldest[2] then
  oldestScore = tonumber(oldest[2])
end
return {1, limit - count - 1, oldestScore + windowMs}
`;

export class RedisSlidingWindowRateLimiter implements RateLimiterPort {
  constructor(
    private readonly redis: Redis,
    private readonly logger: LoggerPort,
  ) {}

  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitDecision> {
    const nowMs = Date.now();
    const windowMs = windowSeconds * 1000;
    const member = `${nowMs}-${randomUUID()}`;

    try {
      const result = (await this.redis.eval(
        SLIDING_WINDOW_LUA,
        1,
        `ratelimit:${key}`,
        String(nowMs),
        String(windowMs),
        String(limit),
        member,
      )) as [number, number, number];

      const allowed = result[0] === 1;
      const remaining = Math.max(0, Number(result[1] ?? 0));
      const resetAtMs = Number(result[2] ?? nowMs + windowMs);

      return {
        allowed,
        limit,
        remaining,
        resetAtMs,
        retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
      };
    } catch (err) {
      this.logger.warn('Redis rate limiter unavailable, failing open', {
        key,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return {
        allowed: true,
        limit,
        remaining: limit,
        resetAtMs: nowMs + windowMs,
        retryAfterSeconds: 0,
      };
    }
  }
}
