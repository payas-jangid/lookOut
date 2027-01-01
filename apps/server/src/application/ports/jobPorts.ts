import type { StructuredJobDetails } from '../../domain/index.js';
import type {
  ExtractorSource,
  JobOpeningRecord,
  JobStatus,
  JobType,
  LatexResumeRecord,
  UserProfileRecord,
  WorkMode,
} from '../models.js';

export interface UpsertUserProfileInput {
  readonly userId: string;
  readonly gradYear: number | null;
  readonly degree: string | null;
  readonly branch: string | null;
  readonly cgpa: number | null;
  readonly cgpaScale: number | null;
  readonly preferredLocations: readonly string[];
  readonly targetRoles: readonly string[];
  readonly openToUnpaid: boolean;
}

export interface UserProfileRepositoryPort {
  findByUserId(userId: string): Promise<UserProfileRecord | null>;
  upsert(input: UpsertUserProfileInput): Promise<UserProfileRecord>;
}

export interface CreateLatexResumeInput {
  readonly userId: string;
  readonly name: string;
  readonly contentTex: string;
  readonly isDefault: boolean;
}

export interface UpdateLatexResumeInput {
  readonly name?: string;
  readonly contentTex?: string;
  readonly isDefault?: boolean;
}

export interface LatexResumeRepositoryPort {
  create(input: CreateLatexResumeInput): Promise<LatexResumeRecord>;
  listByUser(userId: string): Promise<LatexResumeRecord[]>;
  findByIdForUser(id: string, userId: string): Promise<LatexResumeRecord | null>;
  findDefaultForUser(userId: string): Promise<LatexResumeRecord | null>;
  updateById(id: string, userId: string, input: UpdateLatexResumeInput): Promise<LatexResumeRecord>;
  clearDefaultExcept(userId: string, keepId: string): Promise<void>;
  deleteById(id: string): Promise<void>;
}

export interface CreateJobOpeningInput {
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
}

export interface UpdateJobOpeningInput {
  readonly status?: JobStatus;
  readonly notes?: string | null;
  readonly applyUrl?: string | null;
  readonly roleTitle?: string;
  readonly company?: string | null;
  readonly jobType?: JobType;
  readonly workMode?: WorkMode;
  readonly location?: string | null;
  readonly eligibleBatches?: readonly number[];
  readonly degreeHints?: readonly string[];
  readonly minCgpa?: number | null;
  readonly cgpaScale?: number | null;
  readonly compensation?: string | null;
  readonly isUnpaid?: boolean;
  readonly duration?: string | null;
  readonly deadline?: string | null;
  readonly requiredSkills?: readonly string[];
  readonly preferredSkills?: readonly string[];
  readonly summaryBullets?: readonly string[];
  readonly rawText?: string;
  readonly extractorSource?: ExtractorSource;
  readonly fetchWarning?: string | null;
}

export interface JobOpeningRepositoryPort {
  create(input: CreateJobOpeningInput): Promise<JobOpeningRecord>;
  listByUser(userId: string, status?: JobStatus): Promise<JobOpeningRecord[]>;
  findByIdForUser(id: string, userId: string): Promise<JobOpeningRecord | null>;
  findByCanonicalSourceUrlForUser(
    canonicalSourceUrl: string,
    userId: string,
  ): Promise<JobOpeningRecord | null>;
  findByClusterIdForUser(clusterId: string, userId: string): Promise<JobOpeningRecord | null>;
  updateById(id: string, input: UpdateJobOpeningInput): Promise<JobOpeningRecord>;
  deleteById(id: string): Promise<void>;
}

export interface FetchedJobPage {
  readonly finalUrl: string;
  readonly title: string | null;
  readonly company: string | null;
  readonly location: string | null;
  readonly applyUrl: string | null;
  readonly text: string;
  readonly warning: string | null;
}

export interface JobPageFetcherPort {
  fetchPage(url: string): Promise<FetchedJobPage>;
}

export interface LlmJdExtractorPort {
  isConfigured(): boolean;
  readonly providerName: string;
  extract(input: {
    readonly title: string | null;
    readonly url: string | null;
    readonly text: string;
  }): Promise<Partial<StructuredJobDetails> | null>;
}
