import type { RateLimitDecision, RateLimiterPort } from '../../application/ports/index.js';

export class InMemorySlidingWindowRateLimiter implements RateLimiterPort {
  private readonly windows = new Map<string, number[]>();

  constructor(private readonly nowFn: () => number = Date.now) {}

  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitDecision> {
    const nowMs = this.nowFn();
    const windowMs = windowSeconds * 1000;
    const cutoff = nowMs - windowMs;

    const existing = this.windows.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= limit) {
      this.windows.set(key, active);
      const oldest = active[0] ?? nowMs;
      const resetAtMs = oldest + windowMs;
      return {
        allowed: false,
        limit,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
      };
    }

    active.push(nowMs);
    this.windows.set(key, active);
    const oldest = active[0] ?? nowMs;
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - active.length),
      resetAtMs: oldest + windowMs,
      retryAfterSeconds: 0,
    };
  }
}
