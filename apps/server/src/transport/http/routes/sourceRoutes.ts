import { Router } from 'express';
import type { PollSourceService } from '../../../application/useCases/pollSourceService.js';
import type { SourceService } from '../../../application/useCases/sourceService.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuthUser, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { createSourceSchema, updateSourceSchema } from '../validation/schemas.js';

export function createSourceRouter(
  sourceService: SourceService,
  pollSourceService?: PollSourceService,
): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const items = await sourceService.listSources(auth.userId);
      res.status(200).json({ items });
    }),
  );

  router.post(
    '/',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = createSourceSchema.parse(req.body);
      const source = await sourceService.createSource({
        userId: auth.userId,
        ...body,
      });
      res.status(201).json({ source });
    }),
  );

  router.patch(
    '/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = updateSourceSchema.parse(req.body);
      const source = await sourceService.updateSource(req.params.id ?? '', auth.userId, body);
      res.status(200).json({ source });
    }),
  );

  router.delete(
    '/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      await sourceService.deleteSource(req.params.id ?? '', auth.userId);
      res.status(204).send();
    }),
  );

  if (pollSourceService) {
    router.post(
      '/:id/poll',
      asyncHandler(async (req: AuthenticatedRequest, res) => {
        const auth = requireAuthUser(req);
        const outcome = await pollSourceService.pollSource(req.params.id ?? '', auth.userId);
        res.status(200).json({ outcome });
      }),
    );
  }

  return router;
}
