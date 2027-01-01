export type SourceKind = 'RSS' | 'REDDIT_RSS' | 'GITHUB_ATOM' | 'HACKER_NEWS' | 'MOCK';
export type MatchMode = 'ANY' | 'ALL';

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

export type JobStatus = 'SAVED' | 'APPLIED' | 'SKIPPED';
export type JobType = 'INTERNSHIP' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'UNKNOWN';
export type WorkMode = 'REMOTE' | 'HYBRID' | 'ONSITE' | 'UNKNOWN';
export type ExtractorSource = 'HEURISTIC' | 'LLM' | 'HYBRID';
export type FitVerdict = 'GOOD_FIT' | 'PARTIAL_FIT' | 'NOT_ELIGIBLE' | 'NEEDS_PROFILE';
export type FitCheckStatus = 'pass' | 'warn' | 'fail' | 'info';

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
  readonly updatedAt: string;
}

export interface ParsedResumeSection {
  readonly heading: string;
  readonly kind: string;
  readonly text: string;
}

export interface ParsedLatexResume {
  readonly plainText: string;
  readonly sections: readonly ParsedResumeSection[];
  readonly warnings: readonly string[];
  readonly hasDocumentEnv: boolean;
}

export interface ResumeSummary {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly isDefault: boolean;
  readonly sectionCount: number;
  readonly charCount: number;
  readonly warningCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ResumeDetail extends ResumeSummary {
  readonly contentTex: string;
  readonly parsed: ParsedLatexResume;
}

export interface JobOpeningRecord {
  readonly id: string;
  readonly clusterId: string | null;
  readonly sourceUrl: string | null;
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
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ResumeScoreSummary {
  readonly resumeId: string;
  readonly name: string;
  readonly isDefault: boolean;
  readonly coveragePct: number;
  readonly matchedCount: number;
  readonly totalCount: number;
}

export interface JobWithFitSummary extends JobOpeningRecord {
  readonly fitVerdict: FitVerdict;
  readonly bestResume: ResumeScoreSummary | null;
}

export interface FitCheckItem {
  readonly field: string;
  readonly status: FitCheckStatus;
  readonly message: string;
}

export interface MatchedKeyword {
  readonly keyword: string;
  readonly importance: 'required' | 'preferred';
  readonly sections: readonly string[];
}

export interface MissingKeyword {
  readonly keyword: string;
  readonly importance: 'required' | 'preferred';
  readonly suggestedSection: string;
  readonly suggestion: string;
}

export interface ResumeFitAnalysis {
  readonly coveragePct: number;
  readonly matchedRequiredCount: number;
  readonly totalRequiredCount: number;
  readonly matchedPreferredCount: number;
  readonly totalPreferredCount: number;
  readonly matchedKeywords: readonly MatchedKeyword[];
  readonly missingKeywords: readonly MissingKeyword[];
  readonly suggestedLatexSnippet: string | null;
  readonly parseWarnings: readonly string[];
}

export interface JobMatchReport {
  readonly job: JobOpeningRecord;
  readonly fitVerdict: FitVerdict;
  readonly fitChecks: readonly FitCheckItem[];
  readonly selectedResume: {
    readonly id: string;
    readonly name: string;
    readonly isDefault: boolean;
  } | null;
  readonly resumeAnalysis: ResumeFitAnalysis | null;
  readonly resumeScores: readonly ResumeScoreSummary[];
  readonly llmAvailable: boolean;
  readonly llmProvider: string;
}
