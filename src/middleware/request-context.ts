import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../lib/logger.ts';

declare global {
  namespace Express {
    interface Request {
      correlationId?: string;
    }
  }
}

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const correlationId =
    incoming && /^[a-zA-Z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();

  req.correlationId = correlationId;
  res.setHeader('X-Request-Id', correlationId);

  const startedAt = Date.now();
  res.on('finish', () => {
    // Log API traffic in structured JSON without leaking body or sensitive headers
    if (req.path.startsWith('/api/')) {
      logger.info({
        correlationId,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: Date.now() - startedAt,
      });
    }
  });

  next();
}
