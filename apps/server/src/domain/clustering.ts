import { DisjointSet } from './disjointSet.js';
import {
  DEFAULT_LSH_BANDS,
  DEFAULT_MINHASH_PERMUTATIONS,
  LshIndex,
  computeMinHashSignature,
  estimateMinHashJaccard,
  exactJaccard,
} from './minhash.js';
import {
  buildFeatureWeights,
  buildShingles,
  extractNumericAnchors,
  extractProperNouns,
  tokenizeText,
} from './shingler.js';
import { computeSimHash64, hammingDistance64 } from './simhash.js';

export interface ClusterableArticle {
  readonly id: string;
  readonly sourceId: string;
  readonly canonicalUrl: string;
  readonly urlHash: string;
  readonly title: string;
  readonly summary?: string;
  readonly publishedAtMs: number;
  readonly engagementScore?: number;
}

export interface DuplicateThresholds {
  readonly minExactJaccard?: number;
  readonly minMinHashJaccard?: number;
  readonly maxSimHashHamming?: number;
  readonly entityGuard?: boolean;
}

export interface DuplicateDecision {
  readonly isDuplicate: boolean;
  readonly reason:
    'exact_url' | 'minhash_jaccard' | 'simhash' | 'rejected_entity_conflict' | 'below_threshold';
  readonly jaccardScore: number;
  readonly simhashDistance: number;
}

export interface StoryCluster {
  readonly clusterKey: string;
  readonly canonicalArticleId: string;
  readonly memberIds: readonly string[];
  readonly distinctSourceIds: readonly string[];
  readonly latestPublishedAtMs: number;
  readonly totalEngagement: number;
}

const BOILERPLATE_PROPER_NOUNS = new Set([
  'summer',
  'winter',
  'fall',
  'spring',
  'intern',
  'internship',
  'internships',
  'swe',
  'sde',
  'software',
  'engineer',
  'engineering',
  'developer',
  'open',
  'opens',
  'opened',
  'applications',
  'application',
  'hiring',
  'new',
  'released',
  'release',
  'update',
  'patch',
  'security',
  'guide',
  'india',
  'remote',
  'show',
  'ask',
  'hn',
]);

function tokenMatchesSet(token: string, set: ReadonlySet<string>): boolean {
  if (set.has(token)) return true;
  if (token.length >= 6) {
    for (const other of set) {
      if (other.length >= 6 && (token.startsWith(other) || other.startsWith(token))) {
        return true;
      }
    }
  }
  return false;
}

function hasEntityConflict(
  numsA: ReadonlySet<string>,
  numsB: ReadonlySet<string>,
  nounsA: ReadonlySet<string>,
  nounsB: ReadonlySet<string>,
  tokensA: ReadonlySet<string>,
  tokensB: ReadonlySet<string>,
): boolean {
  // Symmetric numeric mismatch: e.g. "1097" vs "1098", "18" vs "17.2", "v25" vs "v1.3"
  if (numsA.size > 0 && numsB.size > 0) {
    const unmatchedA = Array.from(numsA).some((n) => !numsB.has(n));
    const unmatchedB = Array.from(numsB).some((n) => !numsA.has(n));
    if (unmatchedA && unmatchedB) {
      return true;
    }
  }

  // Symmetric proper-noun mismatch (ignoring generic boilerplate nouns and checking
  // against all tokens in the counterpart title so Title-Case vs lowercase never conflicts)
  const specificA = Array.from(nounsA).filter((n) => !BOILERPLATE_PROPER_NOUNS.has(n));
  const specificB = Array.from(nounsB).filter((n) => !BOILERPLATE_PROPER_NOUNS.has(n));

  if (specificA.length > 0 && specificB.length > 0) {
    const unmatchedNounsA = specificA.some((n) => !tokenMatchesSet(n, tokensB));
    const unmatchedNounsB = specificB.some((n) => !tokenMatchesSet(n, tokensA));
    if (unmatchedNounsA && unmatchedNounsB) {
      return true;
    }
  }

  return false;
}

interface PreparedDoc {
  readonly article: ClusterableArticle;
  readonly shingles: Set<string>;
  readonly minhash: Uint32Array;
  readonly simhash: bigint;
  readonly numbers: Set<string>;
  readonly nouns: Set<string>;
  readonly titleTokens: Set<string>;
}

function prepareArticle(article: ClusterableArticle, numPermutations: number): PreparedDoc {
  const combinedText = article.summary ? `${article.title} ${article.summary}` : article.title;
  const shingles = buildShingles(combinedText);
  const weights = buildFeatureWeights(combinedText);
  return {
    article,
    shingles,
    minhash: computeMinHashSignature(shingles, numPermutations),
    simhash: computeSimHash64(weights),
    numbers: extractNumericAnchors(article.title),
    nouns: extractProperNouns(article.title),
    titleTokens: new Set(tokenizeText(article.title, { removeStopwords: true })),
  };
}

export function evaluatePairDuplicate(
  docA: PreparedDoc,
  docB: PreparedDoc,
  thresholds: DuplicateThresholds = {},
): DuplicateDecision {
  if (docA.article.urlHash === docB.article.urlHash) {
    return {
      isDuplicate: true,
      reason: 'exact_url',
      jaccardScore: 1,
      simhashDistance: 0,
    };
  }

  const minExactJaccard = thresholds.minExactJaccard ?? 0.34;
  const minMinHashJaccard = thresholds.minMinHashJaccard ?? 0.3;
  const maxSimHashHamming = thresholds.maxSimHashHamming ?? 12;
  const entityGuard = thresholds.entityGuard ?? true;

  const exactScore = exactJaccard(docA.shingles, docB.shingles);
  const approxScore = estimateMinHashJaccard(docA.minhash, docB.minhash);
  const simDist = hammingDistance64(docA.simhash, docB.simhash);

  const passesJaccard = exactScore >= minExactJaccard || approxScore >= minMinHashJaccard;
  const passesSimHash = simDist <= maxSimHashHamming && exactScore >= 0.2;

  if (!passesJaccard && !passesSimHash) {
    return {
      isDuplicate: false,
      reason: 'below_threshold',
      jaccardScore: exactScore,
      simhashDistance: simDist,
    };
  }

  if (
    entityGuard &&
    hasEntityConflict(
      docA.numbers,
      docB.numbers,
      docA.nouns,
      docB.nouns,
      docA.titleTokens,
      docB.titleTokens,
    )
  ) {
    return {
      isDuplicate: false,
      reason: 'rejected_entity_conflict',
      jaccardScore: exactScore,
      simhashDistance: simDist,
    };
  }

  return {
    isDuplicate: true,
    reason: passesJaccard ? 'minhash_jaccard' : 'simhash',
    jaccardScore: exactScore,
    simhashDistance: simDist,
  };
}

/**
 * Convenience pair classifier for direct headline/article similarity checks & evals.
 */
export function areNearDuplicateArticles(
  a: ClusterableArticle,
  b: ClusterableArticle,
  thresholds: DuplicateThresholds = {},
): DuplicateDecision {
  const docA = prepareArticle(a, DEFAULT_MINHASH_PERMUTATIONS);
  const docB = prepareArticle(b, DEFAULT_MINHASH_PERMUTATIONS);
  return evaluatePairDuplicate(docA, docB, thresholds);
}

/**
 * Clusters a batch of articles into canonical story groups using LSH candidate
 * retrieval + MinHash/SimHash verification + Union-Find (DSU) transitive merging.
 */
export class StoryClusterer {
  private readonly thresholds: DuplicateThresholds;
  private readonly numPermutations: number;
  private readonly lsh: LshIndex;
  private readonly dsu = new DisjointSet<string>();
  private readonly docs = new Map<string, PreparedDoc>();
  private readonly byUrlHash = new Map<string, string>();

  constructor(
    thresholds: DuplicateThresholds = {},
    numPermutations = DEFAULT_MINHASH_PERMUTATIONS,
    bands = DEFAULT_LSH_BANDS,
  ) {
    this.thresholds = thresholds;
    this.numPermutations = numPermutations;
    this.lsh = new LshIndex({ numPermutations, bands });
  }

  ingest(article: ClusterableArticle): { clusterId: string; mergedWithExisting: boolean } {
    const existingById = this.docs.get(article.id);
    if (existingById) {
      return { clusterId: this.dsu.find(article.id), mergedWithExisting: true };
    }

    const prepared = prepareArticle(article, this.numPermutations);
    this.docs.set(article.id, prepared);
    this.dsu.add(article.id);

    let merged = false;
    const sameUrlDocId = this.byUrlHash.get(article.urlHash);
    if (sameUrlDocId) {
      this.dsu.union(article.id, sameUrlDocId);
      merged = true;
    } else {
      this.byUrlHash.set(article.urlHash, article.id);
      const candidates = this.lsh.queryCandidates(prepared.minhash);
      for (const candidateId of candidates) {
        if (candidateId === article.id) continue;
        const candidateDoc = this.docs.get(candidateId);
        if (!candidateDoc) continue;

        const decision = evaluatePairDuplicate(prepared, candidateDoc, this.thresholds);
        if (decision.isDuplicate) {
          this.dsu.union(article.id, candidateId);
          merged = true;
        }
      }
    }

    this.lsh.insert(article.id, prepared.minhash);
    return { clusterId: this.dsu.find(article.id), mergedWithExisting: merged };
  }

  getClusters(): StoryCluster[] {
    const groups = this.dsu.groups();
    const clusters: StoryCluster[] = [];

    for (const [rootId, memberIds] of groups.entries()) {
      const members = memberIds
        .map((id) => this.docs.get(id)!.article)
        .sort((a, b) => {
          const engDiff = (b.engagementScore ?? 0) - (a.engagementScore ?? 0);
          if (engDiff !== 0) return engDiff;
          if (a.publishedAtMs !== b.publishedAtMs) return a.publishedAtMs - b.publishedAtMs;
          return a.id.localeCompare(b.id);
        });

      const canonical = members[0]!;
      const sourceSet = new Set<string>();
      let latestPublishedAtMs = canonical.publishedAtMs;
      let totalEngagement = 0;

      for (const member of members) {
        sourceSet.add(member.sourceId);
        if (member.publishedAtMs > latestPublishedAtMs) {
          latestPublishedAtMs = member.publishedAtMs;
        }
        totalEngagement += Math.max(0, member.engagementScore ?? 0);
      }

      clusters.push({
        clusterKey: rootId,
        canonicalArticleId: canonical.id,
        memberIds: members.map((m) => m.id),
        distinctSourceIds: Array.from(sourceSet).sort(),
        latestPublishedAtMs,
        totalEngagement,
      });
    }

    return clusters;
  }
}
