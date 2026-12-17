import { describe, expect, it } from 'vitest';
import { AlertRuleService } from '../../src/application/useCases/alertRuleService.js';
import { FeedService } from '../../src/application/useCases/feedService.js';
import { IngestService } from '../../src/application/useCases/ingestService.js';
import { SourceService } from '../../src/application/useCases/sourceService.js';
import { WatchlistService } from '../../src/application/useCases/watchlistService.js';
import { InMemoryCacheAdapter } from '../../src/infrastructure/cache/inMemoryCache.js';
import {
  InMemoryAlertHitRepository,
  InMemoryAlertRuleRepository,
  InMemoryClusterRepository,
  InMemorySourceRepository,
  InMemoryState,
  InMemoryUserRepository,
  InMemoryWatchlistRepository,
} from '../../src/infrastructure/persistence/inMemory/inMemoryRepositories.js';

function createHarness() {
  const state = new InMemoryState();
  const cache = new InMemoryCacheAdapter();
  const userRepo = new InMemoryUserRepository(state);
  const sourceRepo = new InMemorySourceRepository(state);
  const watchlistRepo = new InMemoryWatchlistRepository(state);
  const ruleRepo = new InMemoryAlertRuleRepository(state);
  const clusterRepo = new InMemoryClusterRepository(state);
  const alertHitRepo = new InMemoryAlertHitRepository(state);

  return {
    userRepo,
    sourceService: new SourceService(sourceRepo),
    watchlistService: new WatchlistService(watchlistRepo, sourceRepo, cache),
    ruleService: new AlertRuleService(ruleRepo, watchlistRepo),
    ingestService: new IngestService(
      sourceRepo,
      watchlistRepo,
      ruleRepo,
      clusterRepo,
      alertHitRepo,
      cache,
    ),
    feedService: new FeedService(clusterRepo, watchlistRepo, alertHitRepo, cache),
  };
}

describe('IngestService & FeedService pipeline', () => {
  it('merges near-duplicates across sources, blocks duplicate alerts per cluster, and enforces URL idempotency', async () => {
    const h = createHarness();
    const userA = await h.userRepo.create({
      email: 'a@example.com',
      username: 'user_a',
      passwordHash: 'hash',
      isGuest: false,
    });
    const userB = await h.userRepo.create({
      email: 'b@example.com',
      username: 'user_b',
      passwordHash: 'hash',
      isGuest: false,
    });

    const reddit = await h.sourceService.createSource({
      userId: userA.id,
      name: 'r/developersIndia',
      kind: 'REDDIT_RSS',
      url: 'https://www.reddit.com/r/developersIndia/new/.rss',
    });
    const hn = await h.sourceService.createSource({
      userId: userA.id,
      name: 'Hacker News',
      kind: 'HACKER_NEWS',
      url: 'https://news.ycombinator.com/rss',
    });

    const wl = await h.watchlistService.createWatchlist({
      userId: userA.id,
      name: 'Internships & OAs',
      description: '2027 internships',
    });
    await h.ruleService.createRule({
      userId: userA.id,
      watchlistId: wl.id,
      name: 'SWE Internships',
      includeTerms: ['intern', 'oa'],
      excludeTerms: ['unpaid'],
      matchMode: 'ANY',
    });

    const baseTime = new Date();
    const first = await h.ingestService.ingestBatch({
      userId: userA.id,
      sourceId: reddit.id,
      now: baseTime,
      items: [
        {
          rawUrl: 'https://stripe.com/jobs/summer-2027?utm_source=reddit',
          title: 'Stripe opens Summer 2027 SWE Intern applications in Bengaluru',
          engagementScore: 45,
          publishedAt: baseTime,
        },
        {
          rawUrl: 'https://startup.example.com/unpaid-intern',
          title: 'Startup hiring SWE intern (unpaid, remote)',
          engagementScore: 5,
          publishedAt: baseTime,
        },
      ],
    });

    expect(first.ingestedCount).toBe(2);
    expect(first.createdClusterCount).toBe(2);
    expect(first.alertHitsCreated).toBe(1); // unpaid item excluded!

    // Same story on HN + re-ingested duplicate URL on Reddit
    const second = await h.ingestService.ingestBatch({
      userId: userA.id,
      sourceId: hn.id,
      now: baseTime,
      items: [
        {
          rawUrl: 'https://boards.greenhouse.io/stripe/2027-swe',
          title: 'Stripe Summer 2027 SWE Intern applications are now open in Bengaluru',
          engagementScore: 120,
          publishedAt: baseTime,
        },
      ],
    });

    expect(second.ingestedCount).toBe(1);
    expect(second.mergedClusterCount).toBe(1);
    // Critical invariant: rule+cluster fires once per story cluster!
    expect(second.alertHitsCreated).toBe(0);

    const replay = await h.ingestService.ingestBatch({
      userId: userA.id,
      sourceId: reddit.id,
      now: baseTime,
      items: [
        {
          rawUrl: 'https://stripe.com/jobs/summer-2027?fbclid=xyz123',
          title: 'Stripe opens Summer 2027 SWE Intern applications in Bengaluru',
          engagementScore: 50,
          publishedAt: baseTime,
        },
      ],
    });
    expect(replay.ingestedCount).toBe(0);
    expect(replay.skippedDuplicateUrlCount).toBe(1);

    const feed = await h.feedService.getClusterFeed({ userId: userA.id });
    expect(feed.total).toBe(2);
    expect(feed.items[0]?.sourceCount).toBe(2);
    expect(feed.items[0]?.articleCount).toBe(2);

    // User B isolation
    const feedB = await h.feedService.getClusterFeed({ userId: userB.id });
    expect(feedB.total).toBe(0);
  });
});
