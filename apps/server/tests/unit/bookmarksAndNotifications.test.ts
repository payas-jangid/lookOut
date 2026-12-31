import { randomUUID } from 'node:crypto';
import inject, { type DispatchFunc } from 'light-my-request';
import { describe, expect, it, vi } from 'vitest';
import type { NotificationChannelRecord } from '../../src/application/models.js';
import { AlertRuleService } from '../../src/application/useCases/alertRuleService.js';
import { AuthService } from '../../src/application/useCases/authService.js';
import { FeedService } from '../../src/application/useCases/feedService.js';
import { IngestService } from '../../src/application/useCases/ingestService.js';
import {
  NotificationService,
  maskNotificationTarget,
} from '../../src/application/useCases/notificationService.js';
import { SourceService } from '../../src/application/useCases/sourceService.js';
import { WatchlistService } from '../../src/application/useCases/watchlistService.js';
import { JwtTokenService } from '../../src/infrastructure/auth/jwtTokenService.js';
import { ScryptPasswordHasher } from '../../src/infrastructure/auth/scryptHasher.js';
import { InMemoryCacheAdapter } from '../../src/infrastructure/cache/inMemoryCache.js';
import { InMemoryDependencyProbe } from '../../src/infrastructure/health/inMemoryProbe.js';
import { NoopLogger } from '../../src/infrastructure/logger/pinoLogger.js';
import { NoopNotificationAdapter } from '../../src/infrastructure/notifications/noopNotificationAdapter.js';
import {
  WebhookNotificationAdapter,
  isValidDiscordWebhookUrl,
} from '../../src/infrastructure/notifications/webhookNotificationAdapter.js';
import {
  InMemoryAlertHitRepository,
  InMemoryAlertRuleRepository,
  InMemoryBookmarkRepository,
  InMemoryClusterRepository,
  InMemoryNotificationChannelRepository,
  InMemorySourceRepository,
  InMemoryState,
  InMemoryUserRepository,
  InMemoryWatchlistRepository,
} from '../../src/infrastructure/persistence/inMemory/inMemoryRepositories.js';
import { createApp } from '../../src/transport/http/app.js';

function makeDiscordChannel(webhookUrl: string): NotificationChannelRecord {
  return {
    id: 'ch-1',
    userId: 'u-1',
    kind: 'DISCORD',
    label: 'Internships Discord',
    webhookUrl,
    telegramToken: null,
    telegramChatId: null,
    isActive: true,
    lastSentAt: null,
    lastError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function makeTelegramChannel(token: string, chatId: string): NotificationChannelRecord {
  return {
    id: 'ch-2',
    userId: 'u-1',
    kind: 'TELEGRAM',
    label: 'Telegram Bot',
    webhookUrl: null,
    telegramToken: token,
    telegramChatId: chatId,
    isActive: true,
    lastSentAt: null,
    lastError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function buildTestApp(notifierOverride?: { send: ReturnType<typeof vi.fn> }) {
  const state = new InMemoryState();
  const cache = new InMemoryCacheAdapter();
  const logger = new NoopLogger();
  const userRepo = new InMemoryUserRepository(state);
  const sourceRepo = new InMemorySourceRepository(state);
  const watchlistRepo = new InMemoryWatchlistRepository(state);
  const ruleRepo = new InMemoryAlertRuleRepository(state);
  const clusterRepo = new InMemoryClusterRepository(state);
  const alertHitRepo = new InMemoryAlertHitRepository(state);
  const bookmarkRepo = new InMemoryBookmarkRepository(state);
  const channelRepo = new InMemoryNotificationChannelRepository(state);
  const notifier = notifierOverride ?? new NoopNotificationAdapter();
  const notificationService = new NotificationService(channelRepo, notifier, logger);
  const hasher = new ScryptPasswordHasher();
  const tokens = new JwtTokenService('test-jwt-secret-at-least-32-chars-long');

  const app = createApp({
    logger,
    readinessProbes: [new InMemoryDependencyProbe('memory_store', 'up')],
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
        undefined,
        undefined,
        notificationService,
      ),
      feedService: new FeedService(clusterRepo, watchlistRepo, alertHitRepo, cache, bookmarkRepo),
      notificationService,
    },
  });

  return app as unknown as DispatchFunc;
}

describe('WebhookNotificationAdapter', () => {
  it('validates Discord webhook URLs strictly to prevent SSRF', () => {
    expect(isValidDiscordWebhookUrl('https://discord.com/api/webhooks/12345/abcdef')).toBe(true);
    expect(isValidDiscordWebhookUrl('https://discordapp.com/api/webhooks/12345/abcdef')).toBe(true);
    expect(isValidDiscordWebhookUrl('http://discord.com/api/webhooks/12345/abcdef')).toBe(false);
    expect(isValidDiscordWebhookUrl('https://evil.example.com/api/webhooks/12345/abcdef')).toBe(
      false,
    );
    expect(isValidDiscordWebhookUrl('https://discord.com/api/v10/users/@me')).toBe(false);
    expect(isValidDiscordWebhookUrl('not-a-url')).toBe(false);
  });

  it('sends formatted Discord embed payload via injected fetch', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const adapter = new WebhookNotificationAdapter(fetchFn);

    await adapter.send(makeDiscordChannel('https://discord.com/api/webhooks/123/secretToken'), {
      ruleName: 'Internships',
      alertTitle: 'Stripe SWE Intern 2027 opened',
      clusterUrl: 'https://example.com/stripe',
      matchedTerms: ['intern', 'stripe'],
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://discord.com/api/webhooks/123/secretToken');
    expect(init.method).toBe('POST');
    const parsed = JSON.parse(String(init.body)) as {
      username: string;
      embeds: Array<{ title: string; url?: string; description: string }>;
    };
    expect(parsed.username).toBe('lookOut');
    expect(parsed.embeds[0]?.title).toContain('Stripe SWE Intern');
    expect(parsed.embeds[0]?.url).toBe('https://example.com/stripe');
    expect(parsed.embeds[0]?.description).toContain('intern, stripe');
  });

  it('sends Telegram sendMessage payload via injected fetch', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
    const adapter = new WebhookNotificationAdapter(fetchFn);

    await adapter.send(makeTelegramChannel('123456:ABC-DEF1234', '-100999'), {
      ruleName: 'Releases',
      alertTitle: 'Node.js 24 released',
      clusterUrl: 'https://nodejs.org',
      matchedTerms: ['release'],
      isTest: false,
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.telegram.org/bot123456:ABC-DEF1234/sendMessage');
    const parsed = JSON.parse(String(init.body)) as { chat_id: string; text: string };
    expect(parsed.chat_id).toBe('-100999');
    expect(parsed.text).toContain('Node.js 24 released');
    expect(parsed.text).toContain('Matched: release');
  });

  it('throws on non-2xx responses and masks secrets properly', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('err', { status: 500 }));
    const adapter = new WebhookNotificationAdapter(fetchFn);

    await expect(
      adapter.send(makeDiscordChannel('https://discord.com/api/webhooks/123/xyz987'), {
        ruleName: 'R',
        alertTitle: 'T',
        clusterUrl: null,
        matchedTerms: [],
      }),
    ).rejects.toThrow('HTTP 500');

    expect(
      maskNotificationTarget(makeDiscordChannel('https://discord.com/api/webhooks/1/xyz987')),
    ).toBe('discord.com/api/webhooks/…xyz987');
    expect(maskNotificationTarget(makeTelegramChannel('12345:secret9876', '42'))).toBe(
      'Chat 42 (bot …9876)',
    );
  });
});

describe('Bookmarks and notification channel API', () => {
  it('bookmarks clusters, survives feed cache hits, and isolates users', async () => {
    const dispatch = buildTestApp();
    const u1 = (await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' })).json<{
      accessToken: string;
    }>();
    const u2 = (await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' })).json<{
      accessToken: string;
    }>();

    const src = (
      await inject(dispatch, {
        method: 'POST',
        url: '/api/v1/sources',
        headers: { authorization: `Bearer ${u1.accessToken}` },
        payload: { name: 'Mock', kind: 'MOCK', url: 'https://example.com/feed.xml' },
      })
    ).json<{ source: { id: string } }>();

    await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/ingest/batch',
      headers: { authorization: `Bearer ${u1.accessToken}` },
      payload: {
        sourceId: src.source.id,
        items: [
          {
            rawUrl: 'https://example.com/post-1',
            title: 'Save me for later',
            engagementScore: 42,
          },
        ],
      },
    });

    // Warm the feed cache first (unbookmarked)
    const feedBefore = (
      await inject(dispatch, {
        method: 'GET',
        url: '/api/v1/feed',
        headers: { authorization: `Bearer ${u1.accessToken}` },
      })
    ).json<{ items: Array<{ id: string; isBookmarked?: boolean }> }>();
    const clusterId = feedBefore.items[0]!.id;
    expect(feedBefore.items[0]!.isBookmarked).toBe(false);

    // Other user cannot bookmark u1's cluster
    const forbidden = await inject(dispatch, {
      method: 'POST',
      url: `/api/v1/clusters/${clusterId}/bookmark`,
      headers: { authorization: `Bearer ${u2.accessToken}` },
    });
    expect(forbidden.statusCode).toBe(404);

    // u1 bookmarks cluster
    const addRes = await inject(dispatch, {
      method: 'POST',
      url: `/api/v1/clusters/${clusterId}/bookmark`,
      headers: { authorization: `Bearer ${u1.accessToken}` },
    });
    expect(addRes.statusCode).toBe(201);

    // Feed cache hit must still reflect live isBookmarked=true
    const feedAfter = (
      await inject(dispatch, {
        method: 'GET',
        url: '/api/v1/feed',
        headers: { authorization: `Bearer ${u1.accessToken}` },
      })
    ).json<{ items: Array<{ id: string; isBookmarked?: boolean }> }>();
    expect(feedAfter.items[0]!.isBookmarked).toBe(true);

    // Saved list contains it
    const saved = (
      await inject(dispatch, {
        method: 'GET',
        url: '/api/v1/bookmarks',
        headers: { authorization: `Bearer ${u1.accessToken}` },
      })
    ).json<{ items: Array<{ id: string; isBookmarked?: boolean }>; total: number }>();
    expect(saved.total).toBe(1);
    expect(saved.items[0]!.id).toBe(clusterId);
    expect(saved.items[0]!.isBookmarked).toBe(true);

    // Unbookmark removes it
    const delRes = await inject(dispatch, {
      method: 'DELETE',
      url: `/api/v1/clusters/${clusterId}/bookmark`,
      headers: { authorization: `Bearer ${u1.accessToken}` },
    });
    expect(delRes.statusCode).toBe(204);

    const savedAfter = (
      await inject(dispatch, {
        method: 'GET',
        url: '/api/v1/bookmarks',
        headers: { authorization: `Bearer ${u1.accessToken}` },
      })
    ).json<{ items: unknown[]; total: number }>();
    expect(savedAfter.total).toBe(0);
  });

  it('manages notification channels, masks secrets, dispatches alerts, and records test status', async () => {
    const sendSpy = vi.fn().mockResolvedValue(undefined);
    const dispatch = buildTestApp({ send: sendSpy });

    const u1 = (await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' })).json<{
      accessToken: string;
    }>();
    const u2 = (await inject(dispatch, { method: 'POST', url: '/api/v1/auth/guest' })).json<{
      accessToken: string;
    }>();

    // Reject SSRF URL
    const bad = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/notifications/channels',
      headers: { authorization: `Bearer ${u1.accessToken}` },
      payload: {
        kind: 'DISCORD',
        label: 'Bad',
        webhookUrl: 'https://evil.example.com/api/webhooks/1/2',
      },
    });
    expect(bad.statusCode).toBe(400);

    // Create Discord channel
    const created = await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/notifications/channels',
      headers: { authorization: `Bearer ${u1.accessToken}` },
      payload: {
        kind: 'DISCORD',
        label: 'Alerts',
        webhookUrl: 'https://discord.com/api/webhooks/123456/superSecret99',
      },
    });
    expect(created.statusCode).toBe(201);
    const rawJson = created.body;
    expect(rawJson).not.toContain('superSecret99');
    const ch = created.json<{
      channel: { id: string; maskedTarget: string; isActive: boolean; lastSentAt: string | null };
    }>().channel;
    expect(ch.maskedTarget).toBe('discord.com/api/webhooks/…cret99');
    expect(ch.isActive).toBe(true);

    // Other user cannot access or delete
    const otherDel = await inject(dispatch, {
      method: 'DELETE',
      url: `/api/v1/notifications/channels/${ch.id}`,
      headers: { authorization: `Bearer ${u2.accessToken}` },
    });
    expect(otherDel.statusCode).toBe(404);

    // Send test notification
    const testRes = await inject(dispatch, {
      method: 'POST',
      url: `/api/v1/notifications/channels/${ch.id}/test`,
      headers: { authorization: `Bearer ${u1.accessToken}` },
    });
    expect(testRes.statusCode).toBe(200);
    expect(testRes.json<{ ok: boolean; channel: { lastSentAt: string | null } }>().ok).toBe(true);
    expect(
      testRes.json<{ channel: { lastSentAt: string | null } }>().channel.lastSentAt,
    ).not.toBeNull();
    expect(sendSpy).toHaveBeenCalledTimes(1);

    // Test failure records lastError
    sendSpy.mockRejectedValueOnce(new Error('Discord webhook returned HTTP 404'));
    const failRes = await inject(dispatch, {
      method: 'POST',
      url: `/api/v1/notifications/channels/${ch.id}/test`,
      headers: { authorization: `Bearer ${u1.accessToken}` },
    });
    expect(failRes.statusCode).toBe(200);
    expect(failRes.json<{ ok: boolean }>().ok).toBe(false);
    expect(failRes.json<{ channel: { lastError: string | null } }>().channel.lastError).toContain(
      'HTTP 404',
    );

    // Pause channel & trigger ingest alert — paused channel should not be notified
    const paused = await inject(dispatch, {
      method: 'PATCH',
      url: `/api/v1/notifications/channels/${ch.id}`,
      headers: { authorization: `Bearer ${u1.accessToken}` },
      payload: { isActive: false },
    });
    expect(paused.statusCode).toBe(200);
    expect(paused.json<{ channel: { isActive: boolean } }>().channel.isActive).toBe(false);

    const src = (
      await inject(dispatch, {
        method: 'POST',
        url: '/api/v1/sources',
        headers: { authorization: `Bearer ${u1.accessToken}` },
        payload: { name: 'Mock', kind: 'MOCK', url: 'https://example.com/r.xml' },
      })
    ).json<{ source: { id: string } }>();
    const wl = (
      await inject(dispatch, {
        method: 'POST',
        url: '/api/v1/watchlists',
        headers: { authorization: `Bearer ${u1.accessToken}` },
        payload: { name: 'Jobs', sourceIds: [src.source.id] },
      })
    ).json<{ watchlist: { id: string } }>();
    await inject(dispatch, {
      method: 'POST',
      url: `/api/v1/watchlists/${wl.watchlist.id}/rules`,
      headers: { authorization: `Bearer ${u1.accessToken}` },
      payload: {
        name: 'Intern',
        includeTerms: ['intern'],
        excludeTerms: [],
        matchMode: 'ANY',
        wholeWord: true,
      },
    });

    sendSpy.mockClear();
    await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/ingest/batch',
      headers: { authorization: `Bearer ${u1.accessToken}` },
      payload: {
        sourceId: src.source.id,
        items: [{ rawUrl: 'https://example.com/a', title: 'Backend intern hiring' }],
      },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(sendSpy).toHaveBeenCalledTimes(0);

    // Resume channel & trigger another alert — should dispatch once
    await inject(dispatch, {
      method: 'PATCH',
      url: `/api/v1/notifications/channels/${ch.id}`,
      headers: { authorization: `Bearer ${u1.accessToken}` },
      payload: { isActive: true },
    });
    await inject(dispatch, {
      method: 'POST',
      url: '/api/v1/ingest/batch',
      headers: { authorization: `Bearer ${u1.accessToken}` },
      payload: {
        sourceId: src.source.id,
        items: [{ rawUrl: 'https://example.com/b', title: 'Summer intern opening' }],
      },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(sendSpy).toHaveBeenCalledTimes(1);

    // Delete channel
    const del = await inject(dispatch, {
      method: 'DELETE',
      url: `/api/v1/notifications/channels/${ch.id}`,
      headers: { authorization: `Bearer ${u1.accessToken}` },
    });
    expect(del.statusCode).toBe(204);
  });
});
