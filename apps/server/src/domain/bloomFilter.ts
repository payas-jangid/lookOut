import { murmur3_32 } from './hashing.js';

export interface BloomFilterOptions {
  readonly expectedItems: number;
  readonly falsePositiveRate: number;
}

export interface BloomFilterSnapshot {
  readonly bitCount: number;
  readonly hashCount: number;
  readonly itemCount: number;
  readonly bits: Uint8Array;
}

const LN2 = Math.LN2;
const LN2_SQ = LN2 * LN2;

/**
 * Space-efficient Bloom Filter using Kirsch-Mitzenmacher double hashing
 * (two independent 32-bit MurmurHash3 evaluations) over a compact bitset.
 */
export class BloomFilter {
  public readonly bitCount: number;
  public readonly hashCount: number;
  private readonly bits: Uint8Array;
  private itemCount: number;

  constructor(options: BloomFilterOptions) {
    if (!Number.isFinite(options.expectedItems) || options.expectedItems < 1) {
      throw new Error('BloomFilter expectedItems must be >= 1');
    }
    if (
      !Number.isFinite(options.falsePositiveRate) ||
      options.falsePositiveRate <= 0 ||
      options.falsePositiveRate >= 1
    ) {
      throw new Error('BloomFilter falsePositiveRate must be strictly between 0 and 1');
    }

    const optimalBits = Math.ceil(
      -(options.expectedItems * Math.log(options.falsePositiveRate)) / LN2_SQ,
    );
    const bitCount = Math.max(64, optimalBits);
    const hashCount = Math.max(1, Math.round((bitCount / options.expectedItems) * LN2));

    this.bitCount = bitCount;
    this.hashCount = hashCount;
    this.bits = new Uint8Array(Math.ceil(bitCount / 8));
    this.itemCount = 0;
  }

  private constructorFromSnapshot(snapshot: BloomFilterSnapshot): void {
    this.bits.set(snapshot.bits);
    this.itemCount = snapshot.itemCount;
  }

  static fromSnapshot(snapshot: BloomFilterSnapshot): BloomFilter {
    if (snapshot.bitCount < 1 || snapshot.hashCount < 1) {
      throw new Error('Invalid BloomFilter snapshot parameters');
    }
    const expectedByteLength = Math.ceil(snapshot.bitCount / 8);
    if (snapshot.bits.length !== expectedByteLength) {
      throw new Error(
        `Invalid BloomFilter snapshot length: expected ${expectedByteLength}, got ${snapshot.bits.length}`,
      );
    }

    const filter = Object.create(BloomFilter.prototype) as BloomFilter;
    Object.assign(filter, {
      bitCount: snapshot.bitCount,
      hashCount: snapshot.hashCount,
      bits: new Uint8Array(expectedByteLength),
      itemCount: snapshot.itemCount,
    });
    filter.constructorFromSnapshot(snapshot);
    return filter;
  }

  add(key: string): void {
    const [h1, h2] = this.hashPair(key);
    const step = h2 % this.bitCount;
    let bitIndex = h1 % this.bitCount;
    for (let i = 0; i < this.hashCount; i++) {
      const byteIdx = bitIndex >>> 3;
      const mask = 1 << (bitIndex & 7);
      this.bits[byteIdx] = this.bits[byteIdx]! | mask;
      bitIndex = (bitIndex + step) % this.bitCount;
    }
    this.itemCount += 1;
  }

  mightContain(key: string): boolean {
    const [h1, h2] = this.hashPair(key);
    const step = h2 % this.bitCount;
    let bitIndex = h1 % this.bitCount;
    for (let i = 0; i < this.hashCount; i++) {
      const byteIdx = bitIndex >>> 3;
      const mask = 1 << (bitIndex & 7);
      if ((this.bits[byteIdx]! & mask) === 0) {
        return false;
      }
      bitIndex = (bitIndex + step) % this.bitCount;
    }
    return true;
  }

  get count(): number {
    return this.itemCount;
  }

  get bitFillRatio(): number {
    let setBits = 0;
    for (let i = 0; i < this.bits.length; i++) {
      let b = this.bits[i]!;
      while (b !== 0) {
        b &= b - 1;
        setBits += 1;
      }
    }
    return setBits / this.bitCount;
  }

  toSnapshot(): BloomFilterSnapshot {
    return {
      bitCount: this.bitCount,
      hashCount: this.hashCount,
      itemCount: this.itemCount,
      bits: new Uint8Array(this.bits),
    };
  }

  private hashPair(key: string): [number, number] {
    const h1 = murmur3_32(key, 0) >>> 0;
    // Ensure h2 is positive unsigned odd integer so step sizes cycle cleanly across bitCount
    const h2 = (murmur3_32(key, 0x9e3779b9) | 1) >>> 0;
    return [h1, h2];
  }
}
