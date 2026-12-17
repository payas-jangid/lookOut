import pg from 'pg';
import type { ReadinessProbePort } from '../../application/ports/index.js';
import type { DependencyCheckResult } from '../../domain/index.js';

const { Pool } = pg;

export class PostgresReadinessProbe implements ReadinessProbePort {
  public readonly name = 'postgres';
  private readonly pool: pg.Pool;

  constructor(
    connectionString: string,
    private readonly timeoutMs = 2000,
  ) {
    this.pool = new Pool({
      connectionString,
      max: 2,
      connectionTimeoutMillis: timeoutMs,
      idleTimeoutMillis: 10000,
    });
  }

  async check(): Promise<DependencyCheckResult> {
    const start = Date.now();
    try {
      await Promise.race([
        this.pool.query('SELECT 1'),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Postgres probe timed out')), this.timeoutMs),
        ),
      ]);
      return {
        name: this.name,
        status: 'up',
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      return {
        name: this.name,
        status: 'down',
        latencyMs: Date.now() - start,
        detail: err instanceof Error ? err.message : 'Postgres check failed',
      };
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
