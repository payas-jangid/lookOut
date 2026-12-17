export interface DurationStats {
  readonly count: number;
  readonly sumMs: number;
  readonly minMs: number;
  readonly maxMs: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
}

export interface MetricsSnapshot {
  readonly counters: Record<string, number>;
  readonly gauges: Record<string, number>;
  readonly histograms: Record<string, DurationStats>;
}

export interface MetricsPort {
  incrementCounter(name: string, labels?: Record<string, string>, value?: number): void;
  observeDurationMs(name: string, durationMs: number, labels?: Record<string, string>): void;
  setGauge(name: string, value: number, labels?: Record<string, string>): void;
  snapshot(): MetricsSnapshot;
  toPrometheusText(): string;
}
