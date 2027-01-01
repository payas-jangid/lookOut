import { randomUUID } from 'node:crypto';
import type {
  JobOpeningRecord,
  JobStatus,
  LatexResumeRecord,
  UserProfileRecord,
} from '../../../application/models.js';
import type {
  CreateJobOpeningInput,
  CreateLatexResumeInput,
  JobOpeningRepositoryPort,
  LatexResumeRepositoryPort,
  UpdateJobOpeningInput,
  UpdateLatexResumeInput,
  UpsertUserProfileInput,
  UserProfileRepositoryPort,
} from '../../../application/ports/index.js';
import type { InMemoryState } from './inMemoryRepositories.js';

export class InMemoryUserProfileRepository implements UserProfileRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async findByUserId(userId: string): Promise<UserProfileRecord | null> {
    return this.state.profiles.get(userId) ?? null;
  }

  async upsert(input: UpsertUserProfileInput): Promise<UserProfileRecord> {
    const existing = this.state.profiles.get(input.userId);
    const now = new Date();
    const record: UserProfileRecord = {
      id: existing?.id ?? randomUUID(),
      userId: input.userId,
      gradYear: input.gradYear,
      degree: input.degree,
      branch: input.branch,
      cgpa: input.cgpa,
      cgpaScale: input.cgpaScale,
      preferredLocations: [...input.preferredLocations],
      targetRoles: [...input.targetRoles],
      openToUnpaid: input.openToUnpaid,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.state.profiles.set(input.userId, record);
    return record;
  }
}

export class InMemoryLatexResumeRepository implements LatexResumeRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async create(input: CreateLatexResumeInput): Promise<LatexResumeRecord> {
    const now = new Date();
    const record: LatexResumeRecord = {
      id: randomUUID(),
      userId: input.userId,
      name: input.name,
      contentTex: input.contentTex,
      isDefault: input.isDefault,
      createdAt: now,
      updatedAt: now,
    };
    this.state.resumes.set(record.id, record);
    return record;
  }

  async listByUser(userId: string): Promise<LatexResumeRecord[]> {
    return Array.from(this.state.resumes.values())
      .filter((r) => r.userId === userId)
      .sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });
  }

  async findByIdForUser(id: string, userId: string): Promise<LatexResumeRecord | null> {
    const row = this.state.resumes.get(id);
    if (!row || row.userId !== userId) return null;
    return row;
  }

  async findDefaultForUser(userId: string): Promise<LatexResumeRecord | null> {
    const list = await this.listByUser(userId);
    return list.find((r) => r.isDefault) ?? list[0] ?? null;
  }

  async updateById(
    id: string,
    _userId: string,
    input: UpdateLatexResumeInput,
  ): Promise<LatexResumeRecord> {
    const existing = this.state.resumes.get(id)!;
    const updated: LatexResumeRecord = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.contentTex !== undefined ? { contentTex: input.contentTex } : {}),
      ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
      updatedAt: new Date(),
    };
    this.state.resumes.set(id, updated);
    return updated;
  }

  async clearDefaultExcept(userId: string, keepId: string): Promise<void> {
    for (const [id, row] of this.state.resumes.entries()) {
      if (row.userId === userId && id !== keepId && row.isDefault) {
        this.state.resumes.set(id, { ...row, isDefault: false, updatedAt: new Date() });
      }
    }
  }

  async deleteById(id: string): Promise<void> {
    this.state.resumes.delete(id);
  }
}

export class InMemoryJobOpeningRepository implements JobOpeningRepositoryPort {
  constructor(private readonly state: InMemoryState) {}

  async create(input: CreateJobOpeningInput): Promise<JobOpeningRecord> {
    const now = new Date();
    const record: JobOpeningRecord = {
      id: randomUUID(),
      ...input,
      eligibleBatches: [...input.eligibleBatches],
      degreeHints: [...input.degreeHints],
      requiredSkills: [...input.requiredSkills],
      preferredSkills: [...input.preferredSkills],
      summaryBullets: [...input.summaryBullets],
      createdAt: now,
      updatedAt: now,
    };
    this.state.jobOpenings.set(record.id, record);
    return record;
  }

  async listByUser(userId: string, status?: JobStatus): Promise<JobOpeningRecord[]> {
    return Array.from(this.state.jobOpenings.values())
      .filter((j) => j.userId === userId && (!status || j.status === status))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async findByIdForUser(id: string, userId: string): Promise<JobOpeningRecord | null> {
    const row = this.state.jobOpenings.get(id);
    if (!row || row.userId !== userId) return null;
    return row;
  }

  async findByCanonicalSourceUrlForUser(
    canonicalSourceUrl: string,
    userId: string,
  ): Promise<JobOpeningRecord | null> {
    for (const row of this.state.jobOpenings.values()) {
      if (row.userId === userId && row.canonicalSourceUrl === canonicalSourceUrl) {
        return row;
      }
    }
    return null;
  }

  async findByClusterIdForUser(
    clusterId: string,
    userId: string,
  ): Promise<JobOpeningRecord | null> {
    for (const row of this.state.jobOpenings.values()) {
      if (row.userId === userId && row.clusterId === clusterId) {
        return row;
      }
    }
    return null;
  }

  async updateById(id: string, input: UpdateJobOpeningInput): Promise<JobOpeningRecord> {
    const existing = this.state.jobOpenings.get(id)!;
    const updated: JobOpeningRecord = {
      ...existing,
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.applyUrl !== undefined ? { applyUrl: input.applyUrl } : {}),
      ...(input.roleTitle !== undefined ? { roleTitle: input.roleTitle } : {}),
      ...(input.company !== undefined ? { company: input.company } : {}),
      ...(input.jobType !== undefined ? { jobType: input.jobType } : {}),
      ...(input.workMode !== undefined ? { workMode: input.workMode } : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
      ...(input.eligibleBatches !== undefined
        ? { eligibleBatches: [...input.eligibleBatches] }
        : {}),
      ...(input.degreeHints !== undefined ? { degreeHints: [...input.degreeHints] } : {}),
      ...(input.minCgpa !== undefined ? { minCgpa: input.minCgpa } : {}),
      ...(input.cgpaScale !== undefined ? { cgpaScale: input.cgpaScale } : {}),
      ...(input.compensation !== undefined ? { compensation: input.compensation } : {}),
      ...(input.isUnpaid !== undefined ? { isUnpaid: input.isUnpaid } : {}),
      ...(input.duration !== undefined ? { duration: input.duration } : {}),
      ...(input.deadline !== undefined ? { deadline: input.deadline } : {}),
      ...(input.requiredSkills !== undefined ? { requiredSkills: [...input.requiredSkills] } : {}),
      ...(input.preferredSkills !== undefined
        ? { preferredSkills: [...input.preferredSkills] }
        : {}),
      ...(input.summaryBullets !== undefined ? { summaryBullets: [...input.summaryBullets] } : {}),
      ...(input.rawText !== undefined ? { rawText: input.rawText } : {}),
      ...(input.extractorSource !== undefined ? { extractorSource: input.extractorSource } : {}),
      ...(input.fetchWarning !== undefined ? { fetchWarning: input.fetchWarning } : {}),
      updatedAt: new Date(),
    };
    this.state.jobOpenings.set(id, updated);
    return updated;
  }

  async deleteById(id: string): Promise<void> {
    this.state.jobOpenings.delete(id);
  }
}
