import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface CorrelatedRequest extends Request {
  correlationId?: string;
}

export function correlationIdMiddleware(
  req: CorrelatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.header('x-request-id')?.trim();
  const correlationId =
    incoming && incoming.length > 0 && incoming.length <= 128 ? incoming : randomUUID();
  req.correlationId = correlationId;
  res.setHeader('X-Request-Id', correlationId);
  next();
}
