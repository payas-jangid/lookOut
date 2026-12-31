import { Router } from 'express';
import type { NotificationService } from '../../../application/useCases/notificationService.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuthUser, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  createNotificationChannelSchema,
  updateNotificationChannelSchema,
} from '../validation/schemas.js';

export function createNotificationRouter(notificationService: NotificationService): Router {
  const router = Router();

  router.get(
    '/channels',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const items = await notificationService.listChannels(auth.userId);
      res.status(200).json({ items });
    }),
  );

  router.post(
    '/channels',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = createNotificationChannelSchema.parse(req.body);
      const channel = await notificationService.createChannel({
        userId: auth.userId,
        ...body,
      });
      res.status(201).json({ channel });
    }),
  );

  router.patch(
    '/channels/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = updateNotificationChannelSchema.parse(req.body);
      const channel = await notificationService.updateChannel(
        req.params.id ?? '',
        auth.userId,
        body,
      );
      res.status(200).json({ channel });
    }),
  );

  router.delete(
    '/channels/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      await notificationService.deleteChannel(req.params.id ?? '', auth.userId);
      res.status(204).send();
    }),
  );

  router.post(
    '/channels/:id/test',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const result = await notificationService.sendTestNotification(
        req.params.id ?? '',
        auth.userId,
      );
      res.status(200).json(result);
    }),
  );

  return router;
}
