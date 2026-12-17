import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { AlertRuleService } from '../application/useCases/alertRuleService.js';
import { AuthService } from '../application/useCases/authService.js';
import { FeedService } from '../application/useCases/feedService.js';
import { IngestService } from '../application/useCases/ingestService.js';
import { SourceService } from '../application/useCases/sourceService.js';
import { WatchlistService } from '../application/useCases/watchlistService.js';
import {
  AlertRuleEngine,
  BloomFilter,
  StoryClusterer,
  canonicalizeUrl,
  type AlertRuleSpec,
  type ClusterableArticle,
} from '../domain/index.js';
import { JwtTokenService } from '../infrastructure/auth/jwtTokenService.js';
import { ScryptPasswordHasher } from '../infrastructure/auth/scryptHasher.js';
import { InMemoryCacheAdapter } from '../infrastructure/cache/inMemoryCache.js';
import { InMemoryDependencyProbe } from '../infrastructure/health/inMemoryProbe.js';
import { NoopLogger } from '../infrastructure/logger/pinoLogger.js';
import { InMemoryMetricsRegistry } from '../infrastructure/metrics/inMemoryMetrics.js';
import {
  InMemoryAlertHitRepository,
  InMemoryAlertRuleRepository,
  InMemoryClusterRepository,
  InMemorySourceRepository,
  InMemoryState,
  InMemoryUserRepository,
  InMemoryWatchlistRepository,
} from '../infrastructure/persistence/inMemory/inMemoryRepositories.js';
import { InMemorySlidingWindowRateLimiter } from '../infrastructure/rateLimit/inMemoryRateLimiter.js';
import { InMemoryEventBus } from '../infrastructure/realtime/inMemoryEventBus.js';
import { createApp } from '../transport/http/app.js';
import { attachWebSocketGateway } from '../transport/ws/wsGateway.js';

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx]!;
}

function httpRequest(
  agent: http.Agent,
  port: number,
  method: 'GET' | 'POST',
  path: string,
  headers: Record<string, string>,
  body?: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        agent,
        headers,
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function runDsaPipelineBenchmark(articleCount = 2000, ruleCount = 500): void {
  const companies = ['Stripe', 'Atlassian', 'Razorpay', 'Zerodha', 'Uber', 'Rubrik', 'Databricks'];
  const topics = ['PostgreSQL 18', 'Redis Streams', 'Node.js 25', 'BullMQ Workers', 'Aho-Corasick'];

  const rules: AlertRuleSpec[] = Array.from({ length: ruleCount }, (_, i) => ({
    id: `bench-rule-${i}`,
    watchlistId: `wl-${i % 10}`,
    name: `Rule ${i}`,
    includeTerms:
      i % 2 === 0
        ? [`company_${i % 25}`, 'intern', 'oa']
        : [`topic_${i % 25}`, 'postgresql', 'redis'],
    excludeTerms: ['unpaid', 'spam_blocked'],
    matchMode: 'any',
  }));

  const engine = new AlertRuleEngine(rules);
  const bloom = new BloomFilter({ expectedItems: articleCount * 2, falsePositiveRate: 0.01 });
  const clusterer = new StoryClusterer();

  const synthetic: ClusterableArticle[] = [];
  const baseMs = Date.UTC(2026, 11, 17, 8, 0, 0);

  for (let i = 0; i < articleCount; i++) {
    const storyIdx = Math.floor(i / 4); // 4 cross-source variants per underlying story
    const sourceId = `src-${i % 4}`;
    const isIntern = storyIdx % 2 === 0;
    const company = companies[storyIdx % companies.length]!;
    const topic = topics[storyIdx % topics.length]!;
    const rawUrl =
      i % 4 === 0
        ? `https://example.com/stories/${storyIdx}?utm_source=reddit`
        : i % 4 === 1
          ? `https://example.com/stories/${storyIdx}?ref=hn`
          : `https://mirror-${i % 4}.example.org/news/${storyIdx}`;

    const title = isIntern
      ? i % 2 === 0
        ? `${company} opens Summer 2027 SWE Intern applications batch ${storyIdx}`
        : `${company} Summer 2027 SWE Intern applications are now open batch ${storyIdx}`
      : i % 2 === 0
        ? `${topic} architecture deep dive part ${storyIdx}`
        : `Deep dive into ${topic} architecture part ${storyIdx}`;

    const { canonicalUrl, urlHash } = canonicalizeUrl(rawUrl);
    synthetic.push({
      id: `doc-${i}`,
      sourceId,
      canonicalUrl,
      urlHash,
      title,
      publishedAtMs: baseMs + i * 1000,
      engagementScore: 10 + (i % 100),
    });
  }

  const perArticleLatencies: number[] = [];
  let totalAlerts = 0;
  const startTotal = performance.now();

  for (const doc of synthetic) {
    const t0 = performance.now();
    const { canonicalUrl, urlHash } = canonicalizeUrl(doc.canonicalUrl);
    bloom.mightContain(urlHash);
    bloom.add(urlHash);
    clusterer.ingest({ ...doc, canonicalUrl, urlHash });
    totalAlerts += engine.evaluate(doc.title).length;
    perArticleLatencies.push(performance.now() - t0);
  }

  const elapsedMs = performance.now() - startTotal;
  const clusters = clusterer.getClusters();
  perArticleLatencies.sort((a, b) => a - b);

  console.log('\n=== Benchmark 1: Pure DSA Ingestion Pipeline (0 DB/Network I/O) ===');
  console.log(`Articles processed   : ${articleCount} (${ruleCount} active Aho-Corasick rules)`);
  console.log(`Total elapsed        : ${elapsedMs.toFixed(1)} ms`);
  console.log(
    `Throughput           : ${((articleCount / elapsedMs) * 1000).toFixed(0)} articles/sec`,
  );
  console.log(`Clusters produced    : ${clusters.length} (from ${articleCount} cross-posted docs)`);
  console.log(`Alert rule hits      : ${totalAlerts}`);
  console.log(
    `Per-article latency  : p50=${percentile(perArticleLatencies, 0.5).toFixed(3)}ms, p95=${percentile(perArticleLatencies, 0.95).toFixed(3)}ms, p99=${percentile(perArticleLatencies, 0.99).toFixed(3)}ms`,
  );
}

async function runHttpAndWsBenchmark(): Promise<void> {
  const state = new InMemoryState();
  const cache = new InMemoryCacheAdapter();
  const eventBus = new InMemoryEventBus();
  const logger = new NoopLogger();
  const metrics = new InMemoryMetricsRegistry();
  const limiter = new InMemorySlidingWindowRateLimiter();

  const userRepo = new InMemoryUserRepository(state);
  const sourceRepo = new InMemorySourceRepository(state);
  const watchlistRepo = new InMemoryWatchlistRepository(state);
  const ruleRepo = new InMemoryAlertRuleRepository(state);
  const clusterRepo = new InMemoryClusterRepository(state);
  const alertHitRepo = new InMemoryAlertHitRepository(state);
  const tokens = new JwtTokenService('benchmark-secret-32-characters-minimum');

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
    metrics,
  );
  const feedService = new FeedService(clusterRepo, watchlistRepo, alertHitRepo, cache);

  const app = createApp({
    logger,
    readinessProbes: [new InMemoryDependencyProbe('postgres', 'up')],
    metrics,
    rateLimit: {
      limiter,
      windowSeconds: 60,
      maxRequests: 100_000,
      ingestMaxRequests: 50_000,
    },
    api: {
      tokens,
      authService,
      sourceService,
      watchlistService,
      alertRuleService,
      ingestService,
      feedService,
    },
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  const wsGateway = attachWebSocketGateway(server, { tokens, eventBus, logger });

  try {
    const guest = await authService.createGuestSession();
    const src = await sourceService.createSource({
      userId: guest.user.id,
      name: 'bench-source',
      kind: 'REDDIT_RSS',
      url: 'https://reddit.com/r/developersIndia/new/.rss',
    });
    const wl = await watchlistService.createWatchlist({
      userId: guest.user.id,
      name: 'Bench Internships',
    });
    await alertRuleService.createRule({
      userId: guest.user.id,
      watchlistId: wl.id,
      name: 'Intern Rule',
      includeTerms: ['intern', 'oa'],
    });

    await ingestService.ingestBatch({
      userId: guest.user.id,
      sourceId: src.id,
      items: Array.from({ length: 15 }, (_, i) => ({
        rawUrl: `https://example.com/seed/${i}`,
        title: `Company${i} Summer 2027 SWE Intern applications open`,
        engagementScore: 50 + i,
      })),
    });

    // Connect 25 concurrent WebSocket listeners
    const wsClients: WebSocket[] = [];
    let wsAlertFrames = 0;
    await Promise.all(
      Array.from({ length: 25 }, () => {
        return new Promise<void>((resolve, reject) => {
          const client = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${guest.accessToken}`);
          client.on('message', (data) => {
            const parsed = JSON.parse(data.toString('utf8')) as { type?: string };
            if (parsed.type === 'connected') {
              resolve();
            } else if (parsed.type === 'alert.created') {
              wsAlertFrames += 1;
            }
          });
          client.once('error', reject);
          wsClients.push(client);
        });
      }),
    );

    // Fire 1,000 concurrent GET /api/v1/feed requests (25 workers x 40 reqs over keep-alive pool)
    const totalRequests = 1000;
    const concurrency = 25;
    const perWorker = totalRequests / concurrency;
    const latencies: number[] = [];
    let failures = 0;
    const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency });

    const benchStart = performance.now();
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        for (let i = 0; i < perWorker; i++) {
          const t0 = performance.now();
          const status = await httpRequest(agent, port, 'GET', '/api/v1/feed?limit=20', {
            authorization: `Bearer ${guest.accessToken}`,
          });
          latencies.push(performance.now() - t0);
          if (status !== 200) failures += 1;
        }
      }),
    );
    const totalMs = performance.now() - benchStart;

    // Trigger 5 live batch ingestions and verify WebSocket fan-out across all 25 subscribers
    const fanoutStart = performance.now();
    for (let i = 0; i < 5; i++) {
      const payload = JSON.stringify({
        sourceId: src.id,
        items: [
          {
            rawUrl: `https://example.com/live-bench/${i}`,
            title: `LiveBench Corp ${i} opens 2027 SWE Intern OA`,
            engagementScore: 99,
          },
        ],
      });
      await httpRequest(
        agent,
        port,
        'POST',
        '/api/v1/ingest/batch',
        {
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(payload)),
          authorization: `Bearer ${guest.accessToken}`,
        },
        payload,
      );
    }
    agent.destroy();
    await new Promise((r) => setTimeout(r, 80));
    const fanoutElapsedMs = performance.now() - fanoutStart;

    latencies.sort((a, b) => a - b);
    console.log(
      '\n=== Benchmark 2: HTTP Feed Throughput & WebSocket Fan-Out (Cached InMemory) ===',
    );
    console.log(
      `HTTP requests        : ${totalRequests} (concurrency=${concurrency}, failures=${failures})`,
    );
    console.log(`HTTP throughput      : ${((totalRequests / totalMs) * 1000).toFixed(0)} req/sec`);
    console.log(
      `HTTP latency         : p50=${percentile(latencies, 0.5).toFixed(2)}ms, p95=${percentile(latencies, 0.95).toFixed(2)}ms, p99=${percentile(latencies, 0.99).toFixed(2)}ms`,
    );
    console.log(
      `WS fan-out           : 5 ingested alerts -> ${wsAlertFrames} frames across 25 clients in ${fanoutElapsedMs.toFixed(1)}ms`,
    );

    for (const c of wsClients) c.close();
  } finally {
    await wsGateway.close();
    await eventBus.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function main(): Promise<void> {
  runDsaPipelineBenchmark(2000, 500);
  await runHttpAndWsBenchmark();
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
