export type SourceKind = 'RSS' | 'REDDIT_RSS' | 'GITHUB_ATOM' | 'HACKER_NEWS' | 'MOCK';

export type MatchMode = 'ANY' | 'ALL';

export type NotificationKind = 'DISCORD' | 'TELEGRAM';

export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly username: string;
  readonly passwordHash: string;
  readonly isGuest: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface SafeUser {
  readonly id: string;
  readonly email: string;
  readonly username: string;
  readonly isGuest: boolean;
  readonly createdAt: Date;
}

export interface SourceRecord {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly kind: SourceKind;
  readonly url: string;
  readonly canonicalUrl: string;
  readonly etag: string | null;
  readonly lastModified: string | null;
  readonly isActive: boolean;
  readonly pollIntervalSec: number;
  readonly lastPolledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface WatchlistRecord {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly description: string | null;
  readonly sourceIds: readonly string[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface AlertRuleRecord {
  readonly id: string;
  readonly watchlistId: string;
  readonly name: string;
  readonly includeTerms: readonly string[];
  readonly excludeTerms: readonly string[];
  readonly matchMode: MatchMode;
  readonly wholeWord: boolean;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ArticleRecord {
  readonly id: string;
  readonly sourceId: string;
  readonly sourceName?: string;
  readonly clusterId: string;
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
  readonly ingestedAt: Date;
}

export interface ClusterRecord {
  readonly id: string;
  readonly clusterKey: string;
  readonly canonicalTitle: string;
  readonly canonicalUrl: string;
  readonly canonicalUrlHash: string;
  readonly representativeSummary: string | null;
  readonly sourceCount: number;
  readonly articleCount: number;
  readonly totalEngagement: number;
  readonly rankScore: number;
  readonly latestPublishedAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ClusterDetail extends ClusterRecord {
  readonly articles: readonly ArticleRecord[];
  readonly isBookmarked?: boolean;
}

export interface BookmarkRecord {
  readonly id: string;
  readonly userId: string;
  readonly clusterId: string;
  readonly createdAt: Date;
}

export interface NotificationChannelRecord {
  readonly id: string;
  readonly userId: string;
  readonly kind: NotificationKind;
  readonly label: string;
  readonly webhookUrl: string | null;
  readonly telegramToken: string | null;
  readonly telegramChatId: string | null;
  readonly isActive: boolean;
  readonly lastSentAt: Date | null;
  readonly lastError: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface SafeNotificationChannel {
  readonly id: string;
  readonly kind: NotificationKind;
  readonly label: string;
  readonly maskedTarget: string;
  readonly isActive: boolean;
  readonly lastSentAt: Date | null;
  readonly lastError: string | null;
  readonly createdAt: Date;
}

export interface AlertHitRecord {
  readonly id: string;
  readonly userId: string;
  readonly watchlistId: string;
  readonly ruleId: string;
  readonly ruleName?: string;
  readonly articleId: string;
  readonly clusterId: string;
  readonly clusterTitle?: string;
  readonly clusterUrl?: string;
  readonly matchedTerms: readonly string[];
  readonly isRead: boolean;
  readonly createdAt: Date;
}
