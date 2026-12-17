import { ConflictError, NotFoundError, ValidationError } from '../errors.js';
import type { WatchlistRecord } from '../models.js';
import type {
  CachePort,
  SourceRepositoryPort,
  WatchlistRepositoryPort,
} from '../ports/index.js';

export class WatchlistService {
  constructor(
    private readonly watchlists: WatchlistRepositoryPort,
    private readonly sources: SourceRepositoryPort,
    private readonly cache: CachePort,
  ) {}

  async createWatchlist(input: {
    readonly userId: string;
    readonly name: string;
    readonly description?: string | null;
    readonly sourceIds?: readonly string[];
  }): Promise<WatchlistRecord> {
    const cleanName = input.name.trim();
    const existing = (await this.watchlists.listByUser(input.userId)).find(
      (w) => w.name.toLowerCase() === cleanName.toLowerCase(),
    );
    if (existing) {
      throw new ConflictError(`Watchlist "${cleanName}" already exists`);
    }

    const sourceIds = await this.validateOwnedSources(input.userId, input.sourceIds ?? []);
    const created = await this.watchlists.create({
      userId: input.userId,
      name: cleanName,
      description: input.description?.trim() ?? null,
      sourceIds,
    });
    await this.cache.delByPrefix(`feed:${input.userId}:`);
    return created;
  }

  async listWatchlists(userId: string): Promise<WatchlistRecord[]> {
    return this.watchlists.listByUser(userId);
  }

  async updateWatchlist(
    watchlistId: string,
    userId: string,
    patch: { readonly name?: string; readonly description?: string | null },
  ): Promise<WatchlistRecord> {
    const existing = await this.watchlists.findByIdForUser(watchlistId, userId);
    if (!existing) {
      throw new NotFoundError('Watchlist not found');
    }
    const updated = await this.watchlists.updateById(watchlistId, {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.description !== undefined
        ? { description: patch.description === null ? null : patch.description.trim() }
        : {}),
    });
    await this.cache.delByPrefix(`feed:${userId}:`);
    return updated;
  }

  async setWatchlistSources(
    watchlistId: string,
    userId: string,
    sourceIds: readonly string[],
  ): Promise<WatchlistRecord> {
    const existing = await this.watchlists.findByIdForUser(watchlistId, userId);
    if (!existing) {
      throw new NotFoundError('Watchlist not found');
    }
    const validIds = await this.validateOwnedSources(userId, sourceIds);
    const updated = await this.watchlists.setSources(watchlistId, validIds);
    await this.cache.delByPrefix(`feed:${userId}:`);
    return updated;
  }

  async deleteWatchlist(watchlistId: string, userId: string): Promise<void> {
    const existing = await this.watchlists.findByIdForUser(watchlistId, userId);
    if (!existing) {
      throw new NotFoundError('Watchlist not found');
    }
    await this.watchlists.deleteById(watchlistId);
    await this.cache.delByPrefix(`feed:${userId}:`);
  }

  private async validateOwnedSources(
    userId: string,
    sourceIds: readonly string[],
  ): Promise<string[]> {
    if (sourceIds.length === 0) return [];
    const ownedIds = new Set((await this.sources.listByUser(userId)).map((s) => s.id));
    const unique: string[] = [];
    for (const id of sourceIds) {
      if (!ownedIds.has(id)) {
        throw new ValidationError(`Source "${id}" does not belong to this account`);
      }
      if (!unique.includes(id)) unique.push(id);
    }
    return unique;
  }
}
