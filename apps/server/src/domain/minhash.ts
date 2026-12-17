import { fnv1a32 } from './hashing.js';

const MERSENNE_PRIME_31 = 2147483647n; // 2^31 - 1
const MAX_MINHASH_VALUE = 2147483647; // Fits both Uint32Array and signed Postgres INT4

export const DEFAULT_MINHASH_PERMUTATIONS = 96;
export const DEFAULT_LSH_BANDS = 32;

interface PermutationCoeffs {
  readonly a: bigint;
  readonly b: bigint;
}

const coeffCache = new Map<number, readonly PermutationCoeffs[]>();

function getPermutations(numPermutations: number): readonly PermutationCoeffs[] {
  const cached = coeffCache.get(numPermutations);
  if (cached) return cached;

  const perms: PermutationCoeffs[] = [];
  let state = 0x9e3779b9;
  const nextU31 = (): bigint => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return BigInt((state % 2147483646) + 1);
  };

  for (let i = 0; i < numPermutations; i++) {
    perms.push({
      a: nextU31(),
      b: nextU31(),
    });
  }

  coeffCache.set(numPermutations, perms);
  return perms;
}

export function computeMinHashSignature(
  shingles: Iterable<string>,
  numPermutations = DEFAULT_MINHASH_PERMUTATIONS,
): Uint32Array {
  if (numPermutations < 1 || !Number.isInteger(numPermutations)) {
    throw new Error('numPermutations must be a positive integer');
  }

  const sig = new Uint32Array(numPermutations);
  sig.fill(MAX_MINHASH_VALUE);

  const perms = getPermutations(numPermutations);

  for (const shingle of shingles) {
    const x = BigInt(fnv1a32(shingle));
    for (let i = 0; i < numPermutations; i++) {
      const { a, b } = perms[i]!;
      const hashed = Number((a * x + b) % MERSENNE_PRIME_31);
      if (hashed < sig[i]!) {
        sig[i] = hashed;
      }
    }
  }

  return sig;
}

export function estimateMinHashJaccard(sigA: Uint32Array, sigB: Uint32Array): number {
  if (sigA.length !== sigB.length) {
    throw new Error('MinHash signatures must have equal length');
  }
  if (sigA.length === 0) return 0;

  let matches = 0;
  for (let i = 0; i < sigA.length; i++) {
    if (sigA[i] === sigB[i]) {
      matches += 1;
    }
  }
  return matches / sigA.length;
}

export function exactJaccard(setA: ReadonlySet<string>, setB: ReadonlySet<string>): number {
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;

  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  let intersection = 0;
  for (const item of smaller) {
    if (larger.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface LshIndexOptions {
  readonly numPermutations?: number;
  readonly bands?: number;
}

/**
 * Locality-Sensitive Hashing index over MinHash signatures.
 * Partitions signatures into `bands` of `rowsPerBand` integers so candidate
 * pairs sharing at least one identical band hash are retrieved in O(bands).
 */
export class LshIndex {
  public readonly numPermutations: number;
  public readonly bands: number;
  public readonly rowsPerBand: number;

  private readonly buckets = new Map<string, Set<string>>();
  private readonly docBuckets = new Map<string, string[]>();

  constructor(options: LshIndexOptions = {}) {
    this.numPermutations = options.numPermutations ?? DEFAULT_MINHASH_PERMUTATIONS;
    this.bands = options.bands ?? DEFAULT_LSH_BANDS;

    if (this.numPermutations < 1 || this.bands < 1 || this.numPermutations % this.bands !== 0) {
      throw new Error(
        `Invalid LSH config: numPermutations (${this.numPermutations}) must be divisible by bands (${this.bands})`,
      );
    }
    this.rowsPerBand = this.numPermutations / this.bands;
  }

  insert(docId: string, signature: Uint32Array): void {
    if (signature.length !== this.numPermutations) {
      throw new Error(
        `Signature length ${signature.length} does not match LshIndex numPermutations ${this.numPermutations}`,
      );
    }
    if (this.docBuckets.has(docId)) {
      this.remove(docId);
    }

    const keys = this.computeBandKeys(signature);
    this.docBuckets.set(docId, keys);

    for (const key of keys) {
      let bucket = this.buckets.get(key);
      if (!bucket) {
        bucket = new Set<string>();
        this.buckets.set(key, bucket);
      }
      bucket.add(docId);
    }
  }

  queryCandidates(signature: Uint32Array): Set<string> {
    if (signature.length !== this.numPermutations) {
      throw new Error(
        `Signature length ${signature.length} does not match LshIndex numPermutations ${this.numPermutations}`,
      );
    }

    const candidates = new Set<string>();
    const keys = this.computeBandKeys(signature);

    for (const key of keys) {
      const bucket = this.buckets.get(key);
      if (!bucket) continue;
      for (const docId of bucket) {
        candidates.add(docId);
      }
    }

    return candidates;
  }

  remove(docId: string): void {
    const keys = this.docBuckets.get(docId);
    if (!keys) return;

    for (const key of keys) {
      const bucket = this.buckets.get(key);
      if (!bucket) continue;
      bucket.delete(docId);
      if (bucket.size === 0) {
        this.buckets.delete(key);
      }
    }

    this.docBuckets.delete(docId);
  }

  get size(): number {
    return this.docBuckets.size;
  }

  private computeBandKeys(signature: Uint32Array): string[] {
    const keys: string[] = [];
    for (let b = 0; b < this.bands; b++) {
      const start = b * this.rowsPerBand;
      let bandHash = 0x811c9dc5;
      for (let r = 0; r < this.rowsPerBand; r++) {
        bandHash ^= signature[start + r]!;
        bandHash = Math.imul(bandHash, 0x01000193) >>> 0;
      }
      keys.push(`${b}:${bandHash.toString(36)}`);
    }
    return keys;
  }
}
