import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { CustomerDataAccessLayer } from '../dal/customer-dal.ts';
import { sendError, sendSuccess } from '../lib/api-response.ts';
import {
  attachAuthContext,
  getClientIp,
  requireAuthenticated,
  requireOwnerAdmin,
  requireSameOriginOrSpaHeader,
} from '../middleware/auth-middleware.ts';
import { AuthServiceError, type AuthService } from '../services/auth-service.ts';

const otpRequestSchema = z.object({
  phone: z.string().trim().min(10).max(20),
});

const otpVerifySchema = z.object({
  phone: z.string().trim().min(10).max(20),
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit number.'),
  name: z.string().trim().min(2).max(80).optional(),
});

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name.').max(80),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters long.').max(128),
  phone: z.string().trim().optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128),
});

const firebaseGoogleSchema = z.object({
  idToken: z.string().trim().min(20, 'Valid Google sign-in token is required.'),
});

const adminBootstrapSchema = z.object({
  name: z.string().trim().min(2, 'Enter owner name.').max(80),
  email: z.string().trim().email('Enter a valid private owner email.'),
  password: z
    .string()
    .min(12, 'Owner Admin password must be at least 12 characters.')
    .max(128),
});

const adminMfaVerifySchema = z
  .object({
    totpCode: z.string().trim().optional(),
    recoveryCode: z.string().trim().optional(),
  })
  .refine((v) => Boolean(v.totpCode || v.recoveryCode), {
    message: 'Enter a 6-digit authenticator code or a recovery code.',
  });

const adminReauthSchema = z.object({
  password: z.string().min(1).max(128),
  totpCode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit authenticator code.'),
});

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: z.string().trim().email().optional(),
});

const createAddressSchema = z.object({
  label: z.string().trim().min(1).max(32).default('Home'),
  recipientName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(10).max(20),
  line1: z.string().trim().min(4).max(160),
  line2: z.string().trim().max(160).optional(),
  landmark: z.string().trim().max(120).optional(),
  city: z.string().trim().min(2).max(80),
  stateCode: z.string().trim().length(2),
  pinCode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian PIN code.'),
  isDefault: z.boolean().optional(),
});

function handleRouteError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof AuthServiceError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId, err.details);
    return;
  }
  if (err instanceof z.ZodError) {
    const firstIssue = err.issues[0];
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      firstIssue?.message ?? 'Invalid request payload.',
      correlationId,
      {
        fields: err.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
    );
    return;
  }
  sendError(res, 500, 'INTERNAL_ERROR', 'Unexpected authentication error.', correlationId);
}

function getRequestMeta(req: Request) {
  return {
    ipAddress: getClientIp(req),
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
    correlationId: req.correlationId,
  };
}

export function createAuthRouter(authService: AuthService, dal: CustomerDataAccessLayer): Router {
  const router = Router();

  // Never cache auth, account, or admin security responses
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.use(attachAuthContext(authService));
  router.use(requireSameOriginOrSpaHeader);

  // --- Session introspection ---
  router.get('/auth/me', (req, res) => {
    const ctx = req.authContext ?? null;
    sendSuccess(
      res,
      200,
      {
        authenticated: Boolean(ctx),
        session: ctx
          ? {
              userId: ctx.userId,
              role: ctx.role,
              name: ctx.name,
              email: ctx.email,
              phoneE164: ctx.phoneE164,
              mfaRequired: ctx.mfaRequired,
              mfaVerified: ctx.mfaVerified,
              mfaVerifiedAt: ctx.mfaVerifiedAt?.toISOString() ?? null,
              reauthenticatedAt: ctx.reauthenticatedAt?.toISOString() ?? null,
              expiresAt: ctx.expiresAt.toISOString(),
            }
          : null,
        googleOAuth: authService.getGoogleOAuthStatus(),
      },
      req.correlationId ?? 'unknown',
    );
  });

  // --- Customer Phone OTP (+91 India) ---
  router.post('/auth/otp/request', async (req, res) => {
    try {
      const body = otpRequestSchema.parse(req.body);
      const result = await authService.requestPhoneOtp(body.phone, getRequestMeta(req));
      sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.post('/auth/otp/verify', async (req, res) => {
    try {
      const body = otpVerifySchema.parse(req.body);
      const result = await authService.verifyPhoneOtp(body, getRequestMeta(req));
      sendSuccess(
        res,
        200,
        {
          token: result.token,
          user: result.user,
          mfaRequired: result.mfaRequired,
          mfaVerified: result.mfaVerified,
          expiresAt: result.session.expiresAt.toISOString(),
        },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  // --- Customer Google Sign-In via Firebase Auth ID Token ---
  router.post('/auth/google/firebase', async (req, res) => {
    try {
      const body = firebaseGoogleSchema.parse(req.body);
      const result = await authService.loginWithFirebaseGoogle(body.idToken, getRequestMeta(req));
      sendSuccess(
        res,
        200,
        {
          token: result.token,
          user: result.user,
          mfaRequired: result.mfaRequired,
          mfaVerified: result.mfaVerified,
          expiresAt: result.session.expiresAt.toISOString(),
        },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  // --- Customer Email / Password ---
  router.post('/auth/register', async (req, res) => {
    try {
      const body = registerSchema.parse(req.body);
      const result = await authService.registerCustomer(body, getRequestMeta(req));
      sendSuccess(
        res,
        201,
        {
          token: result.token,
          user: result.user,
          mfaRequired: result.mfaRequired,
          mfaVerified: result.mfaVerified,
          expiresAt: result.session.expiresAt.toISOString(),
        },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.post('/auth/login', async (req, res) => {
    try {
      const body = loginSchema.parse(req.body);
      const result = await authService.loginCustomer(body, getRequestMeta(req));
      sendSuccess(
        res,
        200,
        {
          token: result.token,
          user: result.user,
          mfaRequired: result.mfaRequired,
          mfaVerified: result.mfaVerified,
          expiresAt: result.session.expiresAt.toISOString(),
        },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  // --- Sign Out ---
  router.post('/auth/logout', async (req, res) => {
    try {
      await authService.logoutSession(req.authToken ?? '', req.authContext, getRequestMeta(req));
      sendSuccess(res, 200, { signedOut: true }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.post('/auth/logout-all', requireAuthenticated, async (req, res) => {
    try {
      const result = await authService.logoutAllSessions(req.authContext!, getRequestMeta(req));
      sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  // --- Private Owner Admin Bootstrap, Sign-In, TOTP MFA & Step-Up Re-Auth ---
  router.get('/auth/admin/status', async (req, res) => {
    try {
      const status = await authService.getAdminAuthStatus();
      sendSuccess(res, 200, status, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.post('/auth/admin/demo-session', async (req, res) => {
    try {
      const result = await authService.createDemoViewerSession(getRequestMeta(req));
      sendSuccess(
        res,
        200,
        {
          token: result.token,
          user: result.user,
          mfaRequired: result.mfaRequired,
          mfaVerified: result.mfaVerified,
          readOnly: result.readOnly,
          expiresAt: result.expiresAt.toISOString(),
        },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.post('/auth/admin/bootstrap', async (req, res) => {
    try {
      const body = adminBootstrapSchema.parse(req.body);
      const result = await authService.bootstrapOwnerAdmin(body, getRequestMeta(req));
      sendSuccess(
        res,
        201,
        {
          token: result.token,
          user: result.user,
          mfaRequired: result.mfaRequired,
          mfaVerified: result.mfaVerified,
          expiresAt: result.session.expiresAt.toISOString(),
          mfaSetup: result.mfaSetup,
        },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.post('/auth/admin/login', async (req, res) => {
    try {
      const body = loginSchema.parse(req.body);
      const result = await authService.loginOwnerAdmin(body, getRequestMeta(req));
      sendSuccess(
        res,
        200,
        {
          token: result.token,
          user: result.user,
          mfaRequired: result.mfaRequired,
          mfaVerified: result.mfaVerified,
          expiresAt: result.session.expiresAt.toISOString(),
          ...(result.mfaSetup ? { mfaSetup: result.mfaSetup } : {}),
        },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.post(
    '/auth/admin/mfa/verify',
    requireOwnerAdmin({ requireMfa: false }),
    async (req, res) => {
      try {
        const body = adminMfaVerifySchema.parse(req.body);
        const result = await authService.verifyOwnerMfa(req.authContext!, body, getRequestMeta(req));
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleRouteError(err, req, res);
      }
    },
  );

  router.post(
    '/auth/admin/reauth',
    requireOwnerAdmin({ requireMfa: true }),
    async (req, res) => {
      try {
        const body = adminReauthSchema.parse(req.body);
        const result = await authService.reauthenticateOwner(
          req.authContext!,
          body,
          getRequestMeta(req),
        );
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleRouteError(err, req, res);
      }
    },
  );

  // --- Ownership-Scoped Customer Account & India Address Book (DAL-Enforced) ---
  router.get('/account/profile', requireAuthenticated, async (req, res) => {
    try {
      const profile = await dal.getOwnProfile(req.authContext ?? null);
      sendSuccess(res, 200, profile, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.patch('/account/profile', requireAuthenticated, async (req, res) => {
    try {
      const body = profileUpdateSchema.parse(req.body);
      const updated = await dal.updateOwnProfile(req.authContext ?? null, body);
      sendSuccess(res, 200, updated, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.get('/account/addresses', requireAuthenticated, async (req, res) => {
    try {
      const addresses = await dal.listOwnAddresses(req.authContext ?? null);
      sendSuccess(res, 200, { addresses }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.get('/account/addresses/:id', requireAuthenticated, async (req, res) => {
    try {
      const addressId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const address = await dal.getOwnAddressById(req.authContext ?? null, addressId);
      sendSuccess(res, 200, address, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.post('/account/addresses', requireAuthenticated, async (req, res) => {
    try {
      const body = createAddressSchema.parse(req.body);
      const created = await dal.createOwnAddress(req.authContext ?? null, body);
      sendSuccess(res, 201, created, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  router.delete('/account/addresses/:id', requireAuthenticated, async (req, res) => {
    try {
      const addressId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const result = await dal.deleteOwnAddress(req.authContext ?? null, addressId);
      sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
    } catch (err) {
      handleRouteError(err, req, res);
    }
  });

  // --- MFA-Protected Owner Admin Security & Audit Overview ---
  router.get(
    '/admin/security/overview',
    requireOwnerAdmin({ requireMfa: true }),
    async (req, res) => {
      try {
        const overview = await dal.getAdminSecurityOverview(req.authContext ?? null, 30);
        sendSuccess(res, 200, overview, req.correlationId ?? 'unknown');
      } catch (err) {
        handleRouteError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/security/verify-step-up',
    requireOwnerAdmin({ requireMfa: true, requireRecentReauth: true }),
    (req, res) => {
      sendSuccess(
        res,
        200,
        {
          verified: true,
          reauthenticatedAt: req.authContext?.reauthenticatedAt?.toISOString() ?? null,
        },
        req.correlationId ?? 'unknown',
      );
    },
  );

  return router;
}
