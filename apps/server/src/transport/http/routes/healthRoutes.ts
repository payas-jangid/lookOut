import { Router } from 'express';
import type { LoggerPort, ReadinessProbePort } from '../../../application/ports/index.js';
import {
  getLivenessStatus,
  getReadinessStatus,
} from '../../../application/useCases/checkHealth.js';

export interface HealthRouterDeps {
  readonly logger: LoggerPort;
  readonly readinessProbes: readonly ReadinessProbePort[];
}

export function createHealthRouter({ logger, readinessProbes }: HealthRouterDeps): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const liveness = getLivenessStatus(process.uptime());
    res.status(200).json(liveness);
  });

  router.get('/ready', async (_req, res) => {
    const { ready, report } = await getReadinessStatus(readinessProbes, logger);
    res.status(ready ? 200 : 503).json(report);
  });

  return router;
}
