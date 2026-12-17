import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { ReadinessProbePort } from '../../src/application/ports/index.js';
import { SERVICE_NAME, evaluateReadiness } from '../../src/domain/index.js';
import { InMemoryDependencyProbe } from '../../src/infrastructure/health/inMemoryProbe.js';
import { NoopLogger } from '../../src/infrastructure/logger/pinoLogger.js';
import { createApp } from '../../src/transport/http/app.js';

describe('evaluateReadiness (domain)', () => {
  it('returns ready when all dependency checks are up', () => {
    const { ready, report } = evaluateReadiness(
      [
        { name: 'postgres', status: 'up', latencyMs: 2 },
        { name: 'redis', status: 'up', latencyMs: 1 },
      ],
      '2026-12-17T00:00:00.000Z',
    );

    expect(ready).toBe(true);
    expect(report.status).toBe('ready');
    expect(report.service).toBe(SERVICE_NAME);
    expect(report.checks.postgres?.status).toBe('up');
    expect(report.checks.redis?.status).toBe('up');
  });

  it('returns not_ready when any check is down or checks list is empty', () => {
    const empty = evaluateReadiness([], '2026-12-17T00:00:00.000Z');
    expect(empty.ready).toBe(false);
    expect(empty.report.status).toBe('not_ready');

    const degraded = evaluateReadiness(
      [
        { name: 'postgres', status: 'up', latencyMs: 2 },
        { name: 'redis', status: 'down', latencyMs: 5, detail: 'ECONNREFUSED' },
      ],
      '2026-12-17T00:00:00.000Z',
    );
    expect(degraded.ready).toBe(false);
    expect(degraded.report.status).toBe('not_ready');
    expect(degraded.report.checks.redis?.detail).toBe('ECONNREFUSED');
  });
});

describe('HTTP health and readiness routes', () => {
  it('GET /health returns 200 with service metadata', async () => {
    const app = createApp({
      logger: new NoopLogger(),
      readinessProbes: [],
    });

    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe(SERVICE_NAME);
    expect(typeof res.body.uptimeSeconds).toBe('number');
  });

  it('GET /ready returns 200 when all probes succeed and 503 when a probe fails', async () => {
    const pgProbe = new InMemoryDependencyProbe('postgres', 'up');
    const redisProbe = new InMemoryDependencyProbe('redis', 'up');

    const app = createApp({
      logger: new NoopLogger(),
      readinessProbes: [pgProbe, redisProbe],
    });

    const healthyRes = await request(app).get('/ready');
    expect(healthyRes.status).toBe(200);
    expect(healthyRes.body.status).toBe('ready');

    redisProbe.setStatus('down', 'Connection refused');
    const degradedRes = await request(app).get('/ready');
    expect(degradedRes.status).toBe(503);
    expect(degradedRes.body.status).toBe('not_ready');
    expect(degradedRes.body.checks.redis.status).toBe('down');
    expect(degradedRes.body.checks.redis.detail).toBe('Connection refused');
  });

  it('GET /ready isolates unexpected probe exceptions as down instead of throwing 500', async () => {
    const throwingProbe: ReadinessProbePort = {
      name: 'redis',
      async check() {
        throw new Error('Unexpected socket timeout');
      },
    };

    const app = createApp({
      logger: new NoopLogger(),
      readinessProbes: [new InMemoryDependencyProbe('postgres', 'up'), throwingProbe],
    });

    const res = await request(app).get('/ready');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('not_ready');
    expect(res.body.checks.redis.status).toBe('down');
    expect(res.body.checks.redis.detail).toBe('Unexpected socket timeout');
  });
});
