import inject, { type DispatchFunc } from 'light-my-request';
import { describe, expect, it } from 'vitest';
import type { ReadinessProbePort } from '../../src/application/ports/index.js';
import { UpstreamFeedError } from '../../src/application/errors.js';
import type { Request, Response } from 'express';
import {
  SERVICE_NAME,
  evaluateReadiness,
  type LivenessReport,
  type ReadinessReport,
} from '../../src/domain/index.js';
import { InMemoryDependencyProbe } from '../../src/infrastructure/health/inMemoryProbe.js';
import { NoopLogger } from '../../src/infrastructure/logger/pinoLogger.js';
import { createApp } from '../../src/transport/http/app.js';
import { createErrorHandler } from '../../src/transport/http/middleware/errorHandler.js';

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

    const res = await inject(app as unknown as DispatchFunc, { method: 'GET', url: '/health' });
    const body = res.json<LivenessReport>();

    expect(res.statusCode).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.service).toBe(SERVICE_NAME);
    expect(typeof body.uptimeSeconds).toBe('number');
  });

  it('GET /ready returns 200 when all probes succeed and 503 when a probe fails', async () => {
    const pgProbe = new InMemoryDependencyProbe('postgres', 'up');
    const redisProbe = new InMemoryDependencyProbe('redis', 'up');

    const app = createApp({
      logger: new NoopLogger(),
      readinessProbes: [pgProbe, redisProbe],
    });
    const dispatch = app as unknown as DispatchFunc;

    const healthyRes = await inject(dispatch, { method: 'GET', url: '/ready' });
    const healthyBody = healthyRes.json<ReadinessReport>();
    expect(healthyRes.statusCode).toBe(200);
    expect(healthyBody.status).toBe('ready');

    redisProbe.setStatus('down', 'Connection refused');
    const degradedRes = await inject(dispatch, { method: 'GET', url: '/ready' });
    const degradedBody = degradedRes.json<ReadinessReport>();
    expect(degradedRes.statusCode).toBe(503);
    expect(degradedBody.status).toBe('not_ready');
    expect(degradedBody.checks.redis?.status).toBe('down');
    expect(degradedBody.checks.redis?.detail).toBe('Connection refused');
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

    const res = await inject(app as unknown as DispatchFunc, { method: 'GET', url: '/ready' });
    const body = res.json<ReadinessReport>();
    expect(res.statusCode).toBe(503);
    expect(body.status).toBe('not_ready');
    expect(body.checks.redis?.status).toBe('down');
    expect(body.checks.redis?.detail).toBe('Unexpected socket timeout');
  });

  it('maps UpstreamFeedError to HTTP 502 BAD_GATEWAY instead of 500', () => {
    const handler = createErrorHandler(new NoopLogger());
    let statusCode = 0;
    let payload: unknown;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: unknown) {
        payload = body;
        return this;
      },
    } as unknown as Response;

    handler(
      new UpstreamFeedError('Feed HTTP 403 for https://example.com/.rss', { upstreamStatus: 403 }),
      {} as Request,
      res,
      () => {},
    );

    expect(statusCode).toBe(502);
    expect(payload).toEqual({
      error: {
        code: 'BAD_GATEWAY',
        message: 'Feed HTTP 403 for https://example.com/.rss',
        details: { upstreamStatus: 403 },
      },
    });
  });
});
