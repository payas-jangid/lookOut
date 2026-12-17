import { fnv1a64 } from './hashing.js';

const MASK_64 = 0xffffffffffffffffn;

/**
 * Computes a 64-bit Charikar SimHash fingerprint from weighted features.
 */
export function computeSimHash64(features: Iterable<string> | ReadonlyMap<string, number>): bigint {
  const weights = new Float64Array(64);

  const entries: Iterable<readonly [string, number]> =
    features instanceof Map
      ? (features as ReadonlyMap<string, number>).entries()
      : Array.from(features as Iterable<string>, (feat) => [feat, 1] as const);

  for (const [feature, weight] of entries) {
    if (weight === 0) continue;
    const h = fnv1a64(feature);
    for (let bit = 0; bit < 64; bit++) {
      const isSet = ((h >> BigInt(bit)) & 1n) === 1n;
      weights[bit] = weights[bit]! + (isSet ? weight : -weight);
    }
  }

  let fingerprint = 0n;
  for (let bit = 0; bit < 64; bit++) {
    if (weights[bit]! > 0) {
      fingerprint |= 1n << BigInt(bit);
    }
  }

  return fingerprint & MASK_64;
}

export function hammingDistance64(a: bigint, b: bigint): number {
  let xor = (a ^ b) & MASK_64;
  let distance = 0;
  while (xor !== 0n) {
    xor &= xor - 1n;
    distance += 1;
  }
  return distance;
}

export function simhashSimilarity(a: bigint, b: bigint): number {
  return 1 - hammingDistance64(a, b) / 64;
}
