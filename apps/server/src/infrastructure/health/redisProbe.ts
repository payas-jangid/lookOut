import { Redis } from 'ioredis';
import type { ReadinessProbePort } from '../../application/ports/index.js';
import type { DependencyCheckResult } from '../../domain/index.js';

export class RedisReadinessProbe implements ReadinessProbePort {
  public readonly name = 'redis';
  private readonly client: Redis;

  constructor(
    redisUrl: string,
    private readonly timeoutMs = 2000,
  ) {
    this.client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: timeoutMs,
      enableOfflineQueue: false,
    });
    // Prevent unhandled error event noise when Redis is temporarily offline
    this.client.on('error', () => {});
  }

  async check(): Promise<DependencyCheckResult> {
    const start = Date.now();
    try {
      if (this.client.status === 'wait') {
        await this.client.connect();
      }
      const pong = await Promise.race([
        this.client.ping(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Redis probe timed out')), this.timeoutMs),
        ),
      ]);
      return {
        name: this.name,
        status: pong === 'PONG' ? 'up' : 'down',
        latencyMs: Date.now() - start,
        ...(pong !== 'PONG' ? { detail: `Unexpected PING response: ${pong}` } : {}),
      };
    } catch (err) {
      return {
        name: this.name,
        status: 'down',
        latencyMs: Date.now() - start,
        detail: err instanceof Error ? err.message : 'Redis check failed',
      };
    }
  }

  async close(): Promise<void> {
    this.client.disconnect();
  }
}
