import type { RequestHandler } from 'express';
import type { RedisClientType } from 'redis';
import { logJson, requestLogFields } from './requestId.middleware.js';
import { AppError } from '../utils/AppError.js';

/** Each client IP may make 100 API requests per fixed one-minute window. */
export const API_RATE_LIMIT = 100;
/** Costly generation requests get a tighter per-IP quota. */
export const GENERATION_RATE_LIMIT = 20;
/** Auth attempts get a tighter per-IP quota on top of the in-memory auth limiter. */
export const AUTH_RATE_LIMIT = 20;
export const API_RATE_LIMIT_WINDOW_MS = 60_000;
/** A stalled Redis must not hold requests open: commands are abandoned after this. */
export const REDIS_COMMAND_DEADLINE_MS = 250;
/** At most this many rate-limit commands may wait on Redis at once. */
export const REDIS_MAX_IN_FLIGHT = 100;
/** Store-error warnings are logged at most once per this interval per limiter. */
export const STORE_ERROR_LOG_INTERVAL_MS = 60_000;
/** The in-memory outage fallback tracks at most this many keys. */
export const FALLBACK_MAX_KEYS = 10_000;

export interface RateLimitHit {
  count: number;
  resetMs: number;
}

export interface RateLimitStore {
  increment(key: string, windowMs: number): Promise<RateLimitHit>;
}

export class RateLimitStoreTimeoutError extends Error {
  constructor() {
    super('Rate limit store command exceeded its deadline');
    this.name = 'RateLimitStoreTimeoutError';
  }
}

export class RateLimitQueueFullError extends Error {
  constructor() {
    super('Rate limit store queue is full');
    this.name = 'RateLimitQueueFullError';
  }
}

/**
 * Keeps counters in Redis, so every server process shares the same limit.
 * Commands have a bounded deadline and a bounded number may be in flight, so a
 * connected but stalled Redis cannot queue requests without limit.
 */
export class RedisRateLimitStore implements RateLimitStore {
  private inFlight = 0;

  constructor(
    private readonly client: RedisClientType,
    private readonly options: { deadlineMs?: number; maxInFlight?: number } = {},
  ) {}

  increment = async (key: string, windowMs: number): Promise<RateLimitHit> => {
    const maxInFlight = this.options.maxInFlight ?? REDIS_MAX_IN_FLIGHT;
    if (this.inFlight >= maxInFlight) throw new RateLimitQueueFullError();
    this.inFlight += 1;
    const deadlineMs = this.options.deadlineMs ?? REDIS_COMMAND_DEADLINE_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const command = this.client
        .multi()
        .incr(`ratelimit:${key}`)
        .pExpire(`ratelimit:${key}`, windowMs, 'NX')
        .pTTL(`ratelimit:${key}`)
        .exec();
      command.catch(() => undefined);
      const [count, , ttl] = await Promise.race([
        command,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new RateLimitStoreTimeoutError()), deadlineMs);
        }),
      ]);
      return { count: Number(count), resetMs: Number(ttl) > 0 ? Number(ttl) : windowMs };
    } finally {
      if (timer) clearTimeout(timer);
      this.inFlight -= 1;
    }
  };
}

/**
 * Bounded in-memory fallback used only while the shared store is unavailable,
 * so an outage degrades to a per-process quota instead of no quota at all.
 */
export class FallbackRateLimitStore implements RateLimitStore {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly maxKeys = FALLBACK_MAX_KEYS) {}

  increment = async (key: string, windowMs: number): Promise<RateLimitHit> => {
    const now = Date.now();
    let window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      if (!window && this.windows.size >= this.maxKeys) {
        for (const [k, w] of this.windows) if (w.resetAt <= now) this.windows.delete(k);
        if (this.windows.size >= this.maxKeys) {
          const oldest = this.windows.keys().next().value;
          if (oldest !== undefined) this.windows.delete(oldest);
        }
      }
      window = { count: 0, resetAt: now + windowMs };
      this.windows.set(key, window);
    }
    window.count += 1;
    return { count: window.count, resetMs: Math.max(1, window.resetAt - now) };
  };
}

/**
 * Limits requests by client IP under one key prefix. `req.ip` is only as
 * trustworthy as the app's configured trusted-proxy policy; with none
 * configured, spoofed forwarding headers are ignored. When the store fails,
 * a bounded in-memory fallback quota applies and the warning is logged at
 * most once per interval, so an outage neither removes the limit nor floods logs.
 */
export function createApiRateLimit({
  store,
  limit = API_RATE_LIMIT,
  windowMs = API_RATE_LIMIT_WINDOW_MS,
  keyPrefix = 'api',
  fallbackStore = new FallbackRateLimitStore(),
  logIntervalMs = STORE_ERROR_LOG_INTERVAL_MS,
  methods,
}: {
  store: RateLimitStore;
  limit?: number;
  windowMs?: number;
  keyPrefix?: string;
  fallbackStore?: RateLimitStore;
  logIntervalMs?: number;
  methods?: readonly string[];
}): RequestHandler {
  let lastLoggedAt = 0;
  let suppressed = 0;
  return async (req, res, next) => {
    if (methods && !methods.includes(req.method)) { next(); return; }
    let hit: RateLimitHit;
    try {
      hit = await store.increment(`${keyPrefix}:${req.ip ?? 'unknown'}`, windowMs);
    } catch (error) {
      const now = Date.now();
      if (now - lastLoggedAt >= logIntervalMs) {
        logJson('warn', {
          event: 'rate_limit_store_error',
          ...requestLogFields(res),
          errorName: error instanceof Error ? error.name : typeof error,
          suppressedSinceLastLog: suppressed,
        });
        lastLoggedAt = now;
        suppressed = 0;
      } else {
        suppressed += 1;
      }
      hit = await fallbackStore.increment(`${keyPrefix}:${req.ip ?? 'unknown'}`, windowMs);
    }
    if (hit.count > limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil(hit.resetMs / 1000));
      const unit = retryAfterSeconds === 1 ? 'second' : 'seconds';
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(new AppError(429, 'TOO_MANY_REQUESTS', `Too many requests; try again in ${retryAfterSeconds} ${unit}`));
      return;
    }
    next();
  };
}
