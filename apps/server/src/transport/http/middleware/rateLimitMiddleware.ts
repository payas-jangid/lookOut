import type { NextFunction, Request, Response } from 'express';
import { RateLimitError } from '../../../application/errors.js';
import type { RateLimiterPort } from '../../../application/ports/index.js';
import type { AuthenticatedRequest } from './authMiddleware.js';

export interface RateLimitMiddlewareOptions {
  readonly limiter: RateLimiterPort;
  readonly bucket: string;
  readonly limit: number;
  readonly windowSeconds: number;
}

export function createRateLimitMiddleware(options: RateLimitMiddlewareOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authReq = req as AuthenticatedRequest;
      const identity = authReq.authUser?.userId ?? req.ip ?? 'anonymous';
      const key = `${options.bucket}:${identity}`;

      const decision = await options.limiter.consume(
        key,
        options.limit,
        options.windowSeconds,
      );

      res.setHeader('X-RateLimit-Limit', String(decision.limit));
      res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(decision.resetAtMs / 1000)));

      if (!decision.allowed) {
        res.setHeader('Retry-After', String(decision.retryAfterSeconds));
        next(
          new RateLimitError(
            `Rate limit exceeded (${options.limit} requests per ${options.windowSeconds}s)`,
            decision.retryAfterSeconds,
          ),
        );
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
