import { sha256Hex } from './hashing.js';

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'yclid',
  'dclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'si',
  'ref',
  'ref_src',
  'ref_url',
  'trk',
  'feature',
  'share_id',
  '_hsenc',
  '_hsmi',
  'vero_id',
  'oly_anon_id',
  'oly_enc_id',
]);

export interface CanonicalizedUrl {
  readonly canonicalUrl: string;
  readonly urlHash: string;
  readonly host: string;
}

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.startsWith('utm_') || lower.startsWith('ga_') || TRACKING_PARAMS.has(lower);
}

function normalizeHost(hostname: string): string {
  const lower = hostname.toLowerCase();
  if (lower === 'old.reddit.com' || lower === 'np.reddit.com' || lower === 'www.reddit.com') {
    return 'reddit.com';
  }
  if (lower === 'm.youtube.com' || lower === 'www.youtube.com') {
    return 'youtube.com';
  }
  if (lower.startsWith('www.')) {
    return lower.slice(4);
  }
  return lower;
}

/**
 * Normalizes an HTTP(S) URL by stripping tracking parameters, fragments,
 * default ports, trailing slashes, and mirror subdomains, then computing
 * a deterministic SHA-256 fingerprint for idempotent deduplication.
 */
export function canonicalizeUrl(rawUrl: string): CanonicalizedUrl {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol "${parsed.protocol}" in "${rawUrl}"`);
  }

  let host = normalizeHost(parsed.hostname);
  let pathname = parsed.pathname.replace(/\/{2,}/g, '/');

  // Normalize youtu.be/<videoId> shortlinks to canonical youtube.com/watch?v=<videoId>
  if (host === 'youtu.be' && pathname.length > 1) {
    const videoId = pathname.slice(1).split('/')[0];
    if (videoId) {
      host = 'youtube.com';
      pathname = '/watch';
      parsed.searchParams.set('v', videoId);
    }
  }

  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  const retainedParams: Array<[string, string]> = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    if (!isTrackingParam(key)) {
      retainedParams.push([key, value]);
    }
  }

  retainedParams.sort(([aKey, aVal], [bKey, bVal]) => {
    const keyCmp = aKey.localeCompare(bKey);
    return keyCmp !== 0 ? keyCmp : aVal.localeCompare(bVal);
  });

  const search = new URLSearchParams(retainedParams).toString();
  const port =
    (protocol === 'http:' && parsed.port === '80') ||
    (protocol === 'https:' && parsed.port === '443') ||
    parsed.port === ''
      ? ''
      : `:${parsed.port}`;

  const canonicalUrl = `${protocol}//${host}${port}${pathname}${search ? `?${search}` : ''}`;

  return {
    canonicalUrl,
    urlHash: sha256Hex(canonicalUrl),
    host,
  };
}
