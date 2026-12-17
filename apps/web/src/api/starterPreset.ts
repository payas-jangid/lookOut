import { api } from './client';

/**
 * Seeds a realistic multi-watchlist setup (Internships & OAs + Backend & Systems)
 * across Lobsters RSS, Hacker News, and GitHub Atom, then polls each source
 * so the user immediately sees cross-source deduplication and alerts.
 */
export async function loadStarterWorkspace(token: string): Promise<void> {
  const existingSources = await api.listSources(token);
  const byUrl = new Map(existingSources.items.map((s) => [s.url, s]));

  const ensureSource = async (
    name: string,
    kind: 'RSS' | 'REDDIT_RSS' | 'HACKER_NEWS' | 'GITHUB_ATOM',
    url: string,
  ) => {
    const found = byUrl.get(url);
    if (found) return found;
    const res = await api.createSource(token, { name, kind, url, pollIntervalSec: 300 });
    return res.source;
  };

  const lobsters = await ensureSource('Lobsters', 'RSS', 'https://lobste.rs/rss');
  const hn = await ensureSource(
    'Hacker News',
    'HACKER_NEWS',
    'https://news.ycombinator.com/newest',
  );
  const github = await ensureSource(
    'Summer2027-Internships',
    'GITHUB_ATOM',
    'https://github.com/SimplifyJobs/Summer2027-Internships/commits/dev.atom',
  );

  const existingWatchlists = await api.listWatchlists(token);
  const wlNames = new Set(existingWatchlists.items.map((w) => w.name.toLowerCase()));

  if (!wlNames.has('internships & oas')) {
    const wl = await api.createWatchlist(token, {
      name: 'Internships & OAs',
      description: 'Summer 2027 SWE internships, OAs, and off-campus threads',
      sourceIds: [hn.id, github.id, lobsters.id],
    });
    await api.createRule(token, wl.watchlist.id, {
      name: '2027 SWE & OA Radar',
      includeTerms: ['intern', 'internship', 'internships', 'oa', 'off-campus', 'summer 2027'],
      excludeTerms: ['unpaid', 'us only'],
      matchMode: 'ANY',
      wholeWord: true,
    });
  }

  if (!wlNames.has('backend & systems')) {
    const wl = await api.createWatchlist(token, {
      name: 'Backend & Systems',
      description: 'Databases, Redis, distributed systems, and engineering deep-dives',
      sourceIds: [hn.id, lobsters.id],
    });
    await api.createRule(token, wl.watchlist.id, {
      name: 'Database & Infra Alerts',
      includeTerms: ['postgresql', 'redis', 'node.js', 'bullmq', 'io_uring'],
      excludeTerms: ['wordpress'],
      matchMode: 'ANY',
      wholeWord: true,
    });
  }

  const results = await Promise.allSettled([
    api.pollSource(token, lobsters.id),
    api.pollSource(token, hn.id),
    api.pollSource(token, github.id),
  ]);

  if (results.every((r) => r.status === 'rejected')) {
    const firstErr = results[0];
    if (firstErr.status === 'rejected') {
      throw firstErr.reason;
    }
  }
}
