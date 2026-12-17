import { describe, expect, it } from 'vitest';
import { UpstreamFeedError } from '../../src/application/errors.js';
import type { SourceRecord } from '../../src/application/models.js';
import { FeedAdapterRegistry } from '../../src/infrastructure/feeds/feedRegistry.js';
import { HackerNewsFeedAdapter } from '../../src/infrastructure/feeds/hackerNewsAdapter.js';
import { MockFeedAdapter } from '../../src/infrastructure/feeds/mockFeedAdapter.js';
import {
  RssAtomFeedAdapter,
  parseRssOrAtomXml,
} from '../../src/infrastructure/feeds/rssAtomAdapter.js';

function makeSource(overrides: Partial<SourceRecord>): SourceRecord {
  const now = new Date();
  return {
    id: 'src-1',
    userId: 'user-1',
    name: 'Test Source',
    kind: 'RSS',
    url: 'https://example.com/feed.xml',
    canonicalUrl: 'https://example.com/feed.xml',
    etag: null,
    lastModified: null,
    isActive: true,
    pollIntervalSec: 300,
    lastPolledAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Backend Blog</title>
    <item>
      <title>PostgreSQL 18 Async I/O &amp; Benchmarks</title>
      <link>https://pg.example.com/18</link>
      <guid>pg-18</guid>
      <dc:creator>alex</dc:creator>
      <description>&lt;p&gt;Deep dive into &lt;strong&gt;io_uring&lt;/strong&gt; performance.&lt;/p&gt;</description>
      <pubDate>Thu, 17 Dec 2026 08:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`;

const SAMPLE_REDDIT_ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>r/developersIndia</title>
  <entry>
    <id>t3_abc</id>
    <title>Atlassian Summer 2027 SWE Intern OA invites</title>
    <link rel="alternate" href="https://reddit.com/r/developersIndia/comments/abc" />
    <author><name>/u/dev_india</name></author>
    <content type="html">&lt;div&gt;OA link received today&lt;/div&gt;</content>
    <published>2026-12-17T07:30:00+00:00</published>
  </entry>
</feed>`;

describe('RssAtomFeedAdapter', () => {
  it('parses RSS 2.0 and Reddit/GitHub Atom feeds cleanly', () => {
    const rssItems = parseRssOrAtomXml(SAMPLE_RSS);
    expect(rssItems).toHaveLength(1);
    expect(rssItems[0]).toEqual(
      expect.objectContaining({
        externalId: 'pg-18',
        rawUrl: 'https://pg.example.com/18',
        title: 'PostgreSQL 18 Async I/O & Benchmarks',
        summary: 'Deep dive into io_uring performance.',
        author: 'alex',
      }),
    );

    const atomItems = parseRssOrAtomXml(SAMPLE_REDDIT_ATOM);
    expect(atomItems).toHaveLength(1);
    expect(atomItems[0]).toEqual(
      expect.objectContaining({
        externalId: 't3_abc',
        rawUrl: 'https://reddit.com/r/developersIndia/comments/abc',
        title: 'Atlassian Summer 2027 SWE Intern OA invites',
        summary: 'OA link received today',
        author: '/u/dev_india',
      }),
    );
  });

  it('sends conditional headers and handles 304 Not Modified and HTTP errors', async () => {
    let seenIfNoneMatch: string | null = null;
    const adapter304 = new RssAtomFeedAdapter(async (_url, init) => {
      const headers = init?.headers as Record<string, string>;
      seenIfNoneMatch = headers['if-none-match'] ?? null;
      return new Response(null, { status: 304, headers: { etag: '"v2"' } });
    });

    const res304 = await adapter304.fetch({
      source: makeSource({ kind: 'REDDIT_RSS', etag: '"v1"' }),
    });
    expect(seenIfNoneMatch).toBe('"v1"');
    expect(res304.notModified).toBe(true);
    expect(res304.items).toEqual([]);

    const adapter429 = new RssAtomFeedAdapter(
      async () =>
        new Response('Too Many Requests', { status: 429, headers: { 'retry-after': '60' } }),
    );
    await expect(adapter429.fetch({ source: makeSource({}) })).rejects.toThrow(UpstreamFeedError);
    await expect(adapter429.fetch({ source: makeSource({}) })).rejects.toThrow(
      /429.*retry-after: 60/,
    );
  });
});

describe('HackerNewsFeedAdapter', () => {
  it('fetches new stories and builds item links cleanly', async () => {
    const adapter = new HackerNewsFeedAdapter(async (url) => {
      if (url.endsWith('newstories.json')) {
        return new Response(JSON.stringify([101, 102]), { status: 200 });
      }
      if (url.endsWith('/101.json')) {
        return new Response(
          JSON.stringify({
            id: 101,
            title: 'Show HN: lookOut feed clustering engine',
            url: 'https://github.com/payas-jangid/lookOut',
            by: 'payas',
            score: 88,
            time: 1765958400,
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          id: 102,
          title: 'Ask HN: Best 2027 internships?',
          text: '<p>Share leads here</p>',
          by: 'anon',
          score: 12,
          time: 1765958500,
        }),
        { status: 200 },
      );
    });

    const result = await adapter.fetch({
      source: makeSource({ kind: 'HACKER_NEWS', url: 'https://news.ycombinator.com/newest' }),
    });

    expect(result.notModified).toBe(false);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.rawUrl).toBe('https://github.com/payas-jangid/lookOut');
    expect(result.items[1]?.rawUrl).toBe('https://news.ycombinator.com/item?id=102');
    expect(result.items[1]?.summary).toBe('Share leads here');
  });
});

describe('MockFeedAdapter & FeedAdapterRegistry', () => {
  it('routes all kinds to MockFeedAdapter when feedMode=mock and by kind when feedMode=live', () => {
    const mockRegistry = new FeedAdapterRegistry('mock');
    expect(mockRegistry.resolve('REDDIT_RSS')).toBeInstanceOf(MockFeedAdapter);
    expect(mockRegistry.resolve('HACKER_NEWS')).toBeInstanceOf(MockFeedAdapter);

    const liveRegistry = new FeedAdapterRegistry('live');
    expect(liveRegistry.resolve('REDDIT_RSS')).toBeInstanceOf(RssAtomFeedAdapter);
    expect(liveRegistry.resolve('GITHUB_ATOM')).toBeInstanceOf(RssAtomFeedAdapter);
    expect(liveRegistry.resolve('HACKER_NEWS')).toBeInstanceOf(HackerNewsFeedAdapter);
    expect(liveRegistry.resolve('MOCK')).toBeInstanceOf(MockFeedAdapter);
  });
});
