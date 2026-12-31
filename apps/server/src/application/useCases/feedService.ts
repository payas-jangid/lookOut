import { NotFoundError } from '../errors.js';
import type { AlertHitRecord, ClusterDetail } from '../models.js';
import type {
  AlertHitRepositoryPort,
  BookmarkRepositoryPort,
  CachePort,
  ClusterRepositoryPort,
  WatchlistRepositoryPort,
} from '../ports/index.js';

export interface FeedPage {
  readonly items: readonly ClusterDetail[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

export interface AlertsPage {
  readonly items: readonly AlertHitRecord[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

export class FeedService {
  constructor(
    private readonly clusters: ClusterRepositoryPort,
    private readonly watchlists: WatchlistRepositoryPort,
    private readonly alertHits: AlertHitRepositoryPort,
    private readonly cache: CachePort,
    private readonly bookmarks?: BookmarkRepositoryPort,
  ) {}

  async getClusterFeed(input: {
    readonly userId: string;
    readonly watchlistId?: string;
    readonly search?: string;
    readonly sort?: 'rank' | 'recent';
    readonly limit?: number;
    readonly offset?: number;
  }): Promise<FeedPage> {
    const limit = Math.min(100, Math.max(1, input.limit ?? 20));
    const offset = Math.max(0, input.offset ?? 0);
    const sort = input.sort ?? 'rank';
    const search = input.search?.trim() || undefined;

    let sourceIds: readonly string[] | undefined;
    if (input.watchlistId) {
      const watchlist = await this.watchlists.findByIdForUser(input.watchlistId, input.userId);
      if (!watchlist) {
        throw new NotFoundError('Watchlist not found');
      }
      if (watchlist.sourceIds.length > 0) {
        sourceIds = watchlist.sourceIds;
      }
    }

    const cacheKey = `feed:${input.userId}:${input.watchlistId ?? 'all'}:${sort}:${limit}:${offset}:${search ?? ''}`;
    const cached = await this.cache.get<FeedPage>(cacheKey);
    let basePage: FeedPage;
    if (cached) {
      basePage = cached;
    } else {
      const result = await this.clusters.queryFeed({
        userId: input.userId,
        sourceIds,
        search,
        sort,
        limit,
        offset,
      });

      basePage = {
        items: result.items,
        total: result.total,
        limit,
        offset,
      };

      await this.cache.set(cacheKey, basePage, 30);
    }

    if (!this.bookmarks || basePage.items.length === 0) {
      return basePage;
    }
    const bookmarkedIds = await this.bookmarks.listClusterIds(
      input.userId,
      basePage.items.map((c) => c.id),
    );
    return {
      ...basePage,
      items: basePage.items.map((c) => ({ ...c, isBookmarked: bookmarkedIds.has(c.id) })),
    };
  }

  async getClusterDetail(clusterId: string, userId: string): Promise<ClusterDetail> {
    const cluster = await this.clusters.findClusterByIdForUser(clusterId, userId);
    if (!cluster) {
      throw new NotFoundError('Story cluster not found');
    }
    if (!this.bookmarks) {
      return cluster;
    }
    const ids = await this.bookmarks.listClusterIds(userId, [cluster.id]);
    return { ...cluster, isBookmarked: ids.has(cluster.id) };
  }

  async addBookmark(
    clusterId: string,
    userId: string,
  ): Promise<{ clusterId: string; bookmarked: true }> {
    if (!this.bookmarks) {
      throw new NotFoundError('Bookmarks are not enabled');
    }
    const cluster = await this.clusters.findClusterByIdForUser(clusterId, userId);
    if (!cluster) {
      throw new NotFoundError('Story cluster not found');
    }
    await this.bookmarks.add(userId, cluster.id);
    return { clusterId: cluster.id, bookmarked: true };
  }

  async removeBookmark(clusterId: string, userId: string): Promise<void> {
    if (!this.bookmarks) {
      throw new NotFoundError('Bookmarks are not enabled');
    }
    await this.bookmarks.remove(userId, clusterId);
  }

  async listBookmarks(input: {
    readonly userId: string;
    readonly limit?: number;
    readonly offset?: number;
  }): Promise<FeedPage> {
    if (!this.bookmarks) {
      return { items: [], total: 0, limit: input.limit ?? 20, offset: input.offset ?? 0 };
    }
    const limit = Math.min(100, Math.max(1, input.limit ?? 20));
    const offset = Math.max(0, input.offset ?? 0);
    const res = await this.bookmarks.listClustersByUser(input.userId, limit, offset);
    return { items: res.items, total: res.total, limit, offset };
  }

  async listAlerts(input: {
    readonly userId: string;
    readonly watchlistId?: string;
    readonly unreadOnly?: boolean;
    readonly limit?: number;
    readonly offset?: number;
  }): Promise<AlertsPage> {
    const limit = Math.min(100, Math.max(1, input.limit ?? 30));
    const offset = Math.max(0, input.offset ?? 0);

    if (input.watchlistId) {
      const watchlist = await this.watchlists.findByIdForUser(input.watchlistId, input.userId);
      if (!watchlist) {
        throw new NotFoundError('Watchlist not found');
      }
    }

    const res = await this.alertHits.listByUser({
      userId: input.userId,
      watchlistId: input.watchlistId,
      unreadOnly: input.unreadOnly,
      limit,
      offset,
    });

    return {
      items: res.items,
      total: res.total,
      limit,
      offset,
    };
  }

  async markAlertRead(hitId: string, userId: string): Promise<AlertHitRecord> {
    const updated = await this.alertHits.markRead(hitId, userId);
    if (!updated) {
      throw new NotFoundError('Alert hit not found');
    }
    return updated;
  }

  async markAllAlertsRead(userId: string, watchlistId?: string): Promise<{ updatedCount: number }> {
    if (watchlistId) {
      const watchlist = await this.watchlists.findByIdForUser(watchlistId, userId);
      if (!watchlist) {
        throw new NotFoundError('Watchlist not found');
      }
    }
    const updatedCount = await this.alertHits.markAllRead(userId, watchlistId);
    return { updatedCount };
  }
}
