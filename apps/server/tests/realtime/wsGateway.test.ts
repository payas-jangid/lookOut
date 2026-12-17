import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { AlertRuleService } from '../../src/application/useCases/alertRuleService.js';
import { AuthService } from '../../src/application/useCases/authService.js';
import { FeedService } from '../../src/application/useCases/feedService.js';
import { IngestService } from '../../src/application/useCases/ingestService.js';
import { PollSourceService } from '../../src/application/useCases/pollSourceService.js';
import { SourceService } from '../../src/application/useCases/sourceService.js';
import { WatchlistService } from '../../src/application/useCases/watchlistService.js';
import { JwtTokenService } from '../../src/infrastructure/auth/jwtTokenService.js';
import { ScryptPasswordHasher } from '../../src/infrastructure/auth/scryptHasher.js';
import { InMemoryCacheAdapter } from '../../src/infrastructure/cache/inMemoryCache.js';
import { FeedAdapterRegistry } from '../../src/infrastructure/feeds/feedRegistry.js';
import { InMemoryDependencyProbe } from '../../src/infrastructure/health/inMemoryProbe.js';
import { NoopLogger } from '../../src/infrastructure/logger/pinoLogger.js';
import {
  InMemoryAlertHitRepository,
  InMemoryAlertRuleRepository,
  InMemoryClusterRepository,
  InMemorySourceRepository,
  InMemoryState,
  InMemoryUserRepository,
  InMemoryWatchlistRepository,
} from '../../src/infrastructure/persistence/inMemory/inMemoryRepositories.js';
import { InMemoryEventBus } from '../../src/infrastructure/realtime/inMemoryEventBus.js';
import { createApp } from '../../src/transport/http/app.js';
import { attachWebSocketGateway } from '../../src/transport/ws/wsGateway.js';

function nextJsonMessage(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for WS message')), 3000);
    ws.once('message', (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(data.toString('utf8')) as Record<string, unknown>);
    });
  });
}

describe('WebSocket Alert Gateway & Source Poll E2E', () => {
  it('authenticates WS clients, enforces per-user isolation, and pushes live alerts on poll', async () => {
    const state = new InMemoryState();
    const cache = new InMemoryCacheAdapter();
    const eventBus = new InMemoryEventBus();
    const logger = new NoopLogger();

    const userRepo = new InMemoryUserRepository(state);
    const sourceRepo = new InMemorySourceRepository(state);
    const watchlistRepo = new InMemoryWatchlistRepository(state);
    const ruleRepo = new InMemoryAlertRuleRepository(state);
    const clusterRepo = new InMemoryClusterRepository(state);
    const alertHitRepo = new InMemoryAlertHitRepository(state);
    const tokens = new JwtTokenService('realtime-test-secret-32-chars-minimum');

    const authService = new AuthService(userRepo, new ScryptPasswordHasher(), tokens, randomUUID);
    const sourceService = new SourceService(sourceRepo);
    const watchlistService = new WatchlistService(watchlistRepo, sourceRepo, cache);
    const alertRuleService = new AlertRuleService(ruleRepo, watchlistRepo);
    const ingestService = new IngestService(
      sourceRepo,
      watchlistRepo,
      ruleRepo,
      clusterRepo,
      alertHitRepo,
      cache,
      eventBus,
    );
    const pollSourceService = new PollSourceService(
      sourceRepo,
      new FeedAdapterRegistry('mock'),
      ingestService,
      logger,
    );

    const app = createApp({
      logger,
      readinessProbes: [new InMemoryDependencyProbe('postgres', 'up')],
      api: {
        tokens,
        authService,
        sourceService,
        watchlistService,
        alertRuleService,
        ingestService,
        feedService: new FeedService(clusterRepo, watchlistRepo, alertHitRepo, cache),
        pollSourceService,
      },
    });

    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const port = (server.address() as AddressInfo).port;
    const wsGateway = attachWebSocketGateway(server, { tokens, eventBus, logger });

    try {
      // Unauthenticated WS upgrade should be rejected
      await expect(
        new Promise<void>((resolve, reject) => {
          const bad = new WebSocket(`ws://127.0.0.1:${port}/ws`);
          bad.once('open', () => reject(new Error('Should not connect without token')));
          bad.once('error', () => resolve());
          bad.once('unexpected-response', () => resolve());
        }),
      ).resolves.toBeUndefined();

      const userA = await authService.createGuestSession();
      const userB = await authService.createGuestSession();

      const src = await sourceService.createSource({
        userId: userA.user.id,
        name: 'r/developersIndia',
        kind: 'REDDIT_RSS',
        url: 'https://reddit.com/r/developersIndia/new/.rss',
      });
      const wl = await watchlistService.createWatchlist({
        userId: userA.user.id,
        name: 'Internships',
      });
      await alertRuleService.createRule({
        userId: userA.user.id,
        watchlistId: wl.id,
        name: 'SWE Internships',
        includeTerms: ['intern', 'oa'],
        excludeTerms: ['unpaid'],
      });

      const wsA = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${userA.accessToken}`);
      const wsB = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${userB.accessToken}`);

      const [helloA, helloB] = await Promise.all([nextJsonMessage(wsA), nextJsonMessage(wsB)]);
      expect(helloA.type).toBe('connected');
      expect(helloA.userId).toBe(userA.user.id);
      expect(helloB.userId).toBe(userB.user.id);

      const receivedA: Array<Record<string, unknown>> = [];
      const receivedB: Array<Record<string, unknown>> = [];
      wsA.on('message', (d) =>
        receivedA.push(JSON.parse(d.toString('utf8')) as Record<string, unknown>),
      );
      wsB.on('message', (d) =>
        receivedB.push(JSON.parse(d.toString('utf8')) as Record<string, unknown>),
      );

      wsA.send(JSON.stringify({ type: 'ping' }));
      await new Promise((r) => setTimeout(r, 30));
      expect(receivedA.some((m) => m.type === 'pong')).toBe(true);

      // Trigger HTTP poll endpoint for User A's source
      const pollRes = await fetch(`http://127.0.0.1:${port}/api/v1/sources/${src.id}/poll`, {
        method: 'POST',
        headers: { authorization: `Bearer ${userA.accessToken}` },
      });
      expect(pollRes.status).toBe(200);

      await new Promise((r) => setTimeout(r, 50));

      const alertsForA = receivedA.filter((m) => m.type === 'alert.created');
      const clustersForA = receivedA.filter((m) => m.type === 'cluster.updated');
      expect(alertsForA).toHaveLength(2);
      expect(clustersForA).toHaveLength(3);
      // User B must NEVER receive User A's clusters or alerts
      expect(receivedB).toHaveLength(0);

      wsA.close();
      wsB.close();
    } finally {
      await wsGateway.close();
      await eventBus.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
