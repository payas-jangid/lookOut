import { describe, expect, it } from 'vitest';
import { BloomFilter } from '../../src/domain/index.js';

describe('BloomFilter', () => {
  it('guarantees zero false negatives and bounded false positives', () => {
    const filter = new BloomFilter({ expectedItems: 2000, falsePositiveRate: 0.01 });
    const inserted: string[] = [];

    for (let i = 0; i < 2000; i++) {
      const key = `https://example.com/article/${i}`;
      inserted.push(key);
      filter.add(key);
    }

    expect(filter.count).toBe(2000);
    for (const key of inserted) {
      expect(filter.mightContain(key)).toBe(true);
    }

    let falsePositives = 0;
    const probeCount = 2000;
    for (let i = 0; i < probeCount; i++) {
      if (filter.mightContain(`https://other.example.org/unseen/${i}`)) {
        falsePositives += 1;
      }
    }

    const empiricalFpr = falsePositives / probeCount;
    expect(empiricalFpr).toBeLessThan(0.03);
    expect(filter.bitFillRatio).toBeGreaterThan(0.2);
    expect(filter.bitFillRatio).toBeLessThan(0.8);
  });

  it('round-trips serialized snapshots accurately', () => {
    const original = new BloomFilter({ expectedItems: 500, falsePositiveRate: 0.005 });
    original.add('item-alpha');
    original.add('item-beta');

    const snapshot = original.toSnapshot();
    const restored = BloomFilter.fromSnapshot(snapshot);

    expect(restored.count).toBe(2);
    expect(restored.bitCount).toBe(original.bitCount);
    expect(restored.hashCount).toBe(original.hashCount);
    expect(restored.mightContain('item-alpha')).toBe(true);
    expect(restored.mightContain('item-beta')).toBe(true);
    expect(restored.mightContain('item-gamma')).toBe(false);
  });

  it('validates constructor and snapshot options', () => {
    expect(() => new BloomFilter({ expectedItems: 0, falsePositiveRate: 0.01 })).toThrow();
    expect(() => new BloomFilter({ expectedItems: 100, falsePositiveRate: 1 })).toThrow();
    expect(() => new BloomFilter({ expectedItems: 100, falsePositiveRate: 0 })).toThrow();

    expect(() =>
      BloomFilter.fromSnapshot({
        bitCount: 128,
        hashCount: 4,
        itemCount: 0,
        bits: new Uint8Array(1),
      }),
    ).toThrow(/Invalid BloomFilter snapshot length/);
  });
});
