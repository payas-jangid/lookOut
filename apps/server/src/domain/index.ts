export {
  SERVICE_NAME,
  evaluateReadiness,
  type DependencyCheckResult,
  type DependencyStatus,
  type LivenessReport,
  type ReadinessReport,
} from './serviceInfo.js';

export { fnv1a32, fnv1a64, murmur3_32, sha256Hex } from './hashing.js';
export { canonicalizeUrl, type CanonicalizedUrl } from './canonicalizer.js';
export { BloomFilter, type BloomFilterOptions, type BloomFilterSnapshot } from './bloomFilter.js';
export {
  buildFeatureWeights,
  buildShingles,
  extractNumericAnchors,
  extractProperNouns,
  normalizeText,
  tokenizeText,
  type TokenizeOptions,
} from './shingler.js';
export {
  DEFAULT_LSH_BANDS,
  DEFAULT_MINHASH_PERMUTATIONS,
  LshIndex,
  computeMinHashSignature,
  estimateMinHashJaccard,
  exactJaccard,
  type LshIndexOptions,
} from './minhash.js';
export { computeSimHash64, hammingDistance64, simhashSimilarity } from './simhash.js';
export { DisjointSet } from './disjointSet.js';
export {
  StoryClusterer,
  areNearDuplicateArticles,
  evaluatePairDuplicate,
  type ClusterableArticle,
  type DuplicateDecision,
  type DuplicateThresholds,
  type StoryCluster,
} from './clustering.js';
export {
  computeClusterScore,
  rankStoryClusters,
  type RankOptions,
  type RankedStoryCluster,
} from './ranker.js';
export { AhoCorasick, type AhoCorasickMatch } from './ahoCorasick.js';
export { AlertRuleEngine, type AlertRuleMatch, type AlertRuleSpec } from './alertRules.js';
export {
  SKILL_CATALOG,
  extractSkillsFromText,
  findTargetSkillsInText,
  normalizeSkillName,
  type SkillDefinition,
} from './skillCatalog.js';
export {
  parseLatexResume,
  type ParsedLatexResume,
  type ParsedResumeSection,
  type ResumeSectionKind,
} from './latexParser.js';
export {
  extractJobDetailsHeuristic,
  mergeJobDetails,
  type ExtractJobInput,
  type JobType,
  type StructuredJobDetails,
  type WorkMode,
} from './jdExtractor.js';
export {
  analyzeResumeAgainstJob,
  evaluateJobFit,
  type FitCheckItem,
  type FitCheckStatus,
  type FitVerdict,
  type JobFitEvaluation,
  type MatchedKeyword,
  type MissingKeyword,
  type ResumeFitAnalysis,
  type UserProfileFacts,
} from './fitScorer.js';
