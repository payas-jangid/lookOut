import { randomUUID } from 'node:crypto';
import inject, { type DispatchFunc } from 'light-my-request';
import { describe, expect, it } from 'vitest';
import { AlertRuleService } from '../../src/application/useCases/alertRuleService.js';
import { AuthService } from '../../src/application/useCases/authService.js';
import { FeedService } from '../../src/application/useCases/feedService.js';
import { IngestService } from '../../src/application/useCases/ingestService.js';
import { SourceService } from '../../src/application/useCases/sourceService.js';
import { WatchlistService } from '../../src/application/useCases/watchlistService.js';
import { JwtTokenService } from '../../src/infrastructure/auth/jwtTokenService.js';
import { ScryptPasswordHasher } from '../../src/infrastructure/auth/scryptHasher.js';
import { InMemoryCacheAdapter } from '../../src/infrastructure/cache/inMemoryCache.js';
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
import { createApp } from '../../src/transport/http/app.js';

function buildTestApp() {
  const state = new InMemoryState();
  const cache = new InMemoryCacheAdapter();
  const userRepo = new InMemoryUserRepository(state);
  const sourceRepo = new InMemorySourceRepository(state);
  const watchlistRepo = new InMemoryWatchlistRepository(state);
  const ruleRepo = new InMemoryAlertRuleRepository(state);
  const clusterRepo = new InMemoryClusterRepository(state);
  const alertHitRepo = new InMemoryAlertHitRepository(state);
  const hasher = new ScryptPasswordHasher();
  const tokens = new JwtTokenService('test-jwt-secret-at-least-32-chars-long');

  const app = createApp({
    logger: new NoopLogger(),
    readinessProbes: [new InMemoryDependencyProbe('postgres', 'up')],
    api: {
      tokens,
      authService: new AuthService(userRepo, hasher, tokens, randomUUID),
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

  return app as unknown as DispatchFunc;
}

describe('REST API v1 integration tests', () => {
  it('serves OpenAPI specification at /openapi.json', async () => {
    const dispatch = buildTestApp();
    const res = await inject(dispatch, { method: 'GET', url: '/openapi.json' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ openapi: string; paths: Record<string, unknown> }>();
    expect(body.openapi).toBe('3.0.3');
    expect(body.paths['/api/v1/feed']).toBeDefined();
  });

  it('supports registration, login, guest auth, and token protection', async () => {
    const dispatch = buildTestApp();

    const unauth = await inject(dispatch, { method: 'GET', url: '/api/v1/auth/me' });
    expect(unauth.statusCode).toBe(401);

    const reg = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'payas@example.com', username: 'payas', password: 'password123' },
    });
    expect(reg.statusCode).toBe(201);
    const regBody = reg.json<{ accessToken: string; user: { id: string; username: string } }>();
    expect(regBody.user.username).toBe('payas');

    const dup = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'payas@example.com', username: 'payas2', password: 'password123' },
    });
    expect(dup.statusCode).toBe(409);

    const badLogin = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'payas@example.com', password: 'wrong' },
    });
    expect(badLogin.statusCode).toBe(401);

    const me = await inject(dispatch, {
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${regBody.accessToken}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json<{ user: { username: string } }>().user.username).toBe('payas');

    const guest = await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' });
    expect(guest.statusCode).toBe(201);
    expect(guest.json<{ user: { isGuest: boolean } }>().user.isGuest).toBe(true);
  });

  it('runs end-to-end sources, watchlists, rule preview, batch ingestion, cluster detail, and alerts', async () => {
    const dispatch = buildTestApp();

    const guestRes = await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' });
    const { accessToken } = guestRes.json<{ accessToken: string }>();
    const authHeader = { authorization: `Bearer ${accessToken}` };

    const s1 = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/sources',
      headers: authHeader,
      payload: {
        name: 'r/developersIndia',
        kind: 'REDDIT_RSS',
        url: 'https://www.reddit.com/r/developersIndia/new/.rss',
      },
    });
    expect(s1.statusCode).toBe(201);
    const source1Id = s1.json<{ source: { id: string } }>().source.id;

    const s2 = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/sources',
      headers: authHeader,
      payload: {
        name: 'Hacker News',
        kind: 'HACKER_NEWS',
        url: 'https://news.ycombinator.com/rss',
      },
    });
    const source2Id = s2.json<{ source: { id: string } }>().source.id;

    const wlRes = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/watchlists',
      headers: authHeader,
      payload: { name: 'Internships', sourceIds: [source1Id, source2Id] },
    });
    expect(wlRes.statusCode).toBe(201);
    const watchlistId = wlRes.json<{ watchlist: { id: string } }>().watchlist.id;

    const ruleRes = await inject(dispatch, {
      method: 'POST',
      url: `/api/v1/watchlists/${watchlistId}/rules`,
      headers: authHeader,
      payload: {
        name: '2027 SWE Interns',
        includeTerms: ['intern', 'oa', 'off-campus'],
        excludeTerms: ['unpaid'],
      },
    });
    expect(ruleRes.statusCode).toBe(201);

    const previewRes = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/rules/preview',
      headers: authHeader,
      payload: {
        texts: ['Atlassian off-campus OA invites out now', 'Need to load a docker container'],
      },
    });
    expect(previewRes.statusCode).toBe(200);
    const previewBody = previewRes.json<{ results: Array<{ matches: unknown[] }> }>();
    expect(previewBody.results[0]?.matches).toHaveLength(1);
    expect(previewBody.results[1]?.matches).toHaveLength(0);

    const ingest1 = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/ingest/batch',
      headers: authHeader,
      payload: {
        sourceId: source1Id,
        items: [
          {
            rawUrl: 'https://razorpay.com/careers/intern-2027?utm_source=reddit',
            title: 'Razorpay opens Summer 2027 Backend Intern applications',
            engagementScore: 40,
          },
        ],
      },
    });
    expect(ingest1.statusCode).toBe(201);

    const ingest2 = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/ingest/batch',
      headers: authHeader,
      payload: {
        sourceId: source2Id,
        items: [
          {
            rawUrl: 'https://razorpay.com/careers/intern-2027?ref=hn',
            title: 'Razorpay Summer 2027 Backend Intern open',
            engagementScore: 95,
          },
        ],
      },
    });
    expect(ingest2.statusCode).toBe(201);
    expect(ingest2.json<{ mergedClusterCount: number; alertHitsCreated: number }>()).toEqual(
      expect.objectContaining({ mergedClusterCount: 1, alertHitsCreated: 0 }),
    );

    const feedRes = await inject(dispatch, {
      method: 'GET',
      url: `/api/v1/feed?watchlistId=${watchlistId}&q=razorpay`,
      headers: authHeader,
    });
    expect(feedRes.statusCode).toBe(200);
    const feedBody = feedRes.json<{
      total: number;
      items: Array<{ id: string; articleCount: number }>;
    }>();
    expect(feedBody.total).toBe(1);
    expect(feedBody.items[0]?.articleCount).toBe(2);

    const detailRes = await inject(dispatch, {
      method: 'GET',
      url: `/api/v1/clusters/${feedBody.items[0]!.id}`,
      headers: authHeader,
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json<{ cluster: { articles: unknown[] } }>().cluster.articles).toHaveLength(2);

    const alertsRes = await inject(dispatch, {
      method: 'GET',
      url: '/api/v1/alerts?unreadOnly=true',
      headers: authHeader,
    });
    expect(alertsRes.statusCode).toBe(200);
    const alertsBody = alertsRes.json<{ total: number; items: Array<{ id: string }> }>();
    expect(alertsBody.total).toBe(1);

    const markReadRes = await inject(dispatch, {
      method: 'PATCH',
      url: `/api/v1/alerts/${alertsBody.items[0]!.id}/read`,
      headers: authHeader,
    });
    expect(markReadRes.statusCode).toBe(200);

    const unreadAfter = await inject(dispatch, {
      method: 'GET',
      url: '/api/v1/alerts?unreadOnly=true',
      headers: authHeader,
    });
    expect(unreadAfter.json<{ total: number }>().total).toBe(0);

    // Other user isolation check
    const otherGuest = await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' });
    const otherToken = otherGuest.json<{ accessToken: string }>().accessToken;
    const forbiddenCluster = await inject(dispatch, {
      method: 'GET',
      url: `/api/v1/clusters/${feedBody.items[0]!.id}`,
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(forbiddenCluster.statusCode).toBe(404);
  });
});
