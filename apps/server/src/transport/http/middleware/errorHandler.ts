import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, type AppErrorCode } from '../../../application/errors.js';
import type { LoggerPort } from '../../../application/ports/index.js';

const STATUS_MAP: Record<AppErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  BAD_GATEWAY: 502,
  INTERNAL_ERROR: 500,
};

export function createErrorHandler(logger: LoggerPort) {
  return (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: err.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
      return;
    }

    if (err instanceof AppError) {
      const status = STATUS_MAP[err.code] ?? 500;
      res.status(status).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      });
      return;
    }

    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error('Unhandled request error', { error: message });
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
  };
}
