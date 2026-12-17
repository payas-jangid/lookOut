import { XMLParser } from 'fast-xml-parser';
import { UpstreamFeedError } from '../../application/errors.js';
import type { SourceKind } from '../../application/models.js';
import type {
  FeedFetchRequest,
  FeedFetchResult,
  FeedSourcePort,
} from '../../application/ports/index.js';
import type { IngestArticleItem } from '../../application/useCases/ingestService.js';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const SUPPORTED_KINDS = new Set<SourceKind>(['RSS', 'REDDIT_RSS', 'GITHUB_ATOM']);

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripHtml(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    if (raw && typeof raw === 'object' && '#text' in raw) {
      return stripHtml((raw as { '#text': unknown })['#text']);
    }
    return null;
  }
  const text = decodeEntities(raw.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 0 ? text.slice(0, 2000) : null;
}

function readText(raw: unknown): string | null {
  if (typeof raw === 'string') {
    const trimmed = decodeEntities(raw).trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (raw && typeof raw === 'object' && '#text' in raw) {
    return readText((raw as { '#text': unknown })['#text']);
  }
  return null;
}

function extractLink(rawLink: unknown): string | null {
  if (typeof rawLink === 'string') return rawLink.trim() || null;
  if (Array.isArray(rawLink)) {
    for (const candidate of rawLink) {
      if (candidate && typeof candidate === 'object') {
        const obj = candidate as Record<string, unknown>;
        if (obj['@_rel'] === 'alternate' && typeof obj['@_href'] === 'string') {
          return obj['@_href'].trim();
        }
      }
    }
    for (const candidate of rawLink) {
      const resolved = extractLink(candidate);
      if (resolved) return resolved;
    }
    return null;
  }
  if (rawLink && typeof rawLink === 'object') {
    const obj = rawLink as Record<string, unknown>;
    if (typeof obj['@_href'] === 'string') return obj['@_href'].trim();
    if (typeof obj['#text'] === 'string') return obj['#text'].trim();
  }
  return null;
}

function parseDate(raw: unknown): Date | undefined {
  const str = readText(raw);
  if (!str) return undefined;
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function parseRssOrAtomXml(xml: string): IngestArticleItem[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    isArray: (tagName) => tagName === 'item' || tagName === 'entry',
  });

  const doc = parser.parse(xml) as Record<string, unknown>;
  const items: IngestArticleItem[] = [];

  // RSS 2.0
  const rss = doc.rss as Record<string, unknown> | undefined;
  const channel = rss?.channel as Record<string, unknown> | undefined;
  const rssItems = Array.isArray(channel?.item)
    ? (channel.item as Array<Record<string, unknown>>)
    : [];

  for (const entry of rssItems) {
    const title = readText(entry.title);
    const link = extractLink(entry.link) ?? readText(entry.guid);
    if (!title || !link) continue;

    items.push({
      externalId: readText(entry.guid) ?? link,
      rawUrl: link,
      title,
      summary: stripHtml(entry.description ?? entry['content:encoded']),
      author: readText(entry['dc:creator'] ?? entry.author),
      publishedAt: parseDate(entry.pubDate ?? entry['dc:date']),
    });
  }

  // Atom 1.0 (Reddit .rss, GitHub .atom, modern blogs)
  const feed = doc.feed as Record<string, unknown> | undefined;
  const atomEntries = Array.isArray(feed?.entry)
    ? (feed.entry as Array<Record<string, unknown>>)
    : [];

  for (const entry of atomEntries) {
    const title = readText(entry.title);
    const link = extractLink(entry.link) ?? readText(entry.id);
    if (!title || !link) continue;

    const authorObj = entry.author as Record<string, unknown> | undefined;
    items.push({
      externalId: readText(entry.id) ?? link,
      rawUrl: link,
      title,
      summary: stripHtml(entry.summary ?? entry.content),
      author: readText(authorObj?.name ?? entry.author),
      publishedAt: parseDate(entry.published ?? entry.updated),
    });
  }

  return items;
}

export class RssAtomFeedAdapter implements FeedSourcePort {
  constructor(
    private readonly fetchFn: FetchLike = fetch,
    private readonly timeoutMs = 10_000,
  ) {}

  supports(kind: SourceKind): boolean {
    return SUPPORTED_KINDS.has(kind);
  }

  async fetch(request: FeedFetchRequest): Promise<FeedFetchResult> {
    const headers: Record<string, string> = {
      'user-agent': 'lookOut/0.3 (+https://github.com/payas-jangid/lookOut)',
      accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9',
    };
    if (request.source.etag) {
      headers['if-none-match'] = request.source.etag;
    }
    if (request.source.lastModified) {
      headers['if-modified-since'] = request.source.lastModified;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(request.source.url, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      const nextEtag = response.headers.get('etag') ?? request.source.etag;
      const nextLastModified = response.headers.get('last-modified') ?? request.source.lastModified;

      if (response.status === 304) {
        return {
          notModified: true,
          etag: nextEtag,
          lastModified: nextLastModified,
          items: [],
        };
      }

      if (!response.ok) {
        const retryAfter = response.headers.get('retry-after');
        throw new UpstreamFeedError(
          `Feed HTTP ${response.status} for ${request.source.url}${retryAfter ? ` (retry-after: ${retryAfter})` : ''}`,
          { upstreamStatus: response.status, url: request.source.url },
        );
      }

      const xml = await response.text();
      const items = parseRssOrAtomXml(xml);

      return {
        notModified: false,
        etag: nextEtag,
        lastModified: nextLastModified,
        items,
      };
    } catch (err) {
      if (err instanceof UpstreamFeedError) throw err;
      throw new UpstreamFeedError(
        `Feed fetch failed for ${request.source.url}: ${err instanceof Error ? err.message : 'Unknown error'}`,
        { url: request.source.url },
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
