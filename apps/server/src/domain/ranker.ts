import type { StoryCluster } from './clustering.js';

export interface RankOptions {
  readonly nowMs: number;
  readonly gravity?: number;
  readonly sourceBoostExponent?: number;
}

export interface RankedStoryCluster extends StoryCluster {
  readonly score: number;
}

/**
 * Computes a deterministic cross-source velocity score:
 * rewards stories corroborated across multiple independent sources while
 * applying Hacker-News-style exponential time decay.
 */
export function computeClusterScore(cluster: StoryCluster, options: RankOptions): number {
  const gravity = options.gravity ?? 1.5;
  const sourceExponent = options.sourceBoostExponent ?? 1.35;

  const ageHours = Math.max(0, (options.nowMs - cluster.latestPublishedAtMs) / 3_600_000);
  const sourceCount = Math.max(1, cluster.distinctSourceIds.length);
  const baseEngagement = 1 + Math.log1p(Math.max(0, cluster.totalEngagement));

  const numerator = baseEngagement * Math.pow(sourceCount, sourceExponent);
  const denominator = Math.pow(ageHours + 2, gravity);
  return numerator / denominator;
}

export function rankStoryClusters(
  clusters: readonly StoryCluster[],
  options: RankOptions,
): RankedStoryCluster[] {
  return clusters
    .map((cluster) => ({
      ...cluster,
      score: computeClusterScore(cluster, options),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.latestPublishedAtMs !== a.latestPublishedAtMs) {
        return b.latestPublishedAtMs - a.latestPublishedAtMs;
      }
      return a.canonicalArticleId.localeCompare(b.canonicalArticleId);
    });
}
