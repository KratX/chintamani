import type { NextFunction, Request, Response } from 'express';
import { sendError } from '../lib/api-response.ts';
import {
  OWNER_REAUTH_WINDOW_MS,
  type AuthContext,
  type AuthService,
} from '../services/auth-service.ts';

declare global {
  namespace Express {
    interface Request {
      authContext?: AuthContext | null;
      authToken?: string | null;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/**
 * Verifies same-origin or explicit SPA header (`X-Requested-With: CHINTAMANI-SPA`)
 * on mutating API calls to block cross-site request forgery.
 */
export function requireSameOriginOrSpaHeader(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  // Server-to-server payment webhooks authenticate cryptographically via raw-body HMAC signatures
  if (req.originalUrl?.startsWith('/api/v1/webhooks/')) {
    next();
    return;
  }

  const spaHeader = req.headers['x-requested-with'];
  if (typeof spaHeader === 'string' && spaHeader.trim().toLowerCase() === 'chintamani-spa') {
    next();
    return;
  }

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (typeof origin === 'string' && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const expectedHost = host.split(',')[0].trim().toLowerCase();
      if (originHost === expectedHost) {
        next();
        return;
      }
    } catch {
      // Malformed Origin falls through to 403 below
    }
  }

  // Non-browser server/test clients without Origin header must still pass X-Requested-With
  sendError(
    res,
    403,
    'ORIGIN_CHECK_FAILED',
    'Request blocked by origin protection. Please reload the page and try again.',
    req.correlationId ?? 'unknown',
  );
}

export function attachAuthContext(authService: AuthService) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractBearerToken(req);
      req.authToken = token;
      req.authContext = token ? await authService.resolveSession(token) : null;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireAuthenticated(req: Request, res: Response, next: NextFunction): void {
  if (!req.authContext) {
    sendError(
      res,
      401,
      'UNAUTHENTICATED',
      'Sign in required to access this endpoint.',
      req.correlationId ?? 'unknown',
    );
    return;
  }
  if (req.authContext.role === 'demo_viewer') {
    sendError(
      res,
      403,
      'FORBIDDEN',
      'Portfolio Demo Mode is limited to read-only Admin Console views.',
      req.correlationId ?? 'unknown',
    );
    return;
  }
  next();
}

export function requireOwnerAdmin(options: {
  requireMfa?: boolean;
  requireRecentReauth?: boolean;
  allowDemoViewer?: boolean;
} = {}) {
  const requireMfa = options.requireMfa ?? true;
  const requireRecentReauth = options.requireRecentReauth ?? false;
  const allowDemoViewer = options.allowDemoViewer ?? true;

  return (req: Request, res: Response, next: NextFunction): void => {
    const ctx = req.authContext;
    if (!ctx) {
      sendError(
        res,
        401,
        'UNAUTHENTICATED',
        'Owner Admin sign-in required.',
        req.correlationId ?? 'unknown',
      );
      return;
    }

    if (ctx.role === 'demo_viewer') {
      const method = req.method.toUpperCase();
      const isReadOnlyMethod = method === 'GET' || method === 'HEAD';
      if (allowDemoViewer && requireMfa && !requireRecentReauth && isReadOnlyMethod) {
        next();
        return;
      }
      sendError(
        res,
        403,
        'FORBIDDEN',
        'Portfolio Demo Mode is read-only. Sign in as Owner Admin with authenticator MFA to make changes.',
        req.correlationId ?? 'unknown',
      );
      return;
    }

    if (ctx.role !== 'owner_admin') {
      sendError(
        res,
        403,
        'FORBIDDEN',
        'Owner Admin privileges required.',
        req.correlationId ?? 'unknown',
      );
      return;
    }

    if (requireMfa && !ctx.mfaVerified) {
      sendError(
        res,
        403,
        'MFA_REQUIRED',
        'Complete Owner Admin authenticator (TOTP) verification to continue.',
        req.correlationId ?? 'unknown',
      );
      return;
    }

    if (requireRecentReauth) {
      const reauthTs = ctx.reauthenticatedAt?.getTime() ?? 0;
      if (Date.now() - reauthTs > OWNER_REAUTH_WINDOW_MS) {
        sendError(
          res,
          403,
          'REAUTH_REQUIRED',
          'Please confirm your password and authenticator code for this sensitive action.',
          req.correlationId ?? 'unknown',
        );
        return;
      }
    }

    next();
  };
}
