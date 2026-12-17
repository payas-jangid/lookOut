import { canonicalizeUrl } from '../../domain/index.js';
import { ConflictError, NotFoundError, ValidationError } from '../errors.js';
import type { SourceKind, SourceRecord } from '../models.js';
import type { SourceRepositoryPort } from '../ports/index.js';

export class SourceService {
  constructor(private readonly sources: SourceRepositoryPort) {}

  async createSource(input: {
    readonly userId: string;
    readonly name: string;
    readonly kind: SourceKind;
    readonly url: string;
    readonly pollIntervalSec?: number;
  }): Promise<SourceRecord> {
    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeUrl(input.url).canonicalUrl;
    } catch (err) {
      throw new ValidationError(err instanceof Error ? err.message : 'Invalid source URL');
    }

    const existing = (await this.sources.listByUser(input.userId)).find(
      (s) => s.canonicalUrl === canonicalUrl,
    );
    if (existing) {
      throw new ConflictError('Source URL is already configured in your account');
    }

    return this.sources.create({
      userId: input.userId,
      name: input.name.trim(),
      kind: input.kind,
      url: input.url.trim(),
      canonicalUrl,
      pollIntervalSec: input.pollIntervalSec ?? 300,
    });
  }

  async listSources(userId: string): Promise<SourceRecord[]> {
    return this.sources.listByUser(userId);
  }

  async updateSource(
    sourceId: string,
    userId: string,
    patch: {
      readonly name?: string;
      readonly isActive?: boolean;
      readonly pollIntervalSec?: number;
    },
  ): Promise<SourceRecord> {
    const existing = await this.sources.findByIdForUser(sourceId, userId);
    if (!existing) {
      throw new NotFoundError('Source not found');
    }
    return this.sources.updateById(sourceId, {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      ...(patch.pollIntervalSec !== undefined ? { pollIntervalSec: patch.pollIntervalSec } : {}),
    });
  }

  async deleteSource(sourceId: string, userId: string): Promise<void> {
    const existing = await this.sources.findByIdForUser(sourceId, userId);
    if (!existing) {
      throw new NotFoundError('Source not found');
    }
    await this.sources.deleteById(sourceId);
  }
}
