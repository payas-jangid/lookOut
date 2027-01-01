export type SourceKind = 'RSS' | 'REDDIT_RSS' | 'GITHUB_ATOM' | 'HACKER_NEWS' | 'MOCK';

export type MatchMode = 'ANY' | 'ALL';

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

export type JobStatus = 'SAVED' | 'APPLIED' | 'SKIPPED';
export type JobType = 'INTERNSHIP' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'UNKNOWN';
export type WorkMode = 'REMOTE' | 'HYBRID' | 'ONSITE' | 'UNKNOWN';
export type ExtractorSource = 'HEURISTIC' | 'LLM' | 'HYBRID';

export interface UserProfileRecord {
  readonly id: string;
  readonly userId: string;
  readonly gradYear: number | null;
  readonly degree: string | null;
  readonly branch: string | null;
  readonly cgpa: number | null;
  readonly cgpaScale: number | null;
  readonly preferredLocations: readonly string[];
  readonly targetRoles: readonly string[];
  readonly openToUnpaid: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface LatexResumeRecord {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly contentTex: string;
  readonly isDefault: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface JobOpeningRecord {
  readonly id: string;
  readonly userId: string;
  readonly clusterId: string | null;
  readonly sourceUrl: string | null;
  readonly canonicalSourceUrl: string | null;
  readonly applyUrl: string | null;
  readonly roleTitle: string;
  readonly company: string | null;
  readonly jobType: JobType;
  readonly workMode: WorkMode;
  readonly location: string | null;
  readonly eligibleBatches: readonly number[];
  readonly degreeHints: readonly string[];
  readonly minCgpa: number | null;
  readonly cgpaScale: number | null;
  readonly compensation: string | null;
  readonly isUnpaid: boolean;
  readonly duration: string | null;
  readonly deadline: string | null;
  readonly requiredSkills: readonly string[];
  readonly preferredSkills: readonly string[];
  readonly summaryBullets: readonly string[];
  readonly rawText: string;
  readonly extractorSource: ExtractorSource;
  readonly fetchWarning: string | null;
  readonly status: JobStatus;
  readonly notes: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
