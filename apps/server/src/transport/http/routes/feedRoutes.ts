import { Router } from 'express';
import type { FeedService } from '../../../application/useCases/feedService.js';
import type { IngestService } from '../../../application/useCases/ingestService.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuthUser, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  alertsQuerySchema,
  bookmarksQuerySchema,
  feedQuerySchema,
  ingestBatchSchema,
} from '../validation/schemas.js';

export function createFeedRouter(feedService: FeedService, ingestService: IngestService): Router {
  const router = Router();

  router.get(
    '/feed',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const query = feedQuerySchema.parse(req.query);
      const feed = await feedService.getClusterFeed({
        userId: auth.userId,
        watchlistId: query.watchlistId,
        search: query.q,
        sort: query.sort,
        limit: query.limit,
        offset: query.offset,
      });
      res.status(200).json(feed);
    }),
  );

  router.get(
    '/clusters/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const cluster = await feedService.getClusterDetail(req.params.id ?? '', auth.userId);
      res.status(200).json({ cluster });
    }),
  );

  router.get(
    '/bookmarks',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const query = bookmarksQuerySchema.parse(req.query);
      const page = await feedService.listBookmarks({
        userId: auth.userId,
        limit: query.limit,
        offset: query.offset,
      });
      res.status(200).json(page);
    }),
  );

  router.post(
    '/clusters/:id/bookmark',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const result = await feedService.addBookmark(req.params.id ?? '', auth.userId);
      res.status(201).json(result);
    }),
  );

  router.delete(
    '/clusters/:id/bookmark',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      await feedService.removeBookmark(req.params.id ?? '', auth.userId);
      res.status(204).send();
    }),
  );

  router.post(
    '/ingest/batch',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = ingestBatchSchema.parse(req.body);
      const result = await ingestService.ingestBatch({
        userId: auth.userId,
        sourceId: body.sourceId,
        items: body.items,
      });
      res.status(201).json(result);
    }),
  );

  router.get(
    '/alerts',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const query = alertsQuerySchema.parse(req.query);
      const alerts = await feedService.listAlerts({
        userId: auth.userId,
        watchlistId: query.watchlistId,
        unreadOnly: query.unreadOnly,
        limit: query.limit,
        offset: query.offset,
      });
      res.status(200).json(alerts);
    }),
  );

  router.patch(
    '/alerts/:id/read',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const alert = await feedService.markAlertRead(req.params.id ?? '', auth.userId);
      res.status(200).json({ alert });
    }),
  );

  router.post(
    '/alerts/read-all',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const watchlistId =
        typeof req.body?.watchlistId === 'string' && req.body.watchlistId.length > 0
          ? req.body.watchlistId
          : undefined;
      const result = await feedService.markAllAlertsRead(auth.userId, watchlistId);
      res.status(200).json(result);
    }),
  );

  return router;
}
