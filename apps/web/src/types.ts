export type SourceKind = 'RSS' | 'REDDIT_RSS' | 'GITHUB_ATOM' | 'HACKER_NEWS' | 'MOCK';
export type MatchMode = 'ANY' | 'ALL';
export type NotificationKind = 'DISCORD' | 'TELEGRAM';

export interface SafeNotificationChannel {
  readonly id: string;
  readonly kind: NotificationKind;
  readonly label: string;
  readonly maskedTarget: string;
  readonly isActive: boolean;
  readonly lastSentAt: string | null;
  readonly lastError: string | null;
  readonly createdAt: string;
}

export interface SafeUser {
  readonly id: string;
  readonly email: string;
  readonly username: string;
  readonly isGuest: boolean;
  readonly createdAt: string;
}

export interface AuthResponse {
  readonly accessToken: string;
  readonly user: SafeUser;
}

export interface SourceRecord {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly kind: SourceKind;
  readonly url: string;
  readonly canonicalUrl: string;
  readonly isActive: boolean;
  readonly pollIntervalSec: number;
  readonly lastPolledAt: string | null;
  readonly createdAt: string;
}

export interface WatchlistRecord {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly description: string | null;
  readonly sourceIds: readonly string[];
  readonly createdAt: string;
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
}

export interface ArticleRecord {
  readonly id: string;
  readonly sourceId: string;
  readonly sourceName?: string;
  readonly clusterId: string;
  readonly canonicalUrl: string;
  readonly title: string;
  readonly summary: string | null;
  readonly author: string | null;
  readonly engagementScore: number;
  readonly publishedAt: string;
}

export interface ClusterDetail {
  readonly id: string;
  readonly clusterKey: string;
  readonly canonicalTitle: string;
  readonly canonicalUrl: string;
  readonly representativeSummary: string | null;
  readonly sourceCount: number;
  readonly articleCount: number;
  readonly totalEngagement: number;
  readonly rankScore: number;
  readonly latestPublishedAt: string;
  readonly isBookmarked?: boolean;
  readonly articles: readonly ArticleRecord[];
}

export interface AlertHitRecord {
  readonly id: string;
  readonly watchlistId: string;
  readonly ruleId: string;
  readonly ruleName?: string;
  readonly articleId: string;
  readonly clusterId: string;
  readonly clusterTitle?: string;
  readonly clusterUrl?: string;
  readonly matchedTerms: readonly string[];
  readonly isRead: boolean;
  readonly createdAt: string;
}

export interface RulePreviewResult {
  readonly text: string;
  readonly matches: readonly {
    readonly ruleId: string;
    readonly watchlistId: string;
    readonly ruleName: string;
    readonly matchedIncludeTerms: readonly string[];
  }[];
}

export interface MetricsSnapshot {
  readonly counters: Record<string, number>;
  readonly gauges: Record<string, number>;
  readonly histograms: Record<
    string,
    {
      readonly count: number;
      readonly p50Ms: number;
      readonly p95Ms: number;
      readonly p99Ms: number;
    }
  >;
}

export type WsRealtimeEvent =
  | { readonly type: 'connected'; readonly userId: string; readonly username: string }
  | { readonly type: 'pong'; readonly timestamp: string }
  | { readonly type: 'alert.created'; readonly userId: string; readonly alert: AlertHitRecord }
  | {
      readonly type: 'cluster.updated';
      readonly userId: string;
      readonly cluster: { readonly id: string; readonly canonicalTitle: string };
      readonly isNew: boolean;
    };
