import type { SourceKind } from '../../application/models.js';
import type { FeedSourcePort, FeedSourceRegistryPort } from '../../application/ports/index.js';
import { HackerNewsFeedAdapter } from './hackerNewsAdapter.js';
import { MockFeedAdapter } from './mockFeedAdapter.js';
import { RssAtomFeedAdapter } from './rssAtomAdapter.js';

export class FeedAdapterRegistry implements FeedSourceRegistryPort {
  private readonly adapters: readonly FeedSourcePort[];

  constructor(
    feedMode: 'mock' | 'live',
    customAdapters?: {
      readonly mock?: MockFeedAdapter;
      readonly rss?: RssAtomFeedAdapter;
      readonly hn?: HackerNewsFeedAdapter;
    },
  ) {
    const mockAdapter = customAdapters?.mock ?? new MockFeedAdapter();
    if (feedMode === 'mock') {
      this.adapters = [mockAdapter];
    } else {
      this.adapters = [
        customAdapters?.hn ?? new HackerNewsFeedAdapter(),
        customAdapters?.rss ?? new RssAtomFeedAdapter(),
        mockAdapter,
      ];
    }
  }

  resolve(kind: SourceKind): FeedSourcePort {
    for (const adapter of this.adapters) {
      if (adapter.supports(kind)) {
        return adapter;
      }
    }
    throw new Error(`No feed adapter registered for kind "${kind}"`);
  }
}
