import { UpstreamFeedError } from '../../application/errors.js';
import type { SourceKind } from '../../application/models.js';
import type {
  FeedFetchRequest,
  FeedFetchResult,
  FeedSourcePort,
} from '../../application/ports/index.js';
import type { IngestArticleItem } from '../../application/useCases/ingestService.js';
import type { FetchLike } from './rssAtomAdapter.js';

interface HnItemPayload {
  readonly id?: number;
  readonly type?: string;
  readonly title?: string;
  readonly url?: string;
  readonly text?: string;
  readonly by?: string;
  readonly score?: number;
  readonly time?: number;
  readonly deleted?: boolean;
  readonly dead?: boolean;
}

const DEFAULT_HN_LIST_URL = 'https://hacker-news.firebaseio.com/v0/newstories.json';

function resolveHnListEndpoint(rawUrl: string): string {
  const lower = rawUrl.toLowerCase();
  if (lower.includes('firebaseio.com') && lower.endsWith('.json')) {
    return rawUrl;
  }
  if (lower.includes('top')) return 'https://hacker-news.firebaseio.com/v0/topstories.json';
  if (lower.includes('best')) return 'https://hacker-news.firebaseio.com/v0/beststories.json';
  return DEFAULT_HN_LIST_URL;
}

export class HackerNewsFeedAdapter implements FeedSourcePort {
  constructor(
    private readonly fetchFn: FetchLike = fetch,
    private readonly maxItems = 20,
    private readonly timeoutMs = 10_000,
  ) {}

  supports(kind: SourceKind): boolean {
    return kind === 'HACKER_NEWS';
  }

  async fetch(request: FeedFetchRequest): Promise<FeedFetchResult> {
    const listUrl = resolveHnListEndpoint(request.source.url);
    const idsRes = await this.fetchJson<number[]>(listUrl);
    const targetIds = idsRes.slice(0, this.maxItems);

    const items: IngestArticleItem[] = [];
    const batchSize = 5;
    for (let i = 0; i < targetIds.length; i += batchSize) {
      const batch = targetIds.slice(i, i + batchSize);
      const fetched = await Promise.all(
        batch.map((id) =>
          this.fetchJson<HnItemPayload | null>(
            `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
          ).catch(() => null),
        ),
      );

      for (const story of fetched) {
        if (!story || story.deleted || story.dead || !story.id || !story.title) continue;
        const itemUrl = story.url?.trim() || `https://news.ycombinator.com/item?id=${story.id}`;
        items.push({
          externalId: String(story.id),
          rawUrl: itemUrl,
          title: story.title,
          summary: story.text ? story.text.replace(/<[^>]*>/g, ' ').trim() : null,
          author: story.by ?? null,
          engagementScore: Math.max(0, story.score ?? 0),
          publishedAt: story.time ? new Date(story.time * 1000) : undefined,
        });
      }
    }

    return {
      notModified: false,
      etag: null,
      lastModified: null,
      items,
    };
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(url, { signal: controller.signal });
      if (!res.ok) {
        throw new UpstreamFeedError(`HN API HTTP ${res.status} for ${url}`, {
          upstreamStatus: res.status,
          url,
        });
      }
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof UpstreamFeedError) throw err;
      throw new UpstreamFeedError(
        `HN API request failed for ${url}: ${err instanceof Error ? err.message : 'Unknown error'}`,
        { url },
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
