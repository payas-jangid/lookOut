import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { FetchedJobPage, JobPageFetcherPort } from '../../application/ports/index.js';
import type { FetchLike } from '../feeds/rssAtomAdapter.js';

const MAX_RESPONSE_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;

function isPrivateOrReservedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    const [a = 0, b = 0] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb')
    ) {
      return true; // link-local
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(lower.slice('::ffff:'.length));
    }
    return false;
  }
  return true;
}

export async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http/https URLs are supported');
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Refusing to fetch private or local hostname');
  }

  if (isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Refusing to fetch private IP address');
    }
    return parsed;
  }

  const resolved = await lookup(hostname, { all: true });
  if (resolved.length === 0) {
    throw new Error('Host could not be resolved');
  }
  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error('Refusing to fetch host resolving to a private IP');
    }
  }
  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    });
}

function htmlToPlainText(html: string): string {
  let text = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<\s*(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section)\b[^>]*>/gi, '\n')
    .replace(/<\s*li\b[^>]*>/gi, '\n- ')
    .replace(/<[^>]+>/g, ' ');
  text = decodeHtmlEntities(text);
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t\r]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

function extractTitleFromHtml(html: string): string | null {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (og?.[1]) return decodeHtmlEntities(og[1]).trim();
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (title?.[1]) return decodeHtmlEntities(title[1]).replace(/\s+/g, ' ').trim();
  return null;
}

function extractJobPostingJsonLd(html: string): {
  title: string | null;
  company: string | null;
  location: string | null;
  description: string | null;
  applyUrl: string | null;
} | null {
  const blocks = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const match of blocks) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const candidates = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            '@graph' in parsed &&
            Array.isArray((parsed as { '@graph': unknown[] })['@graph'])
          ? (parsed as { '@graph': unknown[] })['@graph']
          : [parsed];
      for (const node of candidates) {
        if (!node || typeof node !== 'object') continue;
        const obj = node as Record<string, unknown>;
        const typeVal = obj['@type'];
        const isJob =
          typeVal === 'JobPosting' || (Array.isArray(typeVal) && typeVal.includes('JobPosting'));
        if (!isJob) continue;

        const org = obj.hiringOrganization as Record<string, unknown> | undefined;
        const loc = obj.jobLocation as
          Record<string, unknown> | Array<Record<string, unknown>> | undefined;
        const firstLoc = Array.isArray(loc) ? loc[0] : loc;
        const addr = firstLoc?.address as Record<string, unknown> | undefined;
        const locParts = [addr?.addressLocality, addr?.addressRegion, addr?.addressCountry].filter(
          (v): v is string => typeof v === 'string' && v.trim().length > 0,
        );

        const rawDesc = typeof obj.description === 'string' ? obj.description : null;
        return {
          title: typeof obj.title === 'string' ? decodeHtmlEntities(obj.title).trim() : null,
          company: typeof org?.name === 'string' ? decodeHtmlEntities(org.name).trim() : null,
          location: locParts.length > 0 ? locParts.join(', ') : null,
          description: rawDesc ? htmlToPlainText(rawDesc) : null,
          applyUrl: typeof obj.url === 'string' ? obj.url.trim() : null,
        };
      }
    } catch {
      // Ignore malformed JSON-LD block
    }
  }
  return null;
}

function tryGreenhouseApiUrl(parsed: URL): { apiUrl: string; applyUrl: string } | null {
  const host = parsed.hostname.toLowerCase();
  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') {
    const match = parsed.pathname.match(/^\/([^/]+)\/jobs\/(\d+)/);
    if (match?.[1] && match[2]) {
      return {
        apiUrl: `https://boards-api.greenhouse.io/v1/boards/${match[1]}/jobs/${match[2]}`,
        applyUrl: parsed.toString(),
      };
    }
  }
  const ghJid = parsed.searchParams.get('gh_jid');
  if (ghJid && /^\d+$/.test(ghJid) && host.includes('greenhouse')) {
    const board = parsed.pathname.split('/').filter(Boolean)[0];
    if (board) {
      return {
        apiUrl: `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${ghJid}`,
        applyUrl: parsed.toString(),
      };
    }
  }
  return null;
}

function tryLeverApiUrl(parsed: URL): { apiUrl: string; applyUrl: string } | null {
  const host = parsed.hostname.toLowerCase();
  if (host === 'jobs.lever.co') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return {
        apiUrl: `https://api.lever.co/v0/postings/${parts[0]}/${parts[1]}`,
        applyUrl: `https://jobs.lever.co/${parts[0]}/${parts[1]}/apply`,
      };
    }
  }
  return null;
}

/**
 * SSRF-safe job page fetcher supporting Greenhouse & Lever public JSON APIs,
 * schema.org JobPosting JSON-LD, and plain HTML-to-text fallback.
 */
export class SafeJobPageFetcher implements JobPageFetcherPort {
  constructor(
    private readonly fetchFn: FetchLike = fetch,
    private readonly timeoutMs = 10_000,
    private readonly skipDnsCheck = false,
  ) {}

  private async safeFetch(
    url: string,
    accept: string,
  ): Promise<{ response: Response; finalUrl: string }> {
    let currentUrl = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!this.skipDnsCheck) {
        await assertSafePublicHttpUrl(currentUrl);
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.fetchFn(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'user-agent': 'lookOut/0.4 (+https://github.com/payas-jangid/lookOut)',
            accept,
          },
        });

        if (response.status >= 300 && response.status < 400) {
          const loc = response.headers.get('location');
          if (!loc || hop === MAX_REDIRECTS) {
            throw new Error(`Too many redirects while fetching ${url}`);
          }
          currentUrl = new URL(loc, currentUrl).toString();
          continue;
        }

        return { response, finalUrl: currentUrl };
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error('Redirect limit exceeded');
  }

  private async readBoundedText(response: Response): Promise<string> {
    const contentLength = Number(response.headers.get('content-length') ?? '0');
    if (contentLength > MAX_RESPONSE_BYTES) {
      throw new Error('Page exceeds maximum allowed size');
    }
    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) {
      return text.slice(0, MAX_RESPONSE_BYTES);
    }
    return text;
  }

  async fetchPage(rawUrl: string): Promise<FetchedJobPage> {
    const parsed = this.skipDnsCheck ? new URL(rawUrl) : await assertSafePublicHttpUrl(rawUrl);

    // 1. Greenhouse public JSON API
    const gh = tryGreenhouseApiUrl(parsed);
    if (gh) {
      const { response } = await this.safeFetch(gh.apiUrl, 'application/json');
      if (response.ok) {
        const data = (await response.json()) as {
          title?: string;
          content?: string;
          location?: { name?: string };
          absolute_url?: string;
          departments?: Array<{ name?: string }>;
        };
        const contentHtml = decodeHtmlEntities(data.content ?? '');
        return {
          finalUrl: gh.applyUrl,
          title: data.title ?? null,
          company: parsed.pathname.split('/').filter(Boolean)[0] ?? null,
          location: data.location?.name ?? null,
          applyUrl: data.absolute_url ?? gh.applyUrl,
          text: htmlToPlainText(contentHtml),
          warning: null,
        };
      }
    }

    // 2. Lever public JSON API
    const lever = tryLeverApiUrl(parsed);
    if (lever) {
      const { response } = await this.safeFetch(lever.apiUrl, 'application/json');
      if (response.ok) {
        const data = (await response.json()) as {
          text?: string;
          descriptionPlain?: string;
          description?: string;
          lists?: Array<{ text?: string; content?: string }>;
          additionalPlain?: string;
          categories?: { location?: string; commitment?: string };
          applyUrl?: string;
        };
        const listText = (data.lists ?? [])
          .map((l) => `${l.text ?? ''}\n${htmlToPlainText(l.content ?? '')}`)
          .join('\n\n');
        const combined = [
          data.descriptionPlain ?? htmlToPlainText(data.description ?? ''),
          listText,
          data.additionalPlain ?? '',
        ]
          .filter(Boolean)
          .join('\n\n');
        return {
          finalUrl: parsed.toString(),
          title: data.text ?? null,
          company: parsed.pathname.split('/').filter(Boolean)[0] ?? null,
          location: data.categories?.location ?? null,
          applyUrl: data.applyUrl ?? lever.applyUrl,
          text: combined,
          warning: null,
        };
      }
    }

    // 3. Generic HTML fetch (JSON-LD JobPosting preferred, HTML-to-text fallback)
    const isGithubCommit = /github\.com\/[^/]+\/[^/]+\/commit\//i.test(parsed.toString());
    const { response, finalUrl } = await this.safeFetch(
      parsed.toString(),
      'text/html,application/xhtml+xml,text/plain;q=0.8',
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const body = await this.readBoundedText(response);
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('text/plain')) {
      return {
        finalUrl,
        title: null,
        company: null,
        location: null,
        applyUrl: finalUrl,
        text: body.trim(),
        warning: null,
      };
    }

    const jsonLd = extractJobPostingJsonLd(body);
    if (jsonLd?.description) {
      return {
        finalUrl,
        title: jsonLd.title ?? extractTitleFromHtml(body),
        company: jsonLd.company,
        location: jsonLd.location,
        applyUrl: jsonLd.applyUrl ?? finalUrl,
        text: jsonLd.description,
        warning: null,
      };
    }

    const plainText = htmlToPlainText(body);
    let warning: string | null = null;
    if (isGithubCommit) {
      warning =
        'This feed item points to a GitHub commit rather than the job portal. Paste the actual job URL or JD text for full extraction.';
    } else if (plainText.length < 250) {
      warning =
        'This page returned very little readable text (it may require JavaScript or login). Paste the JD text directly for accurate results.';
    }

    return {
      finalUrl,
      title: extractTitleFromHtml(body),
      company: null,
      location: null,
      applyUrl: isGithubCommit ? null : finalUrl,
      text: plainText,
      warning,
    };
  }
}
