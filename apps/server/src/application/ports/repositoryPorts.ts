import type {
  AlertHitRecord,
  AlertRuleRecord,
  ArticleRecord,
  BookmarkRecord,
  ClusterDetail,
  ClusterRecord,
  MatchMode,
  NotificationChannelRecord,
  NotificationKind,
  SourceKind,
  SourceRecord,
  UserRecord,
  WatchlistRecord,
} from '../models.js';

export interface CreateUserInput {
  readonly email: string;
  readonly username: string;
  readonly passwordHash: string;
  readonly isGuest: boolean;
}

export interface UserRepositoryPort {
  create(input: CreateUserInput): Promise<UserRecord>;
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  findByUsername(username: string): Promise<UserRecord | null>;
}

export interface CreateSourceInput {
  readonly userId: string;
  readonly name: string;
  readonly kind: SourceKind;
  readonly url: string;
  readonly canonicalUrl: string;
  readonly pollIntervalSec: number;
}

export interface UpdateSourceInput {
  readonly name?: string;
  readonly isActive?: boolean;
  readonly pollIntervalSec?: number;
  readonly etag?: string | null;
  readonly lastModified?: string | null;
  readonly lastPolledAt?: Date | null;
}

export interface SourceRepositoryPort {
  create(input: CreateSourceInput): Promise<SourceRecord>;
  listByUser(userId: string): Promise<SourceRecord[]>;
  listActive(): Promise<SourceRecord[]>;
  findByIdForUser(id: string, userId: string): Promise<SourceRecord | null>;
  updateById(id: string, input: UpdateSourceInput): Promise<SourceRecord>;
  deleteById(id: string): Promise<void>;
}

export interface CreateWatchlistInput {
  readonly userId: string;
  readonly name: string;
  readonly description: string | null;
  readonly sourceIds?: readonly string[];
}

export interface UpdateWatchlistInput {
  readonly name?: string;
  readonly description?: string | null;
}

export interface WatchlistRepositoryPort {
  create(input: CreateWatchlistInput): Promise<WatchlistRecord>;
  listByUser(userId: string): Promise<WatchlistRecord[]>;
  findByIdForUser(id: string, userId: string): Promise<WatchlistRecord | null>;
  updateById(id: string, input: UpdateWatchlistInput): Promise<WatchlistRecord>;
  setSources(watchlistId: string, sourceIds: readonly string[]): Promise<WatchlistRecord>;
  deleteById(id: string): Promise<void>;
}

export interface CreateAlertRuleInput {
  readonly watchlistId: string;
  readonly name: string;
  readonly includeTerms: readonly string[];
  readonly excludeTerms: readonly string[];
  readonly matchMode: MatchMode;
  readonly wholeWord: boolean;
}

export interface UpdateAlertRuleInput {
  readonly name?: string;
  readonly includeTerms?: readonly string[];
  readonly excludeTerms?: readonly string[];
  readonly matchMode?: MatchMode;
  readonly wholeWord?: boolean;
  readonly isActive?: boolean;
}

export interface AlertRuleRepositoryPort {
  create(input: CreateAlertRuleInput): Promise<AlertRuleRecord>;
  listByWatchlist(watchlistId: string): Promise<AlertRuleRecord[]>;
  listActiveByUser(userId: string): Promise<AlertRuleRecord[]>;
  findByIdForUser(id: string, userId: string): Promise<AlertRuleRecord | null>;
  updateById(id: string, input: UpdateAlertRuleInput): Promise<AlertRuleRecord>;
  deleteById(id: string): Promise<void>;
}

export interface IngestedArticleInput {
  readonly sourceId: string;
  readonly externalId: string | null;
  readonly rawUrl: string;
  readonly canonicalUrl: string;
  readonly urlHash: string;
  readonly title: string;
  readonly summary: string | null;
  readonly author: string | null;
  readonly engagementScore: number;
  readonly simhashHex: string;
  readonly minhashSignature: readonly number[];
  readonly publishedAt: Date;
}

export interface FeedQueryOptions {
  readonly userId: string;
  readonly sourceIds?: readonly string[];
  readonly search?: string;
  readonly sort?: 'rank' | 'recent';
  readonly limit: number;
  readonly offset: number;
}

export interface ClusterRepositoryPort {
  findArticleBySourceAndUrlHash(sourceId: string, urlHash: string): Promise<ArticleRecord | null>;
  findRecentArticlesForUser(userId: string, since: Date, limit: number): Promise<ArticleRecord[]>;
  createClusterWithArticle(params: {
    readonly clusterKey: string;
    readonly rankScore: number;
    readonly article: IngestedArticleInput;
  }): Promise<{ readonly cluster: ClusterRecord; readonly article: ArticleRecord }>;
  attachArticleToCluster(params: {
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
  }): Promise<{ readonly cluster: ClusterRecord; readonly article: ArticleRecord }>;
  queryFeed(
    options: FeedQueryOptions,
  ): Promise<{ readonly items: ClusterDetail[]; readonly total: number }>;
  findClusterByIdForUser(clusterId: string, userId: string): Promise<ClusterDetail | null>;
  countArticlesInCluster(clusterId: string): Promise<number>;
  getClusterArticles(clusterId: string): Promise<ArticleRecord[]>;
}

export interface CreateAlertHitInput {
  readonly userId: string;
  readonly watchlistId: string;
  readonly ruleId: string;
  readonly articleId: string;
  readonly clusterId: string;
  readonly matchedTerms: readonly string[];
}

export interface AlertHitQueryOptions {
  readonly userId: string;
  readonly watchlistId?: string;
  readonly unreadOnly?: boolean;
  readonly limit: number;
  readonly offset: number;
}

export interface AlertHitRepositoryPort {
  createIfAbsent(
    input: CreateAlertHitInput,
  ): Promise<{ readonly hit: AlertHitRecord; readonly created: boolean }>;
  listByUser(
    options: AlertHitQueryOptions,
  ): Promise<{ readonly items: AlertHitRecord[]; readonly total: number }>;
  markRead(hitId: string, userId: string): Promise<AlertHitRecord | null>;
  markAllRead(userId: string, watchlistId?: string): Promise<number>;
}

export interface BookmarkRepositoryPort {
  add(userId: string, clusterId: string): Promise<BookmarkRecord>;
  remove(userId: string, clusterId: string): Promise<void>;
  listClusterIds(userId: string, clusterIds: readonly string[]): Promise<Set<string>>;
  listClustersByUser(
    userId: string,
    limit: number,
    offset: number,
  ): Promise<{ readonly items: ClusterDetail[]; readonly total: number }>;
}

export interface CreateNotificationChannelInput {
  readonly userId: string;
  readonly kind: NotificationKind;
  readonly label: string;
  readonly webhookUrl: string | null;
  readonly telegramToken: string | null;
  readonly telegramChatId: string | null;
}

export interface UpdateNotificationChannelInput {
  readonly label?: string;
  readonly isActive?: boolean;
  readonly lastSentAt?: Date | null;
  readonly lastError?: string | null;
}

export interface NotificationChannelRepositoryPort {
  create(input: CreateNotificationChannelInput): Promise<NotificationChannelRecord>;
  listByUser(userId: string): Promise<NotificationChannelRecord[]>;
  listActiveByUser(userId: string): Promise<NotificationChannelRecord[]>;
  findByIdForUser(id: string, userId: string): Promise<NotificationChannelRecord | null>;
  updateById(id: string, input: UpdateNotificationChannelInput): Promise<NotificationChannelRecord>;
  deleteById(id: string): Promise<void>;
}
