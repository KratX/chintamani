import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv } from '../../src/lib/env.ts';
import { REDACTED_LOG_PATHS } from '../../src/lib/logger.ts';
import { buildErrorEnvelope, buildSuccessEnvelope } from '../../src/lib/api-response.ts';
import {
  createRateLimiterFromEnv,
  FIXED_WINDOW_LUA_SCRIPT,
  InMemoryRateLimiter,
  UpstashRedisRateLimiter,
} from '../../src/adapters/rate-limiter.ts';

test('parseEnv accepts safe development defaults without requiring external secrets', () => {
  const env = parseEnv({
    NODE_ENV: 'development',
    APP_ENV: 'development',
    DATABASE_URL: '',
    BETTER_AUTH_SECRET: '',
    UPSTASH_REDIS_REST_URL: '',
    UPSTASH_REDIS_REST_TOKEN: '',
  });

  assert.equal(env.APP_ENV, 'development');
  assert.equal(env.STORE_NAME, 'CHINTAMANI');
  assert.equal(env.STORE_CURRENCY, 'INR');
  assert.equal(env.STORE_TIMEZONE, 'Asia/Kolkata');
  assert.equal(env.DATABASE_URL, undefined);
  assert.equal(env.UPSTASH_REDIS_REST_URL, undefined);
  assert.equal(env.KAFKA_ENABLED, false);
  assert.equal(env.AI_ENABLED, false);
});

test('parseEnv rejects partial Upstash Redis credentials so misconfiguration fails fast', () => {
  assert.throws(
    () =>
      parseEnv({
        UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
        UPSTASH_REDIS_REST_TOKEN: '',
      }),
    /UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be set together/,
  );
});

test('parseEnv rejects production startup when required secrets or live providers are missing', () => {
  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: 'production',
        APP_ENV: 'production',
        PAYMENT_PROVIDER: 'sandbox',
        SMS_PROVIDER: 'mock',
      }),
    /DATABASE_URL.*BETTER_AUTH_SECRET.*PAYMENT_PROVIDER.*SMS_PROVIDER/,
  );
});

test('parseEnv rejects non-INR currency to preserve single-market money invariant', () => {
  assert.throws(
    () =>
      parseEnv({
        STORE_CURRENCY: 'USD',
      }),
    /Invalid environment configuration/,
  );
});

test('InMemoryRateLimiter allows requests up to limit and blocks overflow with retryAfterSeconds', async () => {
  const limiter = new InMemoryRateLimiter();

  const r1 = await limiter.consume('otp:+919999999999', 2, 60);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);
  assert.equal(r1.backend, 'memory');

  const r2 = await limiter.consume('otp:+919999999999', 2, 60);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);

  const r3 = await limiter.consume('otp:+919999999999', 2, 60);
  assert.equal(r3.allowed, false);
  assert.equal(r3.remaining, 0);
  assert.ok(r3.retryAfterSeconds >= 1);
});

test('UpstashRedisRateLimiter executes atomic Lua EVAL with Bearer auth and enforces limits', async () => {
  let capturedUrl = '';
  let capturedAuth = '';
  let capturedBody: string[] = [];
  let simulatedHits = 0;

  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(input);
    const headers = init?.headers as Record<string, string>;
    capturedAuth = headers.Authorization;
    capturedBody = JSON.parse(String(init?.body)) as string[];
    simulatedHits += 1;

    return new Response(JSON.stringify({ result: [simulatedHits, 45_200] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const limiter = new UpstashRedisRateLimiter({
    restUrl: 'https://demo-redis.upstash.io/',
    restToken: 'test-secret-token',
    keyPrefix: 'rl',
    fetchFn: mockFetch,
  });

  const first = await limiter.consume('otp:+919876543210', 2, 60);
  assert.equal(capturedUrl, 'https://demo-redis.upstash.io');
  assert.equal(capturedAuth, 'Bearer test-secret-token');
  assert.deepEqual(capturedBody, ['EVAL', FIXED_WINDOW_LUA_SCRIPT, '1', 'rl:otp:+919876543210', '60']);
  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 1);
  assert.equal(first.backend, 'upstash-redis');

  const second = await limiter.consume('otp:+919876543210', 2, 60);
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 0);

  const third = await limiter.consume('otp:+919876543210', 2, 60);
  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);
  assert.equal(third.retryAfterSeconds, 46);
  assert.equal(third.backend, 'upstash-redis');
});

test('UpstashRedisRateLimiter falls back cleanly to local memory when Redis is unreachable', async () => {
  const failingFetch = (async () => {
    throw new Error('ECONNREFUSED');
  }) as typeof fetch;

  const limiter = new UpstashRedisRateLimiter({
    restUrl: 'https://demo-redis.upstash.io',
    restToken: 'test-secret-token',
    fetchFn: failingFetch,
  });

  const decision = await limiter.consume('api-public:127.0.0.1', 5, 60);
  assert.equal(decision.allowed, true);
  assert.equal(decision.remaining, 4);
  assert.equal(decision.backend, 'memory');
});

test('createRateLimiterFromEnv picks Upstash Redis when configured and memory otherwise', () => {
  const memoryLimiter = createRateLimiterFromEnv({
    UPSTASH_REDIS_REST_URL: undefined,
    UPSTASH_REDIS_REST_TOKEN: undefined,
  });
  assert.equal(memoryLimiter.backend, 'memory');

  const redisLimiter = createRateLimiterFromEnv({
    UPSTASH_REDIS_REST_URL: 'https://demo-redis.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'token-123',
  });
  assert.equal(redisLimiter.backend, 'upstash-redis');
});

test('API envelopes preserve correlationId and structured error codes', () => {
  const ok = buildSuccessEnvelope({ status: 'ok' }, 'req-12345678');
  assert.deepEqual(ok, { ok: true, data: { status: 'ok' }, correlationId: 'req-12345678' });

  const err = buildErrorEnvelope('RATE_LIMITED', 'Slow down', 'req-12345678', { retryAfterSeconds: 30 });
  assert.equal(err.ok, false);
  assert.equal(err.error.code, 'RATE_LIMITED');
  assert.equal(err.correlationId, 'req-12345678');
});

test('Logger redaction rules cover critical secrets, OTPs, Redis tokens, and customer PII', () => {
  for (const field of [
    'otp',
    'password',
    'phone',
    'email',
    'address',
    'giftMessage',
    'redisToken',
    'req.headers.authorization',
  ]) {
    assert.ok(REDACTED_LOG_PATHS.includes(field), `Expected ${field} in REDACTED_LOG_PATHS`);
  }
});
