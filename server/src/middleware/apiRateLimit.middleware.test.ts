import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiRateLimit } from './apiRateLimit.middleware.js';
import type { RateLimitHit, RateLimitStore } from './apiRateLimit.middleware.js';
import { errorMiddleware } from './error.middleware.js';

/** Counts hits in memory with a clock the test controls, like Redis with expiring keys. */
class FakeRateLimitStore implements RateLimitStore {
  now = 0;
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  increment = async (key: string, windowMs: number): Promise<RateLimitHit> => {
    let window = this.windows.get(key);
    if (!window || window.resetAt <= this.now) {
      window = { count: 0, resetAt: this.now + windowMs };
      this.windows.set(key, window);
    }
    window.count += 1;
    return { count: window.count, resetMs: window.resetAt - this.now };
  };
}

/** Builds a tiny app with a limit of two requests per second. */
function appWith(store: RateLimitStore) {
  const app = express();
  app.use(createApiRateLimit({ store, limit: 2, windowMs: 1000 }));
  app.get('/ping', (_req, res) => {
    res.json({ success: true, message: 'pong', data: null });
  });
  app.use(errorMiddleware);
  return app;
}

describe('API rate limit', () => {
  afterEach(vi.restoreAllMocks);

  it('allows requests within the limit', async () => {
    const app = appWith(new FakeRateLimitStore());

    await request(app).get('/ping').expect(200);
    await request(app).get('/ping').expect(200);
  });

  it('returns the 429 envelope with a retry hint once the limit is exceeded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = new FakeRateLimitStore();
    const app = appWith(store);
    await request(app).get('/ping').expect(200);
    store.now = 400;
    await request(app).get('/ping').expect(200);

    const response = await request(app).get('/ping');

    expect(response.status).toBe(429);
    expect(response.headers['retry-after']).toBe('1');
    expect(response.body).toEqual({
      success: false,
      message: 'Too many requests; try again in 1 second',
      error: { code: 'TOO_MANY_REQUESTS', details: [] },
    });
  });

  it('allows requests again after the window expires', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = new FakeRateLimitStore();
    const app = appWith(store);
    for (let i = 0; i < 3; i += 1) await request(app).get('/ping');

    store.now = 1000;

    await request(app).get('/ping').expect(200);
  });

  it('lets requests through and logs a warning when the store fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const store: RateLimitStore = { increment: () => Promise.reject(new Error('Redis is offline')) };

    await request(appWith(store)).get('/ping').expect(200);

    expect(log).toHaveBeenCalledOnce();
    const line = JSON.parse(String(log.mock.calls[0][0])) as Record<string, unknown>;
    expect(line).toMatchObject({ level: 'warn', event: 'rate_limit_store_error', errorName: 'Error' });
    expect(JSON.stringify(line)).not.toContain('Redis is offline');
  });
});

describe('outage fallback and log throttling', () => {
  afterEach(vi.restoreAllMocks);

  it('applies a bounded fallback quota and logs the store error only once', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const store: RateLimitStore = { increment: () => Promise.reject(new Error('Redis is offline')) };
    const app = appWith(store);

    await request(app).get('/ping').expect(200);
    await request(app).get('/ping').expect(200);
    await request(app).get('/ping').expect(429);

    const warnings = log.mock.calls.filter((call) => String(call[0]).includes('rate_limit_store_error'));
    expect(warnings).toHaveLength(1);
  });
});

describe('Redis store bounds', () => {
  function stalledClient() {
    const chain = {
      incr: () => chain,
      pExpire: () => chain,
      pTTL: () => chain,
      exec: () => new Promise(() => undefined),
    };
    return { multi: () => chain } as never;
  }

  it('abandons a stalled command at the deadline', async () => {
    const { RedisRateLimitStore, RateLimitStoreTimeoutError } = await import('./apiRateLimit.middleware.js');
    const store = new RedisRateLimitStore(stalledClient(), { deadlineMs: 20 });
    await expect(store.increment('api:1.2.3.4', 1000)).rejects.toBeInstanceOf(RateLimitStoreTimeoutError);
  });

  it('rejects commands beyond the in-flight queue limit', async () => {
    const { RedisRateLimitStore, RateLimitQueueFullError } = await import('./apiRateLimit.middleware.js');
    const store = new RedisRateLimitStore(stalledClient(), { deadlineMs: 50, maxInFlight: 1 });
    const first = store.increment('api:1.2.3.4', 1000).catch((e: unknown) => e);
    await expect(store.increment('api:1.2.3.4', 1000)).rejects.toBeInstanceOf(RateLimitQueueFullError);
    await first;
  });
});
