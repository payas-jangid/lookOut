export const SERVICE_NAME = 'pulsesieve-server' as const;

export type DependencyStatus = 'up' | 'down';

export interface DependencyCheckResult {
  readonly name: string;
  readonly status: DependencyStatus;
  readonly latencyMs: number;
  readonly detail?: string;
}

export interface LivenessReport {
  readonly status: 'ok';
  readonly service: string;
  readonly uptimeSeconds: number;
  readonly timestamp: string;
}

export interface ReadinessReport {
  readonly status: 'ready' | 'not_ready';
  readonly service: string;
  readonly checks: Record<string, { status: DependencyStatus; latencyMs: number; detail?: string }>;
  readonly timestamp: string;
}

/**
 * Aggregates individual dependency check results into a deterministic readiness verdict.
 * All probes must report 'up' (and at least one probe must be present) for readiness.
 */
export function evaluateReadiness(
  results: readonly DependencyCheckResult[],
  nowIso: string,
): { ready: boolean; report: ReadinessReport } {
  const checks: ReadinessReport['checks'] = {};
  let allUp = results.length > 0;

  for (const result of results) {
    if (result.status !== 'up') {
      allUp = false;
    }

    checks[result.name] = {
      status: result.status,
      latencyMs: result.latencyMs,
      ...(result.detail !== undefined ? { detail: result.detail } : {}),
    };
  }

  return {
    ready: allUp,
    report: {
      status: allUp ? 'ready' : 'not_ready',
      service: SERVICE_NAME,
      checks,
      timestamp: nowIso,
    },
  };
}
