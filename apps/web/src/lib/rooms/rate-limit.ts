import "server-only";

export type RoomRateLimitAction = "create" | "join" | "lookup" | "realtime_token";

type RateLimitRule = {
  windowMs: number;
  max: number;
};

type Bucket = {
  count: number;
  resetAt: number;
};

export const ROOM_RATE_LIMITS: Record<RoomRateLimitAction, RateLimitRule> = {
  create: { windowMs: 60_000, max: 5 },
  join: { windowMs: 60_000, max: 15 },
  lookup: { windowMs: 60_000, max: 30 },
  realtime_token: { windowMs: 60_000, max: 20 },
};

const MAX_BUCKETS = 5_000;

/**
 * Lightweight fixed-window in-memory rate limiter for local and single-instance deployments.
 * Limitations: state lives in the Node.js process, resets on restart, and is not shared across
 * multiple server instances. Phase 05+ can move this to shared storage if scaling horizontally.
 */
export function createRateLimiter(
  rules: Record<RoomRateLimitAction, RateLimitRule> = ROOM_RATE_LIMITS,
) {
  const buckets = new Map<string, Bucket>();

  function prune(nowMs: number) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= nowMs) buckets.delete(key);
    }
    while (buckets.size >= MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (!oldestKey) break;
      buckets.delete(oldestKey);
    }
  }

  return {
    consume(action: RoomRateLimitAction, subject: string, nowMs: number = Date.now()) {
      const rule = rules[action];
      const key = `${action}:${subject}`;
      const existing = buckets.get(key);

      if (!existing || existing.resetAt <= nowMs) {
        if (buckets.size >= MAX_BUCKETS) prune(nowMs);
        const resetAt = nowMs + rule.windowMs;
        buckets.set(key, { count: 1, resetAt });
        return { allowed: true as const, remaining: rule.max - 1, retryAfterMs: 0 };
      }

      if (existing.count >= rule.max) {
        return {
          allowed: false as const,
          remaining: 0,
          retryAfterMs: Math.max(0, existing.resetAt - nowMs),
        };
      }

      existing.count += 1;
      return {
        allowed: true as const,
        remaining: rule.max - existing.count,
        retryAfterMs: 0,
      };
    },
    reset() {
      buckets.clear();
    },
  };
}

const globalForRoomRateLimit = globalThis as typeof globalThis & {
  roomRateLimiter?: ReturnType<typeof createRateLimiter>;
};

export const roomRateLimiter =
  globalForRoomRateLimit.roomRateLimiter ??
  (globalForRoomRateLimit.roomRateLimiter = createRateLimiter());
