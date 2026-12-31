import {
  AlertRuleEngine,
  BloomFilter,
  LshIndex,
  areNearDuplicateArticles,
  buildFeatureWeights,
  buildShingles,
  canonicalizeUrl,
  computeClusterScore,
  computeMinHashSignature,
  computeSimHash64,
  type ClusterableArticle,
  type StoryCluster,
} from '../../domain/index.js';
import { NotFoundError, ValidationError } from '../errors.js';
import type { AlertHitRecord, ArticleRecord, ClusterRecord } from '../models.js';
import type {
  AlertHitRepositoryPort,
  AlertRuleRepositoryPort,
  CachePort,
  ClusterRepositoryPort,
  MetricsPort,
  RealtimeEventBusPort,
  SourceRepositoryPort,
  WatchlistRepositoryPort,
} from '../ports/index.js';
import { toRuleSpec } from './alertRuleService.js';

export interface IngestArticleItem {
  readonly externalId?: string | null;
  readonly rawUrl: string;
  readonly title: string;
  readonly summary?: string | null;
  readonly author?: string | null;
  readonly engagementScore?: number;
  readonly publishedAt?: Date;
}

export interface IngestBatchResult {
  readonly ingestedCount: number;
  readonly skippedDuplicateUrlCount: number;
  readonly createdClusterCount: number;
  readonly mergedClusterCount: number;
  readonly alertHitsCreated: number;
  readonly alerts: readonly AlertHitRecord[];
}

function toClusterable(article: ArticleRecord): ClusterableArticle {
  return {
    id: article.id,
    sourceId: article.sourceId,
    canonicalUrl: article.canonicalUrl,
    urlHash: article.urlHash,
    title: article.title,
    summary: article.summary ?? undefined,
    publishedAtMs: article.publishedAt.getTime(),
    engagementScore: article.engagementScore,
  };
}

function pickCanonical(articles: readonly ClusterableArticle[]): ClusterableArticle {
  const sorted = [...articles].sort((a, b) => {
    const engDiff = (b.engagementScore ?? 0) - (a.engagementScore ?? 0);
    if (engDiff !== 0) return engDiff;
    if (a.publishedAtMs !== b.publishedAtMs) return a.publishedAtMs - b.publishedAtMs;
    return a.id.localeCompare(b.id);
  });
  return sorted[0]!;
}

export class IngestService {
  constructor(
    private readonly sources: SourceRepositoryPort,
    private readonly watchlists: WatchlistRepositoryPort,
    private readonly rules: AlertRuleRepositoryPort,
    private readonly clusters: ClusterRepositoryPort,
    private readonly alertHits: AlertHitRepositoryPort,
    private readonly cache: CachePort,
    private readonly eventBus?: RealtimeEventBusPort,
    private readonly metrics?: MetricsPort,
    private readonly alertDispatcher?: {
      dispatchAlert(userId: string, alert: AlertHitRecord): Promise<void>;
    },
  ) {}

  async ingestBatch(input: {
    readonly userId: string;
    readonly sourceId: string;
    readonly items: readonly IngestArticleItem[];
    readonly now?: Date;
  }): Promise<IngestBatchResult> {
    const now = input.now ?? new Date();
    const source = await this.sources.findByIdForUser(input.sourceId, input.userId);
    if (!source) {
      throw new NotFoundError('Source not found');
    }

    const since = new Date(now.getTime() - 72 * 3_600_000);
    const [recentArticles, userWatchlists, activeRules] = await Promise.all([
      this.clusters.findRecentArticlesForUser(input.userId, since, 500),
      this.watchlists.listByUser(input.userId),
      this.rules.listActiveByUser(input.userId),
    ]);

    const applicableWatchlistIds = new Set(
      userWatchlists
        .filter((wl) => wl.sourceIds.length === 0 || wl.sourceIds.includes(input.sourceId))
        .map((wl) => wl.id),
    );
    const applicableRules = activeRules.filter((r) => applicableWatchlistIds.has(r.watchlistId));
    const ruleEngine = new AlertRuleEngine(applicableRules.map(toRuleSpec));

    const lsh = new LshIndex();
    const byId = new Map<string, ArticleRecord>();
    const byUrlHash = new Map<string, ArticleRecord>();
    const sameSourceBloom = new BloomFilter({
      expectedItems: Math.max(500, recentArticles.length + input.items.length),
      falsePositiveRate: 0.01,
    });

    for (const existing of recentArticles) {
      byId.set(existing.id, existing);
      if (!byUrlHash.has(existing.urlHash)) {
        byUrlHash.set(existing.urlHash, existing);
      }
      if (existing.sourceId === input.sourceId) {
        sameSourceBloom.add(existing.urlHash);
      }
      if (existing.minhashSignature.length === lsh.numPermutations) {
        lsh.insert(existing.id, Uint32Array.from(existing.minhashSignature));
      }
    }

    let ingestedCount = 0;
    let skippedDuplicateUrlCount = 0;
    let createdClusterCount = 0;
    let mergedClusterCount = 0;
    const createdAlerts: AlertHitRecord[] = [];

    for (const item of input.items) {
      const canonStart = performance.now();
      let canonicalUrl: string;
      let urlHash: string;
      try {
        const res = canonicalizeUrl(item.rawUrl);
        canonicalUrl = res.canonicalUrl;
        urlHash = res.urlHash;
      } catch (err) {
        throw new ValidationError(err instanceof Error ? err.message : 'Invalid article URL');
      }
      this.metrics?.observeDurationMs(
        'ingest_stage_canonicalize_ms',
        performance.now() - canonStart,
      );

      if (sameSourceBloom.mightContain(urlHash)) {
        const alreadyInSource = await this.clusters.findArticleBySourceAndUrlHash(
          input.sourceId,
          urlHash,
        );
        if (alreadyInSource) {
          skippedDuplicateUrlCount += 1;
          this.metrics?.incrementCounter('ingest_articles_total', { outcome: 'duplicate_url' });
          continue;
        }
      }

      const dedupStart = performance.now();
      const publishedAt = item.publishedAt ?? now;
      const summary = item.summary?.trim() || null;
      const title = item.title.trim();
      const engagementScore = Math.max(0, Math.floor(item.engagementScore ?? 0));
      const combined = summary ? `${title} ${summary}` : title;

      const shingles = buildShingles(combined);
      const minhashSig = computeMinHashSignature(shingles);
      const simhashHex = computeSimHash64(buildFeatureWeights(combined))
        .toString(16)
        .padStart(16, '0');

      const incomingDomain: ClusterableArticle = {
        id: `incoming-${urlHash.slice(0, 12)}`,
        sourceId: input.sourceId,
        canonicalUrl,
        urlHash,
        title,
        summary: summary ?? undefined,
        publishedAtMs: publishedAt.getTime(),
        engagementScore,
      };

      let matchedClusterId: string | null = null;
      const exactCrossSource = byUrlHash.get(urlHash);
      if (exactCrossSource) {
        matchedClusterId = exactCrossSource.clusterId;
      } else {
        const candidateIds = lsh.queryCandidates(minhashSig);
        for (const candidateId of candidateIds) {
          const candidate = byId.get(candidateId);
          if (!candidate) continue;
          const decision = areNearDuplicateArticles(incomingDomain, toClusterable(candidate));
          if (decision.isDuplicate) {
            matchedClusterId = candidate.clusterId;
            break;
          }
        }
      }
      this.metrics?.observeDurationMs(
        'ingest_stage_dedup_cluster_ms',
        performance.now() - dedupStart,
      );

      const articleInput = {
        sourceId: input.sourceId,
        externalId: item.externalId ?? null,
        rawUrl: item.rawUrl.trim(),
        canonicalUrl,
        urlHash,
        title,
        summary,
        author: item.author?.trim() || null,
        engagementScore,
        simhashHex,
        minhashSignature: Array.from(minhashSig),
        publishedAt,
      };

      let cluster: ClusterRecord;
      let persistedArticle: ArticleRecord;
      let isNewCluster = false;

      if (matchedClusterId) {
        const currentMembers = await this.clusters.getClusterArticles(matchedClusterId);
        const allDomain = [...currentMembers.map(toClusterable), incomingDomain];
        const canonical = pickCanonical(allDomain);
        const distinctSources = new Set(allDomain.map((m) => m.sourceId));
        const latestMs = Math.max(...allDomain.map((m) => m.publishedAtMs));
        const totalEng = allDomain.reduce((acc, m) => acc + Math.max(0, m.engagementScore ?? 0), 0);

        const storyCluster: StoryCluster = {
          clusterKey: matchedClusterId,
          canonicalArticleId: canonical.id,
          memberIds: allDomain.map((m) => m.id),
          distinctSourceIds: Array.from(distinctSources),
          latestPublishedAtMs: latestMs,
          totalEngagement: totalEng,
        };
        const rankScore = computeClusterScore(storyCluster, { nowMs: now.getTime() });

        const canonicalSummary =
          canonical.id === incomingDomain.id
            ? summary
            : (currentMembers.find((m) => m.id === canonical.id)?.summary ?? summary);

        const res = await this.clusters.attachArticleToCluster({
          clusterId: matchedClusterId,
          article: articleInput,
          updatedCluster: {
            canonicalTitle: canonical.title,
            canonicalUrl: canonical.canonicalUrl,
            canonicalUrlHash: canonical.urlHash,
            representativeSummary: canonicalSummary,
            sourceCount: distinctSources.size,
            articleCount: allDomain.length,
            totalEngagement: totalEng,
            rankScore,
            latestPublishedAt: new Date(latestMs),
          },
        });
        cluster = res.cluster;
        persistedArticle = res.article;
        mergedClusterCount += 1;
      } else {
        const singleCluster: StoryCluster = {
          clusterKey: urlHash,
          canonicalArticleId: incomingDomain.id,
          memberIds: [incomingDomain.id],
          distinctSourceIds: [input.sourceId],
          latestPublishedAtMs: publishedAt.getTime(),
          totalEngagement: engagementScore,
        };
        const rankScore = computeClusterScore(singleCluster, { nowMs: now.getTime() });

        const res = await this.clusters.createClusterWithArticle({
          clusterKey: `cl_${urlHash.slice(0, 20)}_${publishedAt.getTime().toString(36)}`,
          rankScore,
          article: articleInput,
        });
        cluster = res.cluster;
        persistedArticle = res.article;
        createdClusterCount += 1;
        isNewCluster = true;
      }

      ingestedCount += 1;
      this.metrics?.incrementCounter('ingest_articles_total', {
        outcome: isNewCluster ? 'created_cluster' : 'merged_cluster',
      });
      byId.set(persistedArticle.id, persistedArticle);
      if (!byUrlHash.has(urlHash)) {
        byUrlHash.set(urlHash, persistedArticle);
      }
      sameSourceBloom.add(urlHash);
      lsh.insert(persistedArticle.id, minhashSig);

      if (this.eventBus) {
        await this.eventBus.publish({
          type: 'cluster.updated',
          userId: input.userId,
          cluster,
          isNew: isNewCluster,
        });
      }

      const ahoStart = performance.now();
      const ruleMatches = ruleEngine.evaluate(combined);
      this.metrics?.observeDurationMs('ingest_stage_aho_corasick_ms', performance.now() - ahoStart);
      for (const match of ruleMatches) {
        const hitRes = await this.alertHits.createIfAbsent({
          userId: input.userId,
          watchlistId: match.watchlistId,
          ruleId: match.ruleId,
          articleId: persistedArticle.id,
          clusterId: cluster.id,
          matchedTerms: match.matchedIncludeTerms,
        });
        if (hitRes.created) {
          createdAlerts.push(hitRes.hit);
          this.metrics?.incrementCounter('alert_hits_total');
          if (this.eventBus) {
            await this.eventBus.publish({
              type: 'alert.created',
              userId: input.userId,
              alert: hitRes.hit,
            });
          }
          if (this.alertDispatcher) {
            void this.alertDispatcher.dispatchAlert(input.userId, hitRes.hit).catch(() => {});
          }
        }
      }
    }

    if (ingestedCount > 0) {
      await this.cache.delByPrefix(`feed:${input.userId}:`);
    }

    return {
      ingestedCount,
      skippedDuplicateUrlCount,
      createdClusterCount,
      mergedClusterCount,
      alertHitsCreated: createdAlerts.length,
      alerts: createdAlerts,
    };
  }
}
