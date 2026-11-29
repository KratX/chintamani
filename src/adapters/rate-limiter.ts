import type { NextFunction, Request, Response } from 'express';
import { getEnv, type AppEnv } from '../lib/env.ts';
import { logger } from '../lib/logger.ts';
import { sendError } from '../lib/api-response.ts';

export type RateLimiterBackend = 'upstash-redis' | 'memory';

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: Date;
  backend: RateLimiterBackend;
}

export interface RateLimiter {
  readonly backend: RateLimiterBackend;
  consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitDecision>;
}

interface MemoryBucket {
  hits: number;
  resetAtMs: number;
}

/**
 * Atomic single-roundtrip Redis Lua script:
 * 1) Increments the bucket key
 * 2) Sets EXPIRE on first hit (and self-heals if TTL is ever missing)
 * 3) Returns { hits, pttlMs } in 1 Upstash REST command
 */
export const FIXED_WINDOW_LUA_SCRIPT = [
  "local hits = redis.call('INCR', KEYS[1])",
  'if hits == 1 then',
  "  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))",
  'end',
  "local ttl = redis.call('PTTL', KEYS[1])",
  'if ttl < 0 then',
  "  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))",
  '  ttl = tonumber(ARGV[1]) * 1000',
  'end',
  'return {hits, ttl}',
].join('\n');

/**
 * Fast fixed-window in-memory limiter for local dev before Upstash Redis is
 * configured, and as an automatic local safety net if Redis is briefly unreachable.
 */
export class InMemoryRateLimiter implements RateLimiter {
  readonly backend: RateLimiterBackend = 'memory';
  private readonly buckets = new Map<string, MemoryBucket>();

  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitDecision> {
    const now = Date.now();
    const windowMs = windowSeconds * 1000;
    const existing = this.buckets.get(key);

    if (!existing || existing.resetAtMs <= now) {
      const resetAtMs = now + windowMs;
      this.buckets.set(key, { hits: 1, resetAtMs });
      return {
        allowed: true,
        limit,
        remaining: Math.max(0, limit - 1),
        retryAfterSeconds: 0,
        resetAt: new Date(resetAtMs),
        backend: 'memory',
      };
    }

    existing.hits += 1;
    const allowed = existing.hits <= limit;
    const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));

    return {
      allowed,
      limit,
      remaining: Math.max(0, limit - existing.hits),
      retryAfterSeconds,
      resetAt: new Date(existing.resetAtMs),
      backend: 'memory',
    };
  }

  clear(): void {
    this.buckets.clear();
  }
}

export interface UpstashRedisRateLimiterOptions {
  restUrl: string;
  restToken: string;
  keyPrefix?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  fallbackLimiter?: RateLimiter;
}

interface UpstashEvalResponse {
  result?: unknown;
  error?: string;
}

/**
 * Upstash Redis REST Rate Limiter (Free Tier: 500k cmds/mo, zero credit card).
 * Keeps Neon PostgreSQL asleep during bot traffic, OTP limits, and coupon checks.
 * Strictly for rate limiting & disposable caching — NEVER authoritative commerce state.
 */
export class UpstashRedisRateLimiter implements RateLimiter {
  readonly backend: RateLimiterBackend = 'upstash-redis';
  private readonly restUrl: string;
  private readonly restToken: string;
  private readonly keyPrefix: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly fallbackLimiter: RateLimiter;

  constructor(options: UpstashRedisRateLimiterOptions) {
    this.restUrl = options.restUrl.replace(/\/+$/, '');
    this.restToken = options.restToken;
    this.keyPrefix = options.keyPrefix ?? 'rl';
    this.timeoutMs = options.timeoutMs ?? 1500;
    this.fetchFn = options.fetchFn ?? fetch;
    this.fallbackLimiter = options.fallbackLimiter ?? new InMemoryRateLimiter();
  }

  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitDecision> {
    const namespacedKey = `${this.keyPrefix}:${key}`;

    try {
      const response = await this.fetchFn(this.restUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.restToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          'EVAL',
          FIXED_WINDOW_LUA_SCRIPT,
          '1',
          namespacedKey,
          String(windowSeconds),
        ]),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`Upstash REST returned HTTP ${response.status}`);
      }

      const payload = (await response.json()) as UpstashEvalResponse;
      if (payload.error || !Array.isArray(payload.result) || payload.result.length < 2) {
        throw new Error(payload.error || 'Malformed Upstash EVAL response');
      }

      const hits = Number(payload.result[0]);
      const pttlMs = Math.max(1000, Number(payload.result[1]));
      if (!Number.isFinite(hits) || !Number.isFinite(pttlMs)) {
        throw new Error('Non-numeric Upstash EVAL response');
      }

      const now = Date.now();
      const allowed = hits <= limit;
      const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil(pttlMs / 1000));

      return {
        allowed,
        limit,
        remaining: Math.max(0, limit - hits),
        retryAfterSeconds,
        resetAt: new Date(now + pttlMs),
        backend: 'upstash-redis',
      };
    } catch (err) {
      logger.warn(
        {
          reason: err instanceof Error ? err.message : 'unknown_redis_error',
          keyPrefix: this.keyPrefix,
        },
        'Upstash Redis rate limiter unavailable; falling back to local memory bucket',
      );
      return this.fallbackLimiter.consume(key, limit, windowSeconds);
    }
  }
}

export function createRateLimiterFromEnv(
  env: Pick<AppEnv, 'UPSTASH_REDIS_REST_URL' | 'UPSTASH_REDIS_REST_TOKEN'> = getEnv(),
): RateLimiter {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    return new UpstashRedisRateLimiter({
      restUrl: env.UPSTASH_REDIS_REST_URL,
      restToken: env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return new InMemoryRateLimiter();
}

export interface RateLimitMiddlewareOptions {
  scope: string;
  limit: number;
  windowSeconds: number;
  limiter?: RateLimiter;
  keyExtractor?: (req: Request) => string;
}

export function createRateLimitMiddleware(options: RateLimitMiddlewareOptions) {
  const limiter = options.limiter ?? createRateLimiterFromEnv();

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const subject = options.keyExtractor
        ? options.keyExtractor(req)
        : req.ip || req.socket.remoteAddress || 'unknown';
      const bucketKey = `${options.scope}:${subject}`;
      const decision = await limiter.consume(bucketKey, options.limit, options.windowSeconds);

      res.setHeader('X-RateLimit-Limit', String(decision.limit));
      res.setHeader('X-RateLimit-Remaining', String(decision.remaining));

      if (!decision.allowed) {
        res.setHeader('Retry-After', String(decision.retryAfterSeconds));
        sendError(
          res,
          429,
          'RATE_LIMITED',
          'Too many requests. Please wait before trying again.',
          req.correlationId ?? 'unknown',
          { retryAfterSeconds: decision.retryAfterSeconds },
        );
        return;
      }

      next();
    } catch {
      // Fail open only if middleware itself hits an unexpected error
      next();
    }
  };
}
