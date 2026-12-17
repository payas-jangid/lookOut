import { AlertRuleEngine, type AlertRuleMatch, type AlertRuleSpec } from '../../domain/index.js';
import { NotFoundError, ValidationError } from '../errors.js';
import type { AlertRuleRecord, MatchMode } from '../models.js';
import type { AlertRuleRepositoryPort, WatchlistRepositoryPort } from '../ports/index.js';

function cleanTerms(terms: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of terms) {
    const clean = t.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function toRuleSpec(rule: AlertRuleRecord): AlertRuleSpec {
  return {
    id: rule.id,
    watchlistId: rule.watchlistId,
    name: rule.name,
    includeTerms: rule.includeTerms,
    excludeTerms: rule.excludeTerms,
    matchMode: rule.matchMode === 'ALL' ? 'all' : 'any',
    wholeWord: rule.wholeWord,
  };
}

export class AlertRuleService {
  constructor(
    private readonly rules: AlertRuleRepositoryPort,
    private readonly watchlists: WatchlistRepositoryPort,
  ) {}

  async createRule(input: {
    readonly userId: string;
    readonly watchlistId: string;
    readonly name: string;
    readonly includeTerms: readonly string[];
    readonly excludeTerms?: readonly string[];
    readonly matchMode?: MatchMode;
    readonly wholeWord?: boolean;
  }): Promise<AlertRuleRecord> {
    const watchlist = await this.watchlists.findByIdForUser(input.watchlistId, input.userId);
    if (!watchlist) {
      throw new NotFoundError('Watchlist not found');
    }

    const includeTerms = cleanTerms(input.includeTerms);
    if (includeTerms.length === 0) {
      throw new ValidationError('At least one non-empty include term is required');
    }

    return this.rules.create({
      watchlistId: input.watchlistId,
      name: input.name.trim(),
      includeTerms,
      excludeTerms: cleanTerms(input.excludeTerms ?? []),
      matchMode: input.matchMode ?? 'ANY',
      wholeWord: input.wholeWord ?? true,
    });
  }

  async listByWatchlist(watchlistId: string, userId: string): Promise<AlertRuleRecord[]> {
    const watchlist = await this.watchlists.findByIdForUser(watchlistId, userId);
    if (!watchlist) {
      throw new NotFoundError('Watchlist not found');
    }
    return this.rules.listByWatchlist(watchlistId);
  }

  async updateRule(
    ruleId: string,
    userId: string,
    patch: {
      readonly name?: string;
      readonly includeTerms?: readonly string[];
      readonly excludeTerms?: readonly string[];
      readonly matchMode?: MatchMode;
      readonly wholeWord?: boolean;
      readonly isActive?: boolean;
    },
  ): Promise<AlertRuleRecord> {
    const existing = await this.rules.findByIdForUser(ruleId, userId);
    if (!existing) {
      throw new NotFoundError('Alert rule not found');
    }

    const cleanedIncludes =
      patch.includeTerms !== undefined ? cleanTerms(patch.includeTerms) : undefined;
    if (cleanedIncludes !== undefined && cleanedIncludes.length === 0) {
      throw new ValidationError('At least one non-empty include term is required');
    }

    return this.rules.updateById(ruleId, {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(cleanedIncludes !== undefined ? { includeTerms: cleanedIncludes } : {}),
      ...(patch.excludeTerms !== undefined
        ? { excludeTerms: cleanTerms(patch.excludeTerms) }
        : {}),
      ...(patch.matchMode !== undefined ? { matchMode: patch.matchMode } : {}),
      ...(patch.wholeWord !== undefined ? { wholeWord: patch.wholeWord } : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
    });
  }

  async deleteRule(ruleId: string, userId: string): Promise<void> {
    const existing = await this.rules.findByIdForUser(ruleId, userId);
    if (!existing) {
      throw new NotFoundError('Alert rule not found');
    }
    await this.rules.deleteById(ruleId);
  }

  async previewActiveRules(
    userId: string,
    sampleTexts: readonly string[],
  ): Promise<Array<{ readonly text: string; readonly matches: readonly AlertRuleMatch[] }>> {
    const activeRules = await this.rules.listActiveByUser(userId);
    const engine = new AlertRuleEngine(activeRules.map(toRuleSpec));
    return sampleTexts.map((text) => ({
      text,
      matches: engine.evaluate(text),
    }));
  }
}
