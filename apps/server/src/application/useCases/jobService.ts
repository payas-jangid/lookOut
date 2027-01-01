import {
  analyzeResumeAgainstJob,
  canonicalizeUrl,
  evaluateJobFit,
  extractJobDetailsHeuristic,
  mergeJobDetails,
  normalizeSkillName,
  parseLatexResume,
  type FitCheckItem,
  type FitVerdict,
  type ResumeFitAnalysis,
  type StructuredJobDetails,
} from '../../domain/index.js';
import { NotFoundError, ValidationError } from '../errors.js';
import type { ExtractorSource, JobOpeningRecord, JobStatus, LatexResumeRecord } from '../models.js';
import type {
  ClusterRepositoryPort,
  JobOpeningRepositoryPort,
  JobPageFetcherPort,
  LatexResumeRepositoryPort,
  LlmJdExtractorPort,
  LoggerPort,
  UserProfileRepositoryPort,
} from '../ports/index.js';
import { toProfileFacts } from './profileService.js';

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

function toStructuredDetails(job: JobOpeningRecord): StructuredJobDetails {
  return {
    roleTitle: job.roleTitle,
    company: job.company,
    jobType: job.jobType,
    workMode: job.workMode,
    location: job.location,
    eligibleBatches: job.eligibleBatches,
    degreeHints: job.degreeHints,
    minCgpa: job.minCgpa,
    cgpaScale: job.cgpaScale,
    compensation: job.compensation,
    isUnpaid: job.isUnpaid,
    duration: job.duration,
    deadline: job.deadline,
    applyUrl: job.applyUrl,
    requiredSkills: job.requiredSkills,
    preferredSkills: job.preferredSkills,
    summaryBullets: job.summaryBullets,
  };
}

function scoreResumes(
  details: StructuredJobDetails,
  resumes: readonly LatexResumeRecord[],
): ResumeScoreSummary[] {
  return resumes
    .map((r) => {
      const parsed = parseLatexResume(r.contentTex);
      const analysis = analyzeResumeAgainstJob(details, parsed);
      return {
        resumeId: r.id,
        name: r.name,
        isDefault: r.isDefault,
        coveragePct: analysis.coveragePct,
        matchedCount: analysis.matchedRequiredCount + analysis.matchedPreferredCount,
        totalCount: analysis.totalRequiredCount + analysis.totalPreferredCount,
      };
    })
    .sort((a, b) => {
      if (b.coveragePct !== a.coveragePct) return b.coveragePct - a.coveragePct;
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

function safeCanonicalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl?.trim()) return null;
  try {
    return canonicalizeUrl(rawUrl.trim()).canonicalUrl;
  } catch {
    return null;
  }
}

export class JobService {
  constructor(
    private readonly jobs: JobOpeningRepositoryPort,
    private readonly profiles: UserProfileRepositoryPort,
    private readonly resumes: LatexResumeRepositoryPort,
    private readonly clusters: ClusterRepositoryPort,
    private readonly pageFetcher: JobPageFetcherPort,
    private readonly llmExtractor: LlmJdExtractorPort,
    private readonly logger: LoggerPort,
  ) {}

  getExtractorInfo(): { readonly llmAvailable: boolean; readonly llmProvider: string } {
    return {
      llmAvailable: this.llmExtractor.isConfigured(),
      llmProvider: this.llmExtractor.providerName,
    };
  }

  async analyzeJob(input: {
    readonly userId: string;
    readonly clusterId?: string | null;
    readonly url?: string | null;
    readonly rawText?: string | null;
    readonly title?: string | null;
    readonly company?: string | null;
    readonly useLlm?: boolean;
    readonly resumeId?: string | null;
  }): Promise<JobMatchReport> {
    let sourceUrl = input.url?.trim() || null;
    let titleHint = input.title?.trim() || null;
    let companyHint = input.company?.trim() || null;
    let locationHint: string | null = null;
    let applyUrlHint: string | null = null;
    let combinedText = input.rawText?.trim() || '';
    let fetchWarning: string | null = null;
    const clusterId: string | null = input.clusterId ?? null;

    if (clusterId) {
      const cluster = await this.clusters.findClusterByIdForUser(clusterId, input.userId);
      if (!cluster) {
        throw new NotFoundError('Story cluster not found');
      }
      sourceUrl = sourceUrl ?? cluster.canonicalUrl;
      titleHint = titleHint ?? cluster.canonicalTitle;

      const clusterText = [
        cluster.canonicalTitle,
        cluster.representativeSummary ?? '',
        ...cluster.articles.map((a) => `${a.title}\n${a.summary ?? ''}\n${a.canonicalUrl}`),
      ]
        .filter(Boolean)
        .join('\n\n');

      if (!combinedText) {
        combinedText = clusterText;
      }
    }

    if (!sourceUrl && !combinedText) {
      throw new ValidationError('Provide a job URL, a story cluster, or pasted JD text.');
    }

    // Attempt live page fetch when URL is provided and pasted text wasn't explicitly supplied
    if (sourceUrl && !input.rawText?.trim()) {
      try {
        const fetched = await this.pageFetcher.fetchPage(sourceUrl);
        titleHint = titleHint ?? fetched.title;
        companyHint = companyHint ?? fetched.company;
        locationHint = fetched.location;
        applyUrlHint = fetched.applyUrl;
        if (fetched.warning) {
          fetchWarning = fetched.warning;
        }
        if (fetched.text.trim().length > 0) {
          combinedText = clusterId
            ? `${fetched.text.trim()}\n\n--- Feed Context ---\n${combinedText}`
            : fetched.text.trim();
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Unable to fetch page';
        fetchWarning = `Could not fetch URL (${reason}). Paste the JD text directly for full accuracy.`;
        if (!combinedText) {
          combinedText = titleHint ?? sourceUrl;
        }
      }
    }

    if (!combinedText.trim()) {
      throw new ValidationError(
        fetchWarning ?? 'Could not extract readable text. Please paste the JD text.',
      );
    }

    // Cap rawText stored to a reasonable limit
    const storedRawText = combinedText.slice(0, 30_000);
    const heuristic = extractJobDetailsHeuristic({
      title: titleHint,
      company: companyHint,
      url: sourceUrl,
      applyUrl: applyUrlHint,
      location: locationHint,
      text: storedRawText,
    });

    let finalDetails = heuristic;
    let extractorSource: ExtractorSource = 'HEURISTIC';

    const shouldTryLlm = (input.useLlm ?? true) && this.llmExtractor.isConfigured();
    if (shouldTryLlm) {
      try {
        const llmPartial = await this.llmExtractor.extract({
          title: titleHint,
          url: sourceUrl,
          text: storedRawText.slice(0, 12_000),
        });
        if (llmPartial) {
          finalDetails = mergeJobDetails(heuristic, llmPartial);
          extractorSource = 'HYBRID';
        }
      } catch (err) {
        this.logger.warn('Optional LLM JD extraction failed; falling back to heuristic', {
          provider: this.llmExtractor.providerName,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    const canonicalSourceUrl = safeCanonicalUrl(sourceUrl);
    let existing: JobOpeningRecord | null = null;
    if (clusterId) {
      existing = await this.jobs.findByClusterIdForUser(clusterId, input.userId);
    }
    if (!existing && canonicalSourceUrl) {
      existing = await this.jobs.findByCanonicalSourceUrlForUser(canonicalSourceUrl, input.userId);
    }

    let job: JobOpeningRecord;
    if (existing) {
      job = await this.jobs.updateById(existing.id, {
        roleTitle: finalDetails.roleTitle,
        company: finalDetails.company,
        jobType: finalDetails.jobType,
        workMode: finalDetails.workMode,
        location: finalDetails.location,
        applyUrl: finalDetails.applyUrl,
        eligibleBatches: finalDetails.eligibleBatches,
        degreeHints: finalDetails.degreeHints,
        minCgpa: finalDetails.minCgpa,
        cgpaScale: finalDetails.cgpaScale,
        compensation: finalDetails.compensation,
        isUnpaid: finalDetails.isUnpaid,
        duration: finalDetails.duration,
        deadline: finalDetails.deadline,
        requiredSkills: finalDetails.requiredSkills,
        preferredSkills: finalDetails.preferredSkills,
        summaryBullets: finalDetails.summaryBullets,
        rawText: storedRawText,
        extractorSource,
        fetchWarning,
      });
    } else {
      job = await this.jobs.create({
        userId: input.userId,
        clusterId,
        sourceUrl,
        canonicalSourceUrl,
        applyUrl: finalDetails.applyUrl,
        roleTitle: finalDetails.roleTitle,
        company: finalDetails.company,
        jobType: finalDetails.jobType,
        workMode: finalDetails.workMode,
        location: finalDetails.location,
        eligibleBatches: finalDetails.eligibleBatches,
        degreeHints: finalDetails.degreeHints,
        minCgpa: finalDetails.minCgpa,
        cgpaScale: finalDetails.cgpaScale,
        compensation: finalDetails.compensation,
        isUnpaid: finalDetails.isUnpaid,
        duration: finalDetails.duration,
        deadline: finalDetails.deadline,
        requiredSkills: finalDetails.requiredSkills,
        preferredSkills: finalDetails.preferredSkills,
        summaryBullets: finalDetails.summaryBullets,
        rawText: storedRawText,
        extractorSource,
        fetchWarning,
        status: 'SAVED',
        notes: null,
      });
    }

    return this.buildMatchReport(job, input.userId, input.resumeId ?? undefined);
  }

  async listJobs(userId: string, status?: JobStatus): Promise<JobWithFitSummary[]> {
    const [jobs, profile, userResumes] = await Promise.all([
      this.jobs.listByUser(userId, status),
      this.profiles.findByUserId(userId),
      this.resumes.listByUser(userId),
    ]);

    const profileFacts = toProfileFacts(profile);
    return jobs.map((job) => {
      const details = toStructuredDetails(job);
      const fit = evaluateJobFit(details, profileFacts, null);
      const scores = scoreResumes(details, userResumes);
      return {
        ...job,
        fitVerdict: fit.fitVerdict,
        bestResume: scores[0] ?? null,
      };
    });
  }

  async getJobMatch(jobId: string, userId: string, resumeId?: string): Promise<JobMatchReport> {
    const job = await this.jobs.findByIdForUser(jobId, userId);
    if (!job) {
      throw new NotFoundError('Saved job not found');
    }
    return this.buildMatchReport(job, userId, resumeId);
  }

  async updateJob(
    jobId: string,
    userId: string,
    input: {
      readonly status?: JobStatus;
      readonly notes?: string | null;
      readonly applyUrl?: string | null;
      readonly roleTitle?: string;
      readonly company?: string | null;
      readonly location?: string | null;
      readonly eligibleBatches?: readonly number[];
      readonly requiredSkills?: readonly string[];
      readonly preferredSkills?: readonly string[];
    },
  ): Promise<JobMatchReport> {
    const existing = await this.jobs.findByIdForUser(jobId, userId);
    if (!existing) {
      throw new NotFoundError('Saved job not found');
    }

    const updated = await this.jobs.updateById(jobId, {
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
      ...(input.applyUrl !== undefined ? { applyUrl: input.applyUrl?.trim() || null } : {}),
      ...(input.roleTitle !== undefined ? { roleTitle: input.roleTitle.trim() } : {}),
      ...(input.company !== undefined ? { company: input.company?.trim() || null } : {}),
      ...(input.location !== undefined ? { location: input.location?.trim() || null } : {}),
      ...(input.eligibleBatches !== undefined
        ? {
            eligibleBatches: Array.from(new Set(input.eligibleBatches)).sort((a, b) => a - b),
          }
        : {}),
      ...(input.requiredSkills !== undefined
        ? {
            requiredSkills: Array.from(
              new Set(input.requiredSkills.map(normalizeSkillName).filter(Boolean)),
            ),
          }
        : {}),
      ...(input.preferredSkills !== undefined
        ? {
            preferredSkills: Array.from(
              new Set(input.preferredSkills.map(normalizeSkillName).filter(Boolean)),
            ),
          }
        : {}),
    });

    return this.buildMatchReport(updated, userId);
  }

  async deleteJob(jobId: string, userId: string): Promise<void> {
    const existing = await this.jobs.findByIdForUser(jobId, userId);
    if (!existing) {
      throw new NotFoundError('Saved job not found');
    }
    await this.jobs.deleteById(jobId);
  }

  private async buildMatchReport(
    job: JobOpeningRecord,
    userId: string,
    requestedResumeId?: string,
  ): Promise<JobMatchReport> {
    const [profile, userResumes] = await Promise.all([
      this.profiles.findByUserId(userId),
      this.resumes.listByUser(userId),
    ]);

    const details = toStructuredDetails(job);
    const scores = scoreResumes(details, userResumes);

    let chosenResume: LatexResumeRecord | null = null;
    if (requestedResumeId) {
      chosenResume = userResumes.find((r) => r.id === requestedResumeId) ?? null;
      if (!chosenResume) {
        throw new NotFoundError('Resume not found');
      }
    } else {
      chosenResume =
        userResumes.find((r) => r.isDefault) ??
        (scores[0] ? (userResumes.find((r) => r.id === scores[0]!.resumeId) ?? null) : null);
    }

    const parsedResume = chosenResume ? parseLatexResume(chosenResume.contentTex) : null;
    const evaluation = evaluateJobFit(details, toProfileFacts(profile), parsedResume);

    return {
      job,
      fitVerdict: evaluation.fitVerdict,
      fitChecks: evaluation.fitChecks,
      selectedResume: chosenResume
        ? { id: chosenResume.id, name: chosenResume.name, isDefault: chosenResume.isDefault }
        : null,
      resumeAnalysis: evaluation.resumeAnalysis,
      resumeScores: scores,
      llmAvailable: this.llmExtractor.isConfigured(),
      llmProvider: this.llmExtractor.providerName,
    };
  }
}
