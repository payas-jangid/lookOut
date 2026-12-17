import { Router } from 'express';
import type { AlertRuleService } from '../../../application/useCases/alertRuleService.js';
import type { WatchlistService } from '../../../application/useCases/watchlistService.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuthUser, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  createRuleSchema,
  createWatchlistSchema,
  previewRulesSchema,
  setWatchlistSourcesSchema,
  updateRuleSchema,
  updateWatchlistSchema,
} from '../validation/schemas.js';

export function createWatchlistRouter(
  watchlistService: WatchlistService,
  alertRuleService: AlertRuleService,
): Router {
  const router = Router();

  router.get(
    '/watchlists',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const items = await watchlistService.listWatchlists(auth.userId);
      res.status(200).json({ items });
    }),
  );

  router.post(
    '/watchlists',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = createWatchlistSchema.parse(req.body);
      const watchlist = await watchlistService.createWatchlist({
        userId: auth.userId,
        ...body,
      });
      res.status(201).json({ watchlist });
    }),
  );

  router.patch(
    '/watchlists/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = updateWatchlistSchema.parse(req.body);
      const watchlist = await watchlistService.updateWatchlist(
        req.params.id ?? '',
        auth.userId,
        body,
      );
      res.status(200).json({ watchlist });
    }),
  );

  router.put(
    '/watchlists/:id/sources',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = setWatchlistSourcesSchema.parse(req.body);
      const watchlist = await watchlistService.setWatchlistSources(
        req.params.id ?? '',
        auth.userId,
        body.sourceIds,
      );
      res.status(200).json({ watchlist });
    }),
  );

  router.delete(
    '/watchlists/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      await watchlistService.deleteWatchlist(req.params.id ?? '', auth.userId);
      res.status(204).send();
    }),
  );

  router.get(
    '/watchlists/:watchlistId/rules',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const items = await alertRuleService.listByWatchlist(
        req.params.watchlistId ?? '',
        auth.userId,
      );
      res.status(200).json({ items });
    }),
  );

  router.post(
    '/watchlists/:watchlistId/rules',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = createRuleSchema.parse(req.body);
      const rule = await alertRuleService.createRule({
        userId: auth.userId,
        watchlistId: req.params.watchlistId ?? '',
        ...body,
      });
      res.status(201).json({ rule });
    }),
  );

  router.patch(
    '/rules/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = updateRuleSchema.parse(req.body);
      const rule = await alertRuleService.updateRule(req.params.id ?? '', auth.userId, body);
      res.status(200).json({ rule });
    }),
  );

  router.delete(
    '/rules/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      await alertRuleService.deleteRule(req.params.id ?? '', auth.userId);
      res.status(204).send();
    }),
  );

  router.post(
    '/rules/preview',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const body = previewRulesSchema.parse(req.body);
      const results = await alertRuleService.previewActiveRules(auth.userId, body.texts);
      res.status(200).json({ results });
    }),
  );

  return router;
}
