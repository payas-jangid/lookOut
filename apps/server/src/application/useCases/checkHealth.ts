import {
  SERVICE_NAME,
  evaluateReadiness,
  type DependencyCheckResult,
  type LivenessReport,
  type ReadinessReport,
} from '../../domain/index.js';
import type { LoggerPort, ReadinessProbePort } from '../ports/index.js';

export function getLivenessStatus(uptimeSeconds: number, now: Date = new Date()): LivenessReport {
  return {
    status: 'ok',
    service: SERVICE_NAME,
    uptimeSeconds: Math.floor(uptimeSeconds),
    timestamp: now.toISOString(),
  };
}

export async function getReadinessStatus(
  probes: readonly ReadinessProbePort[],
  logger: LoggerPort,
  now: Date = new Date(),
): Promise<{ ready: boolean; report: ReadinessReport }> {
  const results: DependencyCheckResult[] = await Promise.all(
    probes.map(async (probe) => {
      const start = Date.now();
      try {
        return await probe.check();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown probe error';
        logger.warn('Readiness dependency check threw an error', {
          dependency: probe.name,
          error: message,
        });
        return {
          name: probe.name,
          status: 'down',
          latencyMs: Date.now() - start,
          detail: message,
        };
      }
    }),
  );

  return evaluateReadiness(results, now.toISOString());
}
