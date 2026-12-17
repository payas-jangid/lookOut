const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'but',
  'by',
  'for',
  'from',
  'has',
  'have',
  'he',
  'in',
  'is',
  'it',
  'its',
  'now',
  'of',
  'on',
  'or',
  'that',
  'the',
  'their',
  'they',
  'this',
  'to',
  'was',
  'were',
  'will',
  'with',
  'you',
  'your',
]);

export interface TokenizeOptions {
  readonly removeStopwords?: boolean;
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9+.#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeText(text: string, options: TokenizeOptions = {}): string[] {
  const removeStopwords = options.removeStopwords ?? true;
  const normalized = normalizeText(text);
  if (!normalized) return [];

  const rawTokens = normalized.split(' ');
  const tokens: string[] = [];

  for (const token of rawTokens) {
    const cleaned = token.replace(/^[.#]+|[.#]+$/g, '');
    if (!cleaned) continue;
    if (removeStopwords && STOPWORDS.has(cleaned)) continue;
    tokens.push(cleaned);
  }

  return tokens;
}

const NON_ENTITY_PROPER_WORDS = new Set([
  ...STOPWORDS,
  'how',
  'why',
  'what',
  'when',
  'where',
  'which',
  'who',
  'building',
  'scaling',
  'tuning',
  'running',
  'debugging',
  'migrating',
  'announcing',
  'introducing',
  'understanding',
  'registrations',
  'applications',
  'apply',
  'watch',
  'best',
  'zero',
  'how',
  'major',
  'native',
  'faster',
]);

/**
 * Extracts numeric identifiers (versions like v18 / v1.3, years, contest IDs)
 * and capitalized proper-noun anchors so near-duplicate checks do not falsely
 * merge distinct entities sharing boilerplate templates.
 */
export function extractNumericAnchors(text: string): Set<string> {
  const matches = text.match(/(?:^|[^a-z0-9.])v?(\d+(?:\.\d+)*)(?=$|[^a-z0-9.])/gi);
  const anchors = new Set<string>();
  if (!matches) return anchors;

  for (const raw of matches) {
    const numOnly = raw.replace(/^[^0-9]*v?/i, '').replace(/(\.0)+$/, '');
    if (numOnly) anchors.add(numOnly);
  }
  return anchors;
}

export function extractProperNouns(text: string): Set<string> {
  const anchors = new Set<string>();
  const words = text.split(/\s+/);
  for (const raw of words) {
    const cleaned = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
    if (cleaned.length < 2) continue;
    const isAllCaps = /^[A-Z]{2,}$/.test(cleaned);
    const isTitleOrCamel = /^[A-Z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)*$/.test(cleaned);
    const lower = cleaned.toLowerCase();
    if ((isAllCaps || isTitleOrCamel) && !NON_ENTITY_PROPER_WORDS.has(lower)) {
      anchors.add(lower);
    }
  }
  return anchors;
}

/**
 * Builds weighted text shingles combining content unigrams, word bigrams,
 * and overlapping 4-character n-grams for robust MinHash recall on short titles.
 */
export function buildShingles(text: string): Set<string> {
  const tokens = tokenizeText(text, { removeStopwords: true });
  const shingles = new Set<string>();

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    shingles.add(`w1:${tok}`);
    if (i + 1 < tokens.length) {
      shingles.add(`w2:${tok}_${tokens[i + 1]!}`);
    }
  }

  const compact = tokens.join(' ');
  if (compact.length >= 4 && tokens.length <= 24) {
    for (let i = 0; i <= compact.length - 4; i++) {
      shingles.add(`c4:${compact.slice(i, i + 4)}`);
    }
  }

  return shingles;
}

export function buildFeatureWeights(text: string): Map<string, number> {
  const tokens = tokenizeText(text, { removeStopwords: true });
  const weights = new Map<string, number>();

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    const boost = /\d/.test(tok) ? 2 : 1;
    weights.set(`w1:${tok}`, (weights.get(`w1:${tok}`) ?? 0) + boost);

    if (i + 1 < tokens.length) {
      const bigram = `w2:${tok}_${tokens[i + 1]!}`;
      weights.set(bigram, (weights.get(bigram) ?? 0) + 1);
    }
  }

  return weights;
}
