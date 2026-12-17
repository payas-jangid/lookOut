import { describe, expect, it } from 'vitest';
import type { RealtimeEvent } from '../../src/application/ports/index.js';
import { AlertRuleService } from '../../src/application/useCases/alertRuleService.js';
import { FeedService } from '../../src/application/useCases/feedService.js';
import { IngestService } from '../../src/application/useCases/ingestService.js';
import { PollSourceService } from '../../src/application/useCases/pollSourceService.js';
import { SourceService } from '../../src/application/useCases/sourceService.js';
import { WatchlistService } from '../../src/application/useCases/watchlistService.js';
import { InMemoryCacheAdapter } from '../../src/infrastructure/cache/inMemoryCache.js';
import { FeedAdapterRegistry } from '../../src/infrastructure/feeds/feedRegistry.js';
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
import { InlineIngestionQueue } from '../../src/infrastructure/queue/inlineQueue.js';
import { InMemoryEventBus } from '../../src/infrastructure/realtime/inMemoryEventBus.js';

describe('PollSourceService + InlineIngestionQueue + RealtimeEventBus', () => {
  it('polls due mock sources, clusters cross-posted stories, and emits realtime alert events', async () => {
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

    const sourceService = new SourceService(sourceRepo);
    const watchlistService = new WatchlistService(watchlistRepo, sourceRepo, cache);
    const ruleService = new AlertRuleService(ruleRepo, watchlistRepo);
    const ingestService = new IngestService(
      sourceRepo,
      watchlistRepo,
      ruleRepo,
      clusterRepo,
      alertHitRepo,
      cache,
      eventBus,
    );
    const feedService = new FeedService(clusterRepo, watchlistRepo, alertHitRepo, cache);
    const pollService = new PollSourceService(
      sourceRepo,
      new FeedAdapterRegistry('mock'),
      ingestService,
      logger,
    );
    const queue = new InlineIngestionQueue(pollService, logger);

    const emitted: RealtimeEvent[] = [];
    const unsubscribe = eventBus.subscribe((ev) => emitted.push(ev));

    const user = await userRepo.create({
      email: 'payas@example.com',
      username: 'payas',
      passwordHash: 'hash',
      isGuest: false,
    });

    await sourceService.createSource({
      userId: user.id,
      name: 'r/developersIndia',
      kind: 'REDDIT_RSS',
      url: 'https://reddit.com/r/developersIndia/new/.rss',
      pollIntervalSec: 300,
    });
    await sourceService.createSource({
      userId: user.id,
      name: 'Hacker News',
      kind: 'HACKER_NEWS',
      url: 'https://news.ycombinator.com/newest',
      pollIntervalSec: 300,
    });

    const wl = await watchlistService.createWatchlist({
      userId: user.id,
      name: 'Internships & OAs',
    });
    await ruleService.createRule({
      userId: user.id,
      watchlistId: wl.id,
      name: 'SWE Internships',
      includeTerms: ['intern', 'oa'],
      excludeTerms: ['unpaid'],
    });

    const t0 = new Date('2026-12-17T08:00:00.000Z');
    const firstTick = await pollService.scheduleDueSources(queue, t0);
    expect(firstTick.enqueuedCount).toBe(2);

    // Immediately ticking 10s later should not re-enqueue sources with 300s interval
    const secondTick = await pollService.scheduleDueSources(queue, new Date(t0.getTime() + 10_000));
    expect(secondTick.enqueuedCount).toBe(0);

    // Mock Reddit has 3 items, Mock HN has 2 items, and Stripe item shares a cluster across both!
    const feed = await feedService.getClusterFeed({ userId: user.id });
    expect(feed.total).toBe(4);
    const stripeCluster = feed.items.find((c) => c.canonicalTitle.includes('Stripe'));
    expect(stripeCluster?.sourceCount).toBe(2);
    expect(stripeCluster?.articleCount).toBe(2);

    const alertEvents = emitted.filter((e) => e.type === 'alert.created');
    // Only Stripe (once for the merged cluster!) + Atlassian OA; unpaid startup excluded
    expect(alertEvents).toHaveLength(2);

    unsubscribe();
    await queue.close();
    await eventBus.close();
  });
});
