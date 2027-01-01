import { parseLatexResume, type ParsedLatexResume } from '../../domain/index.js';
import { NotFoundError, ValidationError } from '../errors.js';
import type { LatexResumeRecord } from '../models.js';
import type { LatexResumeRepositoryPort } from '../ports/index.js';

export interface ResumeSummary {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly isDefault: boolean;
  readonly sectionCount: number;
  readonly charCount: number;
  readonly warningCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ResumeDetail extends LatexResumeRecord {
  readonly parsed: ParsedLatexResume;
}

function toSummary(record: LatexResumeRecord): ResumeSummary {
  const parsed = parseLatexResume(record.contentTex);
  return {
    id: record.id,
    userId: record.userId,
    name: record.name,
    isDefault: record.isDefault,
    sectionCount: parsed.sections.length,
    charCount: record.contentTex.length,
    warningCount: parsed.warnings.length,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class ResumeService {
  constructor(private readonly resumes: LatexResumeRepositoryPort) {}

  async listResumes(userId: string): Promise<ResumeSummary[]> {
    const rows = await this.resumes.listByUser(userId);
    return rows.map(toSummary);
  }

  async getResume(id: string, userId: string): Promise<ResumeDetail> {
    const row = await this.resumes.findByIdForUser(id, userId);
    if (!row) {
      throw new NotFoundError('Resume not found');
    }
    return {
      ...row,
      parsed: parseLatexResume(row.contentTex),
    };
  }

  async createResume(input: {
    readonly userId: string;
    readonly name: string;
    readonly contentTex: string;
    readonly isDefault?: boolean;
  }): Promise<ResumeDetail> {
    const name = input.name.trim();
    if (!name) throw new ValidationError('Resume name is required');
    const contentTex = input.contentTex.trim();
    if (!contentTex) throw new ValidationError('LaTeX content is required');

    const existing = await this.resumes.listByUser(input.userId);
    const shouldBeDefault = input.isDefault ?? existing.length === 0;

    const created = await this.resumes.create({
      userId: input.userId,
      name,
      contentTex,
      isDefault: shouldBeDefault,
    });
    if (shouldBeDefault) {
      await this.resumes.clearDefaultExcept(input.userId, created.id);
    }

    return {
      ...created,
      parsed: parseLatexResume(created.contentTex),
    };
  }

  async updateResume(
    id: string,
    userId: string,
    input: {
      readonly name?: string;
      readonly contentTex?: string;
      readonly isDefault?: boolean;
    },
  ): Promise<ResumeDetail> {
    const existing = await this.resumes.findByIdForUser(id, userId);
    if (!existing) {
      throw new NotFoundError('Resume not found');
    }

    const updated = await this.resumes.updateById(id, userId, {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.contentTex !== undefined ? { contentTex: input.contentTex.trim() } : {}),
      ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
    });

    if (input.isDefault) {
      await this.resumes.clearDefaultExcept(userId, updated.id);
    }

    return {
      ...updated,
      parsed: parseLatexResume(updated.contentTex),
    };
  }

  async deleteResume(id: string, userId: string): Promise<void> {
    const existing = await this.resumes.findByIdForUser(id, userId);
    if (!existing) {
      throw new NotFoundError('Resume not found');
    }
    await this.resumes.deleteById(id);

    // Promote the oldest remaining resume to default if the deleted one was default
    if (existing.isDefault) {
      const remaining = await this.resumes.listByUser(userId);
      if (remaining[0]) {
        await this.resumes.updateById(remaining[0].id, userId, { isDefault: true });
      }
    }
  }

  previewLatex(contentTex: string): ParsedLatexResume {
    return parseLatexResume(contentTex);
  }
}
