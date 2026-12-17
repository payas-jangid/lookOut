import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../../../application/errors.js';
import type { AuthTokenPayload, TokenServicePort } from '../../../application/ports/index.js';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthTokenPayload;
}

export function createAuthMiddleware(tokens: TokenServicePort) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new UnauthorizedError('Missing or invalid Authorization header'));
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      next(new UnauthorizedError('Missing bearer token'));
      return;
    }

    try {
      req.authUser = tokens.verifyAccessToken(token);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireAuthUser(req: AuthenticatedRequest): AuthTokenPayload {
  if (!req.authUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return req.authUser;
}
