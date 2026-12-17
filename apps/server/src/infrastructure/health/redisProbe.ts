import { Redis } from 'ioredis';
import type { ReadinessProbePort } from '../../application/ports/index.js';
import type { DependencyCheckResult } from '../../domain/index.js';

export class RedisReadinessProbe implements ReadinessProbePort {
  public readonly name = 'redis';
  private client: Redis;

  constructor(
    private readonly redisUrl: string,
    private readonly timeoutMs = 5000,
  ) {
    this.client = this.createClient();
  }

  private createClient(): Redis {
    const client = new Redis(this.redisUrl, {
      lazyConnect: true,
      enableReadyCheck: false,
      maxRetriesPerRequest: 1,
      connectTimeout: this.timeoutMs,
      retryStrategy: (times) => (times <= 1 ? 150 : null),
    });
    // Prevent unhandled error event noise when Redis is temporarily offline
    client.on('error', () => {});
    return client;
  }

  async check(): Promise<DependencyCheckResult> {
    const start = Date.now();
    try {
      if (this.client.status === 'end' || this.client.status === 'close') {
        this.client.disconnect();
        this.client = this.createClient();
      }

      const runPing = async (): Promise<string> => {
        if (this.client.status === 'wait') {
          await this.client.connect();
        }
        return this.client.ping();
      };

      const pong = await Promise.race([
        runPing(),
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
