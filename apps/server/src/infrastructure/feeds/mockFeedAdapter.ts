import type { SourceKind } from '../../application/models.js';
import type {
  FeedFetchRequest,
  FeedFetchResult,
  FeedSourcePort,
} from '../../application/ports/index.js';
import type { IngestArticleItem } from '../../application/useCases/ingestService.js';

/**
 * Deterministic $0 offline feed adapter for local dev, tests, and CI.
 * Intentionally emits realistic cross-posted items across Reddit/HN/GitHub fixtures
 * so deduplication, clustering, and alerting can be exercised without network access.
 */
export class MockFeedAdapter implements FeedSourcePort {
  private readonly customFixtures = new Map<string, readonly IngestArticleItem[]>();

  setFixture(sourceUrlOrId: string, items: readonly IngestArticleItem[]): void {
    this.customFixtures.set(sourceUrlOrId, items);
  }

  supports(_kind: SourceKind): boolean {
    return true;
  }

  async fetch(request: FeedFetchRequest): Promise<FeedFetchResult> {
    const { source } = request;
    const custom = this.customFixtures.get(source.id) ?? this.customFixtures.get(source.url);
    if (custom) {
      return {
        notModified: false,
        etag: `"mock-${custom.length}"`,
        lastModified: null,
        items: custom,
      };
    }

    const baseTime = new Date('2026-12-17T08:00:00.000Z');
    const urlLower = source.url.toLowerCase();

    if (source.kind === 'REDDIT_RSS' || urlLower.includes('reddit')) {
      return {
        notModified: false,
        etag: '"mock-reddit-v1"',
        lastModified: null,
        items: [
          {
            externalId: 'rd-101',
            rawUrl: 'https://stripe.com/jobs/summer-2027-swe-intern?utm_source=reddit',
            title: 'Stripe opens Summer 2027 SWE Intern applications in Bengaluru',
            summary: '2027 and 2028 batch eligible, OA invites expected next week.',
            author: 'u/campus_tracker',
            engagementScore: 142,
            publishedAt: new Date(baseTime.getTime() - 15 * 60_000),
          },
          {
            externalId: 'rd-102',
            rawUrl: 'https://atlassian.com/careers/offcampus-oa-2027',
            title: 'Atlassian off-campus OA invites rolling out for SDE Intern',
            summary: 'HackerRank 90-minute OA focused on graphs and DP.',
            author: 'u/dev_india',
            engagementScore: 89,
            publishedAt: new Date(baseTime.getTime() - 35 * 60_000),
          },
          {
            externalId: 'rd-103',
            rawUrl: 'https://startup.example.com/unpaid-intern',
            title: 'Early-stage startup hiring backend intern (unpaid, 6 months)',
            summary: 'No stipend offered.',
            author: 'u/founder99',
            engagementScore: 4,
            publishedAt: new Date(baseTime.getTime() - 50 * 60_000),
          },
        ],
      };
    }

    if (source.kind === 'HACKER_NEWS' || urlLower.includes('ycombinator')) {
      return {
        notModified: false,
        etag: '"mock-hn-v1"',
        lastModified: null,
        items: [
          {
            externalId: 'hn-44100',
            rawUrl: 'https://boards.greenhouse.io/stripe/jobs/2027-swe',
            title: 'Stripe Summer 2027 SWE Intern applications are now open in Bengaluru',
            summary: 'Discussion on Stripe engineering internships.',
            author: 'pg_fan',
            engagementScore: 210,
            publishedAt: new Date(baseTime.getTime() - 10 * 60_000),
          },
          {
            externalId: 'hn-44101',
            rawUrl: 'https://postgresql.org/about/news/postgres-18/?ref=hn',
            title: 'PostgreSQL 18 Released with Asynchronous I/O and Virtual Columns',
            summary: 'Major storage and query planner improvements.',
            author: 'db_internals',
            engagementScore: 465,
            publishedAt: new Date(baseTime.getTime() - 25 * 60_000),
          },
        ],
      };
    }

    if (source.kind === 'GITHUB_ATOM' || urlLower.includes('github.com')) {
      return {
        notModified: false,
        etag: '"mock-gh-v1"',
        lastModified: null,
        items: [
          {
            externalId: 'gh-rel-1',
            rawUrl: 'https://github.com/SimplifyJobs/Summer2027-Internships/releases/tag/v1',
            title: 'Summer 2027 SWE Internships daily tracker update: Stripe and Rubrik added',
            summary: 'Curated SWE internship links for 2027.',
            author: 'simplify-bot',
            engagementScore: 75,
            publishedAt: new Date(baseTime.getTime() - 20 * 60_000),
          },
        ],
      };
    }

    return {
      notModified: false,
      etag: '"mock-rss-v1"',
      lastModified: null,
      items: [
        {
          externalId: 'rss-1',
          rawUrl: 'https://engineering.example.com/posts/postgres-18-async-io',
          title: 'PostgreSQL 18 released featuring asynchronous I/O and virtual columns',
          summary: 'Benchmarks on Linux io_uring.',
          author: 'systems-blog',
          engagementScore: 60,
          publishedAt: new Date(baseTime.getTime() - 30 * 60_000),
        },
      ],
    };
  }
}
