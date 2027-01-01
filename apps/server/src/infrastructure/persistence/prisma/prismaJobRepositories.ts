import type { PrismaClient } from '@prisma/client';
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

export class PrismaUserProfileRepository implements UserProfileRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findByUserId(userId: string): Promise<UserProfileRecord | null> {
    return this.prisma.userProfile.findUnique({ where: { userId } });
  }

  async upsert(input: UpsertUserProfileInput): Promise<UserProfileRecord> {
    return this.prisma.userProfile.upsert({
      where: { userId: input.userId },
      create: {
        userId: input.userId,
        gradYear: input.gradYear,
        degree: input.degree,
        branch: input.branch,
        cgpa: input.cgpa,
        cgpaScale: input.cgpaScale,
        preferredLocations: [...input.preferredLocations],
        targetRoles: [...input.targetRoles],
        openToUnpaid: input.openToUnpaid,
      },
      update: {
        gradYear: input.gradYear,
        degree: input.degree,
        branch: input.branch,
        cgpa: input.cgpa,
        cgpaScale: input.cgpaScale,
        preferredLocations: [...input.preferredLocations],
        targetRoles: [...input.targetRoles],
        openToUnpaid: input.openToUnpaid,
      },
    });
  }
}

export class PrismaLatexResumeRepository implements LatexResumeRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreateLatexResumeInput): Promise<LatexResumeRecord> {
    return this.prisma.latexResume.create({ data: input });
  }

  async listByUser(userId: string): Promise<LatexResumeRecord[]> {
    return this.prisma.latexResume.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async findByIdForUser(id: string, userId: string): Promise<LatexResumeRecord | null> {
    return this.prisma.latexResume.findFirst({ where: { id, userId } });
  }

  async findDefaultForUser(userId: string): Promise<LatexResumeRecord | null> {
    const row = await this.prisma.latexResume.findFirst({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    return row;
  }

  async updateById(
    id: string,
    _userId: string,
    input: UpdateLatexResumeInput,
  ): Promise<LatexResumeRecord> {
    return this.prisma.latexResume.update({
      where: { id },
      data: input,
    });
  }

  async clearDefaultExcept(userId: string, keepId: string): Promise<void> {
    await this.prisma.latexResume.updateMany({
      where: { userId, id: { not: keepId }, isDefault: true },
      data: { isDefault: false },
    });
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.latexResume.delete({ where: { id } });
  }
}

export class PrismaJobOpeningRepository implements JobOpeningRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreateJobOpeningInput): Promise<JobOpeningRecord> {
    return this.prisma.jobOpening.create({
      data: {
        ...input,
        eligibleBatches: [...input.eligibleBatches],
        degreeHints: [...input.degreeHints],
        requiredSkills: [...input.requiredSkills],
        preferredSkills: [...input.preferredSkills],
        summaryBullets: [...input.summaryBullets],
      },
    });
  }

  async listByUser(userId: string, status?: JobStatus): Promise<JobOpeningRecord[]> {
    return this.prisma.jobOpening.findMany({
      where: { userId, ...(status ? { status } : {}) },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findByIdForUser(id: string, userId: string): Promise<JobOpeningRecord | null> {
    return this.prisma.jobOpening.findFirst({ where: { id, userId } });
  }

  async findByCanonicalSourceUrlForUser(
    canonicalSourceUrl: string,
    userId: string,
  ): Promise<JobOpeningRecord | null> {
    return this.prisma.jobOpening.findFirst({ where: { canonicalSourceUrl, userId } });
  }

  async findByClusterIdForUser(
    clusterId: string,
    userId: string,
  ): Promise<JobOpeningRecord | null> {
    return this.prisma.jobOpening.findFirst({ where: { clusterId, userId } });
  }

  async updateById(id: string, input: UpdateJobOpeningInput): Promise<JobOpeningRecord> {
    return this.prisma.jobOpening.update({
      where: { id },
      data: {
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
        ...(input.requiredSkills !== undefined
          ? { requiredSkills: [...input.requiredSkills] }
          : {}),
        ...(input.preferredSkills !== undefined
          ? { preferredSkills: [...input.preferredSkills] }
          : {}),
        ...(input.summaryBullets !== undefined
          ? { summaryBullets: [...input.summaryBullets] }
          : {}),
        ...(input.rawText !== undefined ? { rawText: input.rawText } : {}),
        ...(input.extractorSource !== undefined ? { extractorSource: input.extractorSource } : {}),
        ...(input.fetchWarning !== undefined ? { fetchWarning: input.fetchWarning } : {}),
      },
    });
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.jobOpening.delete({ where: { id } });
  }
}
