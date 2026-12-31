import { randomUUID } from 'node:crypto';
import type {
  AlertHitRecord,
  AlertRuleRecord,
  ArticleRecord,
  BookmarkRecord,
  ClusterDetail,
  ClusterRecord,
  NotificationChannelRecord,
  SourceRecord,
  UserRecord,
  WatchlistRecord,
} from '../../../application/models.js';
import type {
  AlertHitQueryOptions,
  AlertHitRepositoryPort,
  AlertRuleRepositoryPort,
  BookmarkRepositoryPort,
  ClusterRepositoryPort,
  CreateAlertHitInput,
  CreateAlertRuleInput,
  CreateNotificationChannelInput,
  CreateSourceInput,
  CreateUserInput,
  CreateWatchlistInput,
  FeedQueryOptions,
  IngestedArticleInput,
  NotificationChannelRepositoryPort,
  SourceRepositoryPort,
  UpdateAlertRuleInput,
  UpdateNotificationChannelInput,
  UpdateSourceInput,
  UpdateWatchlistInput,
  UserRepositoryPort,
  WatchlistRepositoryPort,
} from '../../../application/ports/index.js';

export class InMemoryState {
  readonly users = new Map<string, UserRecord>();
  readonly sources = new Map<string, SourceRecord>();
  readonly watchlists = new Map<string, WatchlistRecord>();
  readonly rules = new Map<string, AlertRuleRecord>();
  readonly clusters = new Map<string, ClusterRecord>();
  readonly articles = new Map<string, ArticleRecord>();
  readonly alertHits = new Map<string, AlertHitRecord>();
  readonly bookmarks = new Map<string, BookmarkRecord>();
  readonly notificationChannels = new Map<string, NotificationChannelRecord>();
}

export class InMemoryUserRepository implements UserRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async create(input: CreateUserInput): Promise<UserRecord> {
    const now = new Date();
    const record: UserRecord = {
      id: randomUUID(),
      email: input.email,
      username: input.username,
      passwordHash: input.passwordHash,
      isGuest: input.isGuest,
      createdAt: now,
      updatedAt: now,
    };
    this.state.users.set(record.id, record);
    return record;
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.state.users.get(id) ?? null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    for (const user of this.state.users.values()) {
      if (user.email === email) return user;
    }
    return null;
  }

  async findByUsername(username: string): Promise<UserRecord | null> {
    for (const user of this.state.users.values()) {
      if (user.username === username) return user;
    }
    return null;
  }
}

export class InMemorySourceRepository implements SourceRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async create(input: CreateSourceInput): Promise<SourceRecord> {
    const now = new Date();
    const record: SourceRecord = {
      id: randomUUID(),
      userId: input.userId,
      name: input.name,
      kind: input.kind,
      url: input.url,
      canonicalUrl: input.canonicalUrl,
      etag: null,
      lastModified: null,
      isActive: true,
      pollIntervalSec: input.pollIntervalSec,
      lastPolledAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.state.sources.set(record.id, record);
    return record;
  }

  async listByUser(userId: string): Promise<SourceRecord[]> {
    return Array.from(this.state.sources.values())
      .filter((s) => s.userId === userId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async listActive(): Promise<SourceRecord[]> {
    return Array.from(this.state.sources.values()).filter((s) => s.isActive);
  }

  async findByIdForUser(id: string, userId: string): Promise<SourceRecord | null> {
    const s = this.state.sources.get(id);
    if (!s || s.userId !== userId) return null;
    return s;
  }

  async updateById(id: string, input: UpdateSourceInput): Promise<SourceRecord> {
    const existing = this.state.sources.get(id)!;
    const updated: SourceRecord = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.pollIntervalSec !== undefined ? { pollIntervalSec: input.pollIntervalSec } : {}),
      ...(input.etag !== undefined ? { etag: input.etag } : {}),
      ...(input.lastModified !== undefined ? { lastModified: input.lastModified } : {}),
      ...(input.lastPolledAt !== undefined ? { lastPolledAt: input.lastPolledAt } : {}),
      updatedAt: new Date(),
    };
    this.state.sources.set(id, updated);
    return updated;
  }

  async deleteById(id: string): Promise<void> {
    this.state.sources.delete(id);
    for (const [wlId, wl] of this.state.watchlists.entries()) {
      if (wl.sourceIds.includes(id)) {
        this.state.watchlists.set(wlId, {
          ...wl,
          sourceIds: wl.sourceIds.filter((sid) => sid !== id),
        });
      }
    }
  }
}

export class InMemoryWatchlistRepository implements WatchlistRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async create(input: CreateWatchlistInput): Promise<WatchlistRecord> {
    const now = new Date();
    const record: WatchlistRecord = {
      id: randomUUID(),
      userId: input.userId,
      name: input.name,
      description: input.description,
      sourceIds: [...(input.sourceIds ?? [])],
      createdAt: now,
      updatedAt: now,
    };
    this.state.watchlists.set(record.id, record);
    return record;
  }

  async listByUser(userId: string): Promise<WatchlistRecord[]> {
    return Array.from(this.state.watchlists.values())
      .filter((w) => w.userId === userId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async findByIdForUser(id: string, userId: string): Promise<WatchlistRecord | null> {
    const wl = this.state.watchlists.get(id);
    if (!wl || wl.userId !== userId) return null;
    return wl;
  }

  async updateById(id: string, input: UpdateWatchlistInput): Promise<WatchlistRecord> {
    const existing = this.state.watchlists.get(id)!;
    const updated: WatchlistRecord = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      updatedAt: new Date(),
    };
    this.state.watchlists.set(id, updated);
    return updated;
  }

  async setSources(watchlistId: string, sourceIds: readonly string[]): Promise<WatchlistRecord> {
    const existing = this.state.watchlists.get(watchlistId)!;
    const updated: WatchlistRecord = {
      ...existing,
      sourceIds: [...sourceIds],
      updatedAt: new Date(),
    };
    this.state.watchlists.set(watchlistId, updated);
    return updated;
  }

  async deleteById(id: string): Promise<void> {
    this.state.watchlists.delete(id);
    for (const [ruleId, rule] of this.state.rules.entries()) {
      if (rule.watchlistId === id) {
        this.state.rules.delete(ruleId);
      }
    }
  }
}

export class InMemoryAlertRuleRepository implements AlertRuleRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async create(input: CreateAlertRuleInput): Promise<AlertRuleRecord> {
    const now = new Date();
    const record: AlertRuleRecord = {
      id: randomUUID(),
      watchlistId: input.watchlistId,
      name: input.name,
      includeTerms: [...input.includeTerms],
      excludeTerms: [...input.excludeTerms],
      matchMode: input.matchMode,
      wholeWord: input.wholeWord,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    this.state.rules.set(record.id, record);
    return record;
  }

  async listByWatchlist(watchlistId: string): Promise<AlertRuleRecord[]> {
    return Array.from(this.state.rules.values())
      .filter((r) => r.watchlistId === watchlistId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async listActiveByUser(userId: string): Promise<AlertRuleRecord[]> {
    const userWatchlistIds = new Set(
      Array.from(this.state.watchlists.values())
        .filter((w) => w.userId === userId)
        .map((w) => w.id),
    );
    return Array.from(this.state.rules.values()).filter(
      (r) => r.isActive && userWatchlistIds.has(r.watchlistId),
    );
  }

  async findByIdForUser(id: string, userId: string): Promise<AlertRuleRecord | null> {
    const rule = this.state.rules.get(id);
    if (!rule) return null;
    const wl = this.state.watchlists.get(rule.watchlistId);
    if (!wl || wl.userId !== userId) return null;
    return rule;
  }

  async updateById(id: string, input: UpdateAlertRuleInput): Promise<AlertRuleRecord> {
    const existing = this.state.rules.get(id)!;
    const updated: AlertRuleRecord = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.includeTerms !== undefined ? { includeTerms: [...input.includeTerms] } : {}),
      ...(input.excludeTerms !== undefined ? { excludeTerms: [...input.excludeTerms] } : {}),
      ...(input.matchMode !== undefined ? { matchMode: input.matchMode } : {}),
      ...(input.wholeWord !== undefined ? { wholeWord: input.wholeWord } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      updatedAt: new Date(),
    };
    this.state.rules.set(id, updated);
    return updated;
  }

  async deleteById(id: string): Promise<void> {
    this.state.rules.delete(id);
  }
}

export class InMemoryClusterRepository implements ClusterRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async findArticleBySourceAndUrlHash(
    sourceId: string,
    urlHash: string,
  ): Promise<ArticleRecord | null> {
    for (const article of this.state.articles.values()) {
      if (article.sourceId === sourceId && article.urlHash === urlHash) {
        return article;
      }
    }
    return null;
  }

  async findRecentArticlesForUser(
    userId: string,
    since: Date,
    limit: number,
  ): Promise<ArticleRecord[]> {
    const userSourceIds = new Set(
      Array.from(this.state.sources.values())
        .filter((s) => s.userId === userId)
        .map((s) => s.id),
    );
    return Array.from(this.state.articles.values())
      .filter((a) => userSourceIds.has(a.sourceId) && a.publishedAt >= since)
      .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
      .slice(0, limit);
  }

  async createClusterWithArticle(params: {
    readonly clusterKey: string;
    readonly rankScore: number;
    readonly article: IngestedArticleInput;
  }): Promise<{ readonly cluster: ClusterRecord; readonly article: ArticleRecord }> {
    const now = new Date();
    const clusterId = randomUUID();
    const articleId = randomUUID();

    const cluster: ClusterRecord = {
      id: clusterId,
      clusterKey: params.clusterKey,
      canonicalTitle: params.article.title,
      canonicalUrl: params.article.canonicalUrl,
      canonicalUrlHash: params.article.urlHash,
      representativeSummary: params.article.summary,
      sourceCount: 1,
      articleCount: 1,
      totalEngagement: params.article.engagementScore,
      rankScore: params.rankScore,
      latestPublishedAt: params.article.publishedAt,
      createdAt: now,
      updatedAt: now,
    };

    const article: ArticleRecord = {
      id: articleId,
      sourceId: params.article.sourceId,
      sourceName: this.state.sources.get(params.article.sourceId)?.name,
      clusterId,
      externalId: params.article.externalId,
      rawUrl: params.article.rawUrl,
      canonicalUrl: params.article.canonicalUrl,
      urlHash: params.article.urlHash,
      title: params.article.title,
      summary: params.article.summary,
      author: params.article.author,
      engagementScore: params.article.engagementScore,
      simhashHex: params.article.simhashHex,
      minhashSignature: [...params.article.minhashSignature],
      publishedAt: params.article.publishedAt,
      ingestedAt: now,
    };

    this.state.clusters.set(clusterId, cluster);
    this.state.articles.set(articleId, article);
    return { cluster, article };
  }

  async attachArticleToCluster(params: {
    readonly clusterId: string;
    readonly article: IngestedArticleInput;
    readonly updatedCluster: {
      readonly canonicalTitle: string;
      readonly canonicalUrl: string;
      readonly canonicalUrlHash: string;
      readonly representativeSummary: string | null;
      readonly sourceCount: number;
      readonly articleCount: number;
      readonly totalEngagement: number;
      readonly rankScore: number;
      readonly latestPublishedAt: Date;
    };
  }): Promise<{ readonly cluster: ClusterRecord; readonly article: ArticleRecord }> {
    const now = new Date();
    const existing = this.state.clusters.get(params.clusterId)!;
    const cluster: ClusterRecord = {
      ...existing,
      ...params.updatedCluster,
      updatedAt: now,
    };

    const articleId = randomUUID();
    const article: ArticleRecord = {
      id: articleId,
      sourceId: params.article.sourceId,
      sourceName: this.state.sources.get(params.article.sourceId)?.name,
      clusterId: params.clusterId,
      externalId: params.article.externalId,
      rawUrl: params.article.rawUrl,
      canonicalUrl: params.article.canonicalUrl,
      urlHash: params.article.urlHash,
      title: params.article.title,
      summary: params.article.summary,
      author: params.article.author,
      engagementScore: params.article.engagementScore,
      simhashHex: params.article.simhashHex,
      minhashSignature: [...params.article.minhashSignature],
      publishedAt: params.article.publishedAt,
      ingestedAt: now,
    };

    this.state.clusters.set(params.clusterId, cluster);
    this.state.articles.set(articleId, article);
    return { cluster, article };
  }

  async queryFeed(
    options: FeedQueryOptions,
  ): Promise<{ readonly items: ClusterDetail[]; readonly total: number }> {
    const allowedSourceIds = new Set(
      options.sourceIds ??
        Array.from(this.state.sources.values())
          .filter((s) => s.userId === options.userId)
          .map((s) => s.id),
    );

    const matchingClusterIds = new Set<string>();
    for (const art of this.state.articles.values()) {
      if (allowedSourceIds.has(art.sourceId)) {
        matchingClusterIds.add(art.clusterId);
      }
    }

    const searchLower = options.search?.toLowerCase();
    const details: ClusterDetail[] = [];

    for (const clusterId of matchingClusterIds) {
      const cluster = this.state.clusters.get(clusterId);
      if (!cluster) continue;

      const articles = await this.getClusterArticles(clusterId);
      const scopedArticles = articles.filter((a) => allowedSourceIds.has(a.sourceId));
      if (scopedArticles.length === 0) continue;

      if (searchLower) {
        const matches =
          cluster.canonicalTitle.toLowerCase().includes(searchLower) ||
          (cluster.representativeSummary?.toLowerCase().includes(searchLower) ?? false) ||
          scopedArticles.some(
            (a) =>
              a.title.toLowerCase().includes(searchLower) ||
              (a.summary?.toLowerCase().includes(searchLower) ?? false),
          );
        if (!matches) continue;
      }

      details.push({ ...cluster, articles: scopedArticles });
    }

    details.sort((a, b) => {
      if (options.sort === 'recent') {
        return b.latestPublishedAt.getTime() - a.latestPublishedAt.getTime();
      }
      if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
      return b.latestPublishedAt.getTime() - a.latestPublishedAt.getTime();
    });

    return {
      total: details.length,
      items: details.slice(options.offset, options.offset + options.limit),
    };
  }

  async findClusterByIdForUser(clusterId: string, userId: string): Promise<ClusterDetail | null> {
    const cluster = this.state.clusters.get(clusterId);
    if (!cluster) return null;

    const userSourceIds = new Set(
      Array.from(this.state.sources.values())
        .filter((s) => s.userId === userId)
        .map((s) => s.id),
    );
    const articles = (await this.getClusterArticles(clusterId)).filter((a) =>
      userSourceIds.has(a.sourceId),
    );
    if (articles.length === 0) return null;

    return { ...cluster, articles };
  }

  async countArticlesInCluster(clusterId: string): Promise<number> {
    let count = 0;
    for (const art of this.state.articles.values()) {
      if (art.clusterId === clusterId) count += 1;
    }
    return count;
  }

  async getClusterArticles(clusterId: string): Promise<ArticleRecord[]> {
    return Array.from(this.state.articles.values())
      .filter((a) => a.clusterId === clusterId)
      .map((a) => ({
        ...a,
        sourceName: this.state.sources.get(a.sourceId)?.name,
      }))
      .sort((a, b) => b.engagementScore - a.engagementScore);
  }
}

export class InMemoryAlertHitRepository implements AlertHitRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async createIfAbsent(
    input: CreateAlertHitInput,
  ): Promise<{ readonly hit: AlertHitRecord; readonly created: boolean }> {
    for (const existing of this.state.alertHits.values()) {
      if (existing.ruleId === input.ruleId && existing.clusterId === input.clusterId) {
        return { hit: existing, created: false };
      }
    }

    const rule = this.state.rules.get(input.ruleId);
    const cluster = this.state.clusters.get(input.clusterId);
    const hit: AlertHitRecord = {
      id: randomUUID(),
      userId: input.userId,
      watchlistId: input.watchlistId,
      ruleId: input.ruleId,
      ruleName: rule?.name,
      articleId: input.articleId,
      clusterId: input.clusterId,
      clusterTitle: cluster?.canonicalTitle,
      clusterUrl: cluster?.canonicalUrl,
      matchedTerms: [...input.matchedTerms],
      isRead: false,
      createdAt: new Date(),
    };
    this.state.alertHits.set(hit.id, hit);
    return { hit, created: true };
  }

  async listByUser(
    options: AlertHitQueryOptions,
  ): Promise<{ readonly items: AlertHitRecord[]; readonly total: number }> {
    const filtered = Array.from(this.state.alertHits.values())
      .filter((h) => {
        if (h.userId !== options.userId) return false;
        if (options.watchlistId && h.watchlistId !== options.watchlistId) return false;
        if (options.unreadOnly && h.isRead) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return {
      total: filtered.length,
      items: filtered.slice(options.offset, options.offset + options.limit),
    };
  }

  async markRead(hitId: string, userId: string): Promise<AlertHitRecord | null> {
    const hit = this.state.alertHits.get(hitId);
    if (!hit || hit.userId !== userId) return null;
    const updated: AlertHitRecord = { ...hit, isRead: true };
    this.state.alertHits.set(hitId, updated);
    return updated;
  }

  async markAllRead(userId: string, watchlistId?: string): Promise<number> {
    let count = 0;
    for (const [id, hit] of this.state.alertHits.entries()) {
      if (hit.userId !== userId) continue;
      if (watchlistId && hit.watchlistId !== watchlistId) continue;
      if (!hit.isRead) {
        this.state.alertHits.set(id, { ...hit, isRead: true });
        count += 1;
      }
    }
    return count;
  }
}

export class InMemoryBookmarkRepository implements BookmarkRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async add(userId: string, clusterId: string): Promise<BookmarkRecord> {
    const key = `${userId}:${clusterId}`;
    const existing = this.state.bookmarks.get(key);
    if (existing) return existing;
    const record: BookmarkRecord = {
      id: randomUUID(),
      userId,
      clusterId,
      createdAt: new Date(),
    };
    this.state.bookmarks.set(key, record);
    return record;
  }

  async remove(userId: string, clusterId: string): Promise<void> {
    this.state.bookmarks.delete(`${userId}:${clusterId}`);
  }

  async listClusterIds(userId: string, clusterIds: readonly string[]): Promise<Set<string>> {
    const found = new Set<string>();
    for (const clusterId of clusterIds) {
      if (this.state.bookmarks.has(`${userId}:${clusterId}`)) {
        found.add(clusterId);
      }
    }
    return found;
  }

  async listClustersByUser(
    userId: string,
    limit: number,
    offset: number,
  ): Promise<{ readonly items: ClusterDetail[]; readonly total: number }> {
    const rows = Array.from(this.state.bookmarks.values())
      .filter((b) => b.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const details: ClusterDetail[] = [];
    for (const bm of rows) {
      const cluster = this.state.clusters.get(bm.clusterId);
      if (!cluster) continue;
      const articles = Array.from(this.state.articles.values())
        .filter((a) => {
          if (a.clusterId !== cluster.id) return false;
          return this.state.sources.get(a.sourceId)?.userId === userId;
        })
        .map((a) => ({
          ...a,
          sourceName: this.state.sources.get(a.sourceId)?.name,
        }))
        .sort((a, b) => b.engagementScore - a.engagementScore);
      if (articles.length === 0) continue;
      details.push({
        ...cluster,
        articles,
        isBookmarked: true,
      });
    }

    return {
      total: details.length,
      items: details.slice(offset, offset + limit),
    };
  }
}

export class InMemoryNotificationChannelRepository implements NotificationChannelRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async create(input: CreateNotificationChannelInput): Promise<NotificationChannelRecord> {
    const now = new Date();
    const record: NotificationChannelRecord = {
      id: randomUUID(),
      userId: input.userId,
      kind: input.kind,
      label: input.label,
      webhookUrl: input.webhookUrl,
      telegramToken: input.telegramToken,
      telegramChatId: input.telegramChatId,
      isActive: true,
      lastSentAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
    this.state.notificationChannels.set(record.id, record);
    return record;
  }

  async listByUser(userId: string): Promise<NotificationChannelRecord[]> {
    return Array.from(this.state.notificationChannels.values())
      .filter((c) => c.userId === userId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async listActiveByUser(userId: string): Promise<NotificationChannelRecord[]> {
    return Array.from(this.state.notificationChannels.values()).filter(
      (c) => c.userId === userId && c.isActive,
    );
  }

  async findByIdForUser(id: string, userId: string): Promise<NotificationChannelRecord | null> {
    const found = this.state.notificationChannels.get(id);
    if (!found || found.userId !== userId) return null;
    return found;
  }

  async updateById(
    id: string,
    input: UpdateNotificationChannelInput,
  ): Promise<NotificationChannelRecord> {
    const existing = this.state.notificationChannels.get(id)!;
    const updated: NotificationChannelRecord = {
      ...existing,
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.lastSentAt !== undefined ? { lastSentAt: input.lastSentAt } : {}),
      ...(input.lastError !== undefined ? { lastError: input.lastError } : {}),
      updatedAt: new Date(),
    };
    this.state.notificationChannels.set(id, updated);
    return updated;
  }

  async deleteById(id: string): Promise<void> {
    this.state.notificationChannels.delete(id);
  }
}
