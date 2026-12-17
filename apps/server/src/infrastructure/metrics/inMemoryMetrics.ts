import type {
  DurationStats,
  MetricsPort,
  MetricsSnapshot,
} from '../../application/ports/index.js';

const MAX_RESERVOIR_SAMPLES = 1000;

interface HistogramBucket {
  count: number;
  sumMs: number;
  minMs: number;
  maxMs: number;
  readonly samples: number[];
  writeIndex: number;
}

function formatKey(name: string, labels?: Record<string, string>): string {
  if (!labels) return name;
  const entries = Object.entries(labels).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return name;
  const labelStr = entries.map(([k, v]) => `${k}="${v.replace(/"/g, '\\"')}"`).join(',');
  return `${name}{${labelStr}}`;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return Number(sorted[idx]!.toFixed(3));
}

export class InMemoryMetricsRegistry implements MetricsPort {
  private readonly counters = new Map<string, number>();
  private readonly gauges = new Map<string, number>();
  private readonly histograms = new Map<string, HistogramBucket>();

  incrementCounter(name: string, labels?: Record<string, string>, value = 1): void {
    const key = formatKey(name, labels);
    this.counters.set(key, (this.counters.get(key) ?? 0) + value);
  }

  setGauge(name: string, value: number, labels?: Record<string, string>): void {
    const key = formatKey(name, labels);
    this.gauges.set(key, value);
  }

  observeDurationMs(name: string, durationMs: number, labels?: Record<string, string>): void {
    const key = formatKey(name, labels);
    const value = Math.max(0, durationMs);
    let bucket = this.histograms.get(key);
    if (!bucket) {
      bucket = {
        count: 0,
        sumMs: 0,
        minMs: value,
        maxMs: value,
        samples: [],
        writeIndex: 0,
      };
      this.histograms.set(key, bucket);
    }

    bucket.count += 1;
    bucket.sumMs += value;
    if (value < bucket.minMs) bucket.minMs = value;
    if (value > bucket.maxMs) bucket.maxMs = value;

    if (bucket.samples.length < MAX_RESERVOIR_SAMPLES) {
      bucket.samples.push(value);
    } else {
      bucket.samples[bucket.writeIndex] = value;
      bucket.writeIndex = (bucket.writeIndex + 1) % MAX_RESERVOIR_SAMPLES;
    }
  }

  snapshot(): MetricsSnapshot {
    const countersObj: Record<string, number> = {};
    for (const [k, v] of this.counters.entries()) countersObj[k] = v;

    const gaugesObj: Record<string, number> = {};
    for (const [k, v] of this.gauges.entries()) gaugesObj[k] = v;

    const histogramsObj: Record<string, DurationStats> = {};
    for (const [k, b] of this.histograms.entries()) {
      const sorted = [...b.samples].sort((a, bVal) => a - bVal);
      histogramsObj[k] = {
        count: b.count,
        sumMs: Number(b.sumMs.toFixed(3)),
        minMs: Number(b.minMs.toFixed(3)),
        maxMs: Number(b.maxMs.toFixed(3)),
        p50Ms: percentile(sorted, 0.5),
        p95Ms: percentile(sorted, 0.95),
        p99Ms: percentile(sorted, 0.99),
      };
    }

    return {
      counters: countersObj,
      gauges: gaugesObj,
      histograms: histogramsObj,
    };
  }

  toPrometheusText(): string {
    const snap = this.snapshot();
    const lines: string[] = [];

    for (const [k, v] of Object.entries(snap.counters)) {
      lines.push(`${k} ${v}`);
    }
    for (const [k, v] of Object.entries(snap.gauges)) {
      lines.push(`${k} ${v}`);
    }
    for (const [k, stats] of Object.entries(snap.histograms)) {
      const base = k.includes('{') ? k.slice(0, k.indexOf('{')) : k;
      const labelPart = k.includes('{') ? k.slice(k.indexOf('{') + 1, -1) : '';
      const suffix = (extra: string) =>
        labelPart ? `{${labelPart},${extra}}` : `{${extra}}`;

      lines.push(`${base}_count${labelPart ? `{${labelPart}}` : ''} ${stats.count}`);
      lines.push(`${base}_sum${labelPart ? `{${labelPart}}` : ''} ${stats.sumMs}`);
      lines.push(`${base}_quantile${suffix('quantile="0.5"')} ${stats.p50Ms}`);
      lines.push(`${base}_quantile${suffix('quantile="0.95"')} ${stats.p95Ms}`);
      lines.push(`${base}_quantile${suffix('quantile="0.99"')} ${stats.p99Ms}`);
    }

    return lines.join('\n') + (lines.length > 0 ? '\n' : '');
  }
}
