import { NotFoundError } from '../errors.js';
import type { AlertHitRecord, ClusterDetail } from '../models.js';
import type {
  AlertHitRepositoryPort,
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
    if (cached) {
      return cached;
    }

    const result = await this.clusters.queryFeed({
      userId: input.userId,
      sourceIds,
      search,
      sort,
      limit,
      offset,
    });

    const page: FeedPage = {
      items: result.items,
      total: result.total,
      limit,
      offset,
    };

    await this.cache.set(cacheKey, page, 30);
    return page;
  }

  async getClusterDetail(clusterId: string, userId: string): Promise<ClusterDetail> {
    const cluster = await this.clusters.findClusterByIdForUser(clusterId, userId);
    if (!cluster) {
      throw new NotFoundError('Story cluster not found');
    }
    return cluster;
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
