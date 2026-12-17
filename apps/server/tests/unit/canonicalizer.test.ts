import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canonicalizeUrl, sha256Hex } from '../../src/domain/index.js';

describe('sha256Hex (pure TypeScript)', () => {
  it('matches node:crypto SHA-256 across empty, ASCII, and Unicode inputs', () => {
    const samples = [
      '',
      'https://reddit.com/r/developersIndia',
      'Unicode test: 🚀 lookOut — café naïve',
      'a'.repeat(500),
    ];

    for (const sample of samples) {
      const expected = createHash('sha256').update(sample, 'utf8').digest('hex');
      expect(sha256Hex(sample)).toBe(expected);
    }
  });
});

describe('canonicalizeUrl', () => {
  it('strips tracking parameters, fragments, trailing slashes, and sorts remaining params', () => {
    const a = canonicalizeUrl(
      'HTTPS://www.Example.com:443/posts/2027-interns/?utm_source=reddit&b=2&fbclid=123&a=1#comments',
    );
    const b = canonicalizeUrl('https://example.com/posts/2027-interns?a=1&b=2&ref=hn');

    expect(a.canonicalUrl).toBe('https://example.com/posts/2027-interns?a=1&b=2');
    expect(a.canonicalUrl).toBe(b.canonicalUrl);
    expect(a.urlHash).toBe(b.urlHash);
    expect(a.host).toBe('example.com');
  });

  it('normalizes Reddit mirror subdomains and YouTube shortlinks', () => {
    const oldReddit = canonicalizeUrl(
      'https://old.reddit.com/r/developersIndia/comments/abc/?utm_medium=web',
    );
    const wwwReddit = canonicalizeUrl('https://www.reddit.com/r/developersIndia/comments/abc');
    expect(oldReddit.canonicalUrl).toBe(wwwReddit.canonicalUrl);

    const ytShort = canonicalizeUrl('https://youtu.be/dQw4w9WgXcQ?si=tracking123');
    const ytLong = canonicalizeUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=share');
    expect(ytShort.canonicalUrl).toBe('https://youtube.com/watch?v=dQw4w9WgXcQ');
    expect(ytShort.canonicalUrl).toBe(ytLong.canonicalUrl);
  });

  it('rejects malformed or unsupported URLs', () => {
    expect(() => canonicalizeUrl('not a url')).toThrow(/Invalid URL/);
    expect(() => canonicalizeUrl('javascript:alert(1)')).toThrow(/Unsupported URL protocol/);
    expect(() => canonicalizeUrl('ftp://files.example.com/archive.zip')).toThrow(
      /Unsupported URL protocol/,
    );
  });
});
