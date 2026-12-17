import { Router } from 'express';
import type { LoggerPort, ReadinessProbePort } from '../../../application/ports/index.js';
import {
  getLivenessStatus,
  getReadinessStatus,
} from '../../../application/useCases/checkHealth.js';
import { SERVICE_NAME } from '../../../domain/index.js';

export interface HealthRouterDeps {
  readonly logger: LoggerPort;
  readonly readinessProbes: readonly ReadinessProbePort[];
  readonly isDraining?: () => boolean;
}

export function createHealthRouter({
  logger,
  readinessProbes,
  isDraining,
}: HealthRouterDeps): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const liveness = getLivenessStatus(process.uptime());
    res.status(200).json(liveness);
  });

  router.get('/ready', async (_req, res) => {
    if (isDraining?.()) {
      res.status(503).json({
        status: 'not_ready',
        service: SERVICE_NAME,
        reason: 'shutting_down',
        checks: {},
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const { ready, report } = await getReadinessStatus(readinessProbes, logger);
    res.status(ready ? 200 : 503).json(report);
  });

  return router;
}
