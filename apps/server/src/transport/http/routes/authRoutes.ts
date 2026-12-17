import { Router } from 'express';
import type { AuthService } from '../../../application/useCases/authService.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import {
  createAuthMiddleware,
  requireAuthUser,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import type { TokenServicePort } from '../../../application/ports/index.js';
import { loginSchema, registerSchema } from '../validation/schemas.js';

export function createAuthRouter(authService: AuthService, tokens: TokenServicePort): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(tokens);

  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const body = registerSchema.parse(req.body);
      const result = await authService.register(body);
      res.status(201).json(result);
    }),
  );

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const body = loginSchema.parse(req.body);
      const result = await authService.login(body);
      res.status(200).json(result);
    }),
  );

  router.post(
    '/guest',
    asyncHandler(async (_req, res) => {
      const result = await authService.createGuestSession();
      res.status(201).json(result);
    }),
  );

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const auth = requireAuthUser(req);
      const user = await authService.getCurrentUser(auth.userId);
      res.status(200).json({ user });
    }),
  );

  return router;
}
