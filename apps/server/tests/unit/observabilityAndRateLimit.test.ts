import inject, { type DispatchFunc } from 'light-my-request';
import { describe, expect, it } from 'vitest';
import { InMemoryDependencyProbe } from '../../src/infrastructure/health/inMemoryProbe.js';
import { ShutdownCoordinator } from '../../src/infrastructure/lifecycle/shutdownCoordinator.js';
import { NoopLogger } from '../../src/infrastructure/logger/pinoLogger.js';
import { InMemoryMetricsRegistry } from '../../src/infrastructure/metrics/inMemoryMetrics.js';
import { InMemorySlidingWindowRateLimiter } from '../../src/infrastructure/rateLimit/inMemoryRateLimiter.js';
import { createApp } from '../../src/transport/http/app.js';

describe('InMemorySlidingWindowRateLimiter', () => {
  it('enforces exact sliding-window limits and recovers as timestamps expire', async () => {
    let now = 10_000;
    const limiter = new InMemorySlidingWindowRateLimiter(() => now);

    const r1 = await limiter.consume('user-1', 2, 10);
    const r2 = await limiter.consume('user-1', 2, 10);
    const r3 = await limiter.consume('user-1', 2, 10);

    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);
    expect(r3.allowed).toBe(false);
    expect(r3.retryAfterSeconds).toBe(10);

    now += 10_001;
    const r4 = await limiter.consume('user-1', 2, 10);
    expect(r4.allowed).toBe(true);
    expect(r4.remaining).toBe(1);
  });
});

describe('InMemoryMetricsRegistry & ShutdownCoordinator', () => {
  it('computes counters, gauges, percentile summaries, and Prometheus exposition text', () => {
    const metrics = new InMemoryMetricsRegistry();
    metrics.incrementCounter('ingest_articles_total', { outcome: 'merged_cluster' }, 3);
    metrics.setGauge('active_ws_connections', 12);

    for (const v of [1, 2, 3, 4, 5, 10, 20, 30, 40, 100]) {
      metrics.observeDurationMs('ingest_stage_dedup_cluster_ms', v);
    }

    const snap = metrics.snapshot();
    expect(snap.counters['ingest_articles_total{outcome="merged_cluster"}']).toBe(3);
    expect(snap.gauges.active_ws_connections).toBe(12);
    const hist = snap.histograms.ingest_stage_dedup_cluster_ms!;
    expect(hist.count).toBe(10);
    expect(hist.p50Ms).toBe(5);
    expect(hist.p99Ms).toBe(100);

    const prom = metrics.toPrometheusText();
    expect(prom).toContain('ingest_articles_total{outcome="merged_cluster"} 3');
    expect(prom).toContain('ingest_stage_dedup_cluster_ms_quantile{quantile="0.95"}');
  });

  it('executes shutdown hooks in order, isolates errors, and prevents duplicate runs', async () => {
    const calls: string[] = [];
    const exitCodes: number[] = [];
    const coordinator = new ShutdownCoordinator(new NoopLogger(), 2000, (code) => {
      exitCodes.push(code);
    });

    coordinator.register({ name: 'scheduler', close: () => void calls.push('scheduler') });
    coordinator.register({
      name: 'failing-hook',
      close: () => {
        calls.push('failing-hook');
        throw new Error('simulated close error');
      },
    });
    coordinator.register({ name: 'db', close: () => void calls.push('db') });

    await Promise.all([coordinator.shutdown('SIGINT'), coordinator.shutdown('SIGTERM')]);

    expect(coordinator.isShuttingDown).toBe(true);
    expect(calls).toEqual(['scheduler', 'failing-hook', 'db']);
    expect(exitCodes).toEqual([0]);
  });
});

describe('HTTP observability, correlation IDs, draining readiness, and 429 middleware', () => {
  it('propagates X-Request-Id, serves /metrics and /metrics/json, and reports 503 while draining', async () => {
    const metrics = new InMemoryMetricsRegistry();
    let draining = false;

    const app = createApp({
      logger: new NoopLogger(),
      readinessProbes: [new InMemoryDependencyProbe('postgres', 'up')],
      metrics,
      isDraining: () => draining,
    });
    const dispatch = app as unknown as DispatchFunc;

    const health = await inject(dispatch, {
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'req-trace-123' },
    });
    expect(health.statusCode).toBe(200);
    expect(health.headers['x-request-id']).toBe('req-trace-123');

    const readyUp = await inject(dispatch, { method: 'GET', url: '/ready' });
    expect(readyUp.statusCode).toBe(200);

    draining = true;
    const readyDraining = await inject(dispatch, { method: 'GET', url: '/ready' });
    expect(readyDraining.statusCode).toBe(503);
    expect(readyDraining.json<{ reason: string }>().reason).toBe('shutting_down');

    const prom = await inject(dispatch, { method: 'GET', url: '/metrics' });
    expect(prom.statusCode).toBe(200);
    expect(prom.body).toContain('http_requests_total');

    const jsonMetrics = await inject(dispatch, { method: 'GET', url: '/metrics/json' });
    expect(jsonMetrics.statusCode).toBe(200);
    expect(jsonMetrics.json<{ histograms: Record<string, unknown> }>().histograms).toBeDefined();
  });

  it('enforces 429 RATE_LIMITED with Retry-After and X-RateLimit-* headers when limiter blocks', async () => {
    const { AuthService } = await import('../../src/application/useCases/authService.js');
    const { AlertRuleService } = await import('../../src/application/useCases/alertRuleService.js');
    const { FeedService } = await import('../../src/application/useCases/feedService.js');
    const { IngestService } = await import('../../src/application/useCases/ingestService.js');
    const { SourceService } = await import('../../src/application/useCases/sourceService.js');
    const { WatchlistService } = await import('../../src/application/useCases/watchlistService.js');
    const { JwtTokenService } = await import('../../src/infrastructure/auth/jwtTokenService.js');
    const { ScryptPasswordHasher } = await import('../../src/infrastructure/auth/scryptHasher.js');
    const { InMemoryCacheAdapter } =
      await import('../../src/infrastructure/cache/inMemoryCache.js');
    const {
      InMemoryAlertHitRepository,
      InMemoryAlertRuleRepository,
      InMemoryClusterRepository,
      InMemorySourceRepository,
      InMemoryState,
      InMemoryUserRepository,
      InMemoryWatchlistRepository,
    } = await import('../../src/infrastructure/persistence/inMemory/inMemoryRepositories.js');
    const { randomUUID } = await import('node:crypto');

    const state = new InMemoryState();
    const cache = new InMemoryCacheAdapter();
    const userRepo = new InMemoryUserRepository(state);
    const sourceRepo = new InMemorySourceRepository(state);
    const watchlistRepo = new InMemoryWatchlistRepository(state);
    const ruleRepo = new InMemoryAlertRuleRepository(state);
    const clusterRepo = new InMemoryClusterRepository(state);
    const alertHitRepo = new InMemoryAlertHitRepository(state);
    const tokens = new JwtTokenService('rate-limit-test-secret-32-chars-min');

    const app = createApp({
      logger: new NoopLogger(),
      readinessProbes: [],
      rateLimit: {
        limiter: new InMemorySlidingWindowRateLimiter(() => 1_000_000),
        windowSeconds: 60,
        maxRequests: 2,
        ingestMaxRequests: 1,
      },
      api: {
        tokens,
        authService: new AuthService(userRepo, new ScryptPasswordHasher(), tokens, randomUUID),
        sourceService: new SourceService(sourceRepo),
        watchlistService: new WatchlistService(watchlistRepo, sourceRepo, cache),
        alertRuleService: new AlertRuleService(ruleRepo, watchlistRepo),
        ingestService: new IngestService(
          sourceRepo,
          watchlistRepo,
          ruleRepo,
          clusterRepo,
          alertHitRepo,
          cache,
        ),
        feedService: new FeedService(clusterRepo, watchlistRepo, alertHitRepo, cache),
      },
    });
    const dispatch = app as unknown as DispatchFunc;

    const r1 = await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' });
    const r2 = await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' });
    const r3 = await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' });

    expect(r1.statusCode).toBe(201);
    expect(r1.headers['x-ratelimit-limit']).toBe('2');
    expect(r1.headers['x-ratelimit-remaining']).toBe('1');
    expect(r2.statusCode).toBe(201);
    expect(r2.headers['x-ratelimit-remaining']).toBe('0');
    expect(r3.statusCode).toBe(429);
    expect(r3.headers['retry-after']).toBe('60');
    expect(r3.json<{ error: { code: string } }>().error.code).toBe('RATE_LIMITED');
  });
});
