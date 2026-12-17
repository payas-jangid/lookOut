import { describe, expect, it } from 'vitest';
import {
  DisjointSet,
  LshIndex,
  StoryClusterer,
  buildFeatureWeights,
  buildShingles,
  canonicalizeUrl,
  computeMinHashSignature,
  computeSimHash64,
  estimateMinHashJaccard,
  exactJaccard,
  hammingDistance64,
  rankStoryClusters,
  type ClusterableArticle,
} from '../../src/domain/index.js';

function makeArticle(
  id: string,
  sourceId: string,
  url: string,
  title: string,
  publishedAtMs: number,
  engagementScore = 10,
  summary?: string,
): ClusterableArticle {
  const { canonicalUrl, urlHash } = canonicalizeUrl(url);
  return {
    id,
    sourceId,
    canonicalUrl,
    urlHash,
    title,
    summary,
    publishedAtMs,
    engagementScore,
  };
}

describe('MinHash, LSH, and SimHash', () => {
  it('approximates exact Jaccard and retrieves candidate duplicates via LshIndex', () => {
    const shinglesA = buildShingles(
      'Stripe opens Summer 2027 SWE Internship applications in India',
    );
    const shinglesB = buildShingles(
      'Stripe Summer 2027 Software Engineering Intern applications open',
    );
    const shinglesC = buildShingles('Rust async runtime Tokio releases major memory optimizations');

    const sigA = computeMinHashSignature(shinglesA);
    const sigB = computeMinHashSignature(shinglesB);
    const sigC = computeMinHashSignature(shinglesC);

    const exactAB = exactJaccard(shinglesA, shinglesB);
    const estAB = estimateMinHashJaccard(sigA, sigB);
    expect(Math.abs(exactAB - estAB)).toBeLessThan(0.18);
    expect(estAB).toBeGreaterThan(estimateMinHashJaccard(sigA, sigC));

    const lsh = new LshIndex();
    lsh.insert('a', sigA);
    lsh.insert('c', sigC);

    const candidatesForB = lsh.queryCandidates(sigB);
    expect(candidatesForB.has('a')).toBe(true);

    lsh.remove('a');
    expect(lsh.size).toBe(1);
    expect(lsh.queryCandidates(sigB).has('a')).toBe(false);
  });

  it('produces lower SimHash Hamming distance for similar headlines than unrelated ones', () => {
    const hA = computeSimHash64(
      buildFeatureWeights('PostgreSQL 18 adds asynchronous I/O subsystem'),
    );
    const hB = computeSimHash64(
      buildFeatureWeights('PostgreSQL 18 introduces async I/O subsystem'),
    );
    const hC = computeSimHash64(
      buildFeatureWeights('Kendrick Lamar drops surprise tour dates for 2027'),
    );

    expect(hammingDistance64(hA, hB)).toBeLessThan(hammingDistance64(hA, hC));
  });
});

describe('DisjointSet, StoryClusterer, and Ranker', () => {
  it('supports union by size, path compression, and deterministic groups', () => {
    const dsu = new DisjointSet<string>();
    dsu.add('a');
    dsu.add('b');
    dsu.add('c');
    dsu.add('d');

    dsu.union('a', 'b');
    dsu.union('c', 'd');
    dsu.union('b', 'c');

    expect(dsu.connected('a', 'd')).toBe(true);
    expect(dsu.componentSize('a')).toBe(4);
    expect(dsu.groups().size).toBe(1);
  });

  it('clusters identical URLs and near-duplicate cross-posts while separating distinct companies', () => {
    const clusterer = new StoryClusterer();
    const baseTime = Date.UTC(2026, 11, 17, 6, 0, 0);

    // Same story across 3 sources (2 URL variants + 1 paraphrase)
    clusterer.ingest(
      makeArticle(
        'art-1',
        'reddit-devindia',
        'https://stripe.com/jobs/summer-2027?utm_source=reddit',
        'Stripe Summer 2027 SWE Intern applications are open',
        baseTime,
        45,
      ),
    );
    clusterer.ingest(
      makeArticle(
        'art-2',
        'hn',
        'https://stripe.com/jobs/summer-2027?ref=hn',
        'Apply now: Stripe 2027 SWE Internship',
        baseTime + 60_000,
        120,
      ),
    );
    clusterer.ingest(
      makeArticle(
        'art-3',
        'reddit-cscq',
        'https://boards.greenhouse.io/stripe/jobs/991',
        'Stripe opens Summer 2027 SWE Intern applications today',
        baseTime + 120_000,
        30,
      ),
    );

    // Different company with almost identical boilerplate — should stay separate
    clusterer.ingest(
      makeArticle(
        'art-4',
        'reddit-cscq',
        'https://careers.microsoft.com/summer-2027',
        'Microsoft opens Summer 2027 SWE Intern applications today',
        baseTime + 180_000,
        40,
      ),
    );

    const clusters = clusterer.getClusters();
    expect(clusters).toHaveLength(2);

    const stripeCluster = clusters.find((c) => c.memberIds.includes('art-1'));
    expect(stripeCluster).toBeDefined();
    expect(stripeCluster?.memberIds).toHaveLength(3);
    expect(stripeCluster?.canonicalArticleId).toBe('art-2'); // highest engagement
    expect(stripeCluster?.distinctSourceIds).toEqual(['hn', 'reddit-cscq', 'reddit-devindia']);

    const ranked = rankStoryClusters(clusters, { nowMs: baseTime + 3_600_000 });
    expect(ranked[0]?.canonicalArticleId).toBe('art-2');
    expect(ranked[0]!.score).toBeGreaterThan(ranked[1]!.score);
  });
});
