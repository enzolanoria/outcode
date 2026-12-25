export type MatchRateLimitAction = "start" | "cancel" | "read";

type RateBucket = {
  count: number;
  resetAt: number;
};

const MATCH_RATE_LIMITS: Record<MatchRateLimitAction, { max: number; windowMs: number }> = {
  start: { max: 6, windowMs: 60_000 },
  cancel: { max: 6, windowMs: 60_000 },
  read: { max: 120, windowMs: 60_000 },
};

const MAX_TRACKED_KEYS = 2_000;

export function createMatchRateLimiter(now: () => number = () => Date.now()) {
  const buckets = new Map<string, RateBucket>();

  function pruneExpired(currentTime: number) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= currentTime) buckets.delete(key);
    }
  }

  return {
    consume(action: MatchRateLimitAction, subject: string) {
      const rule = MATCH_RATE_LIMITS[action];
      const currentTime = now();
      const key = `${action}:${subject}`;

      const existing = buckets.get(key);
      if (existing && existing.resetAt > currentTime) {
        if (existing.count >= rule.max) {
          return {
            allowed: false as const,
            retryAfterMs: Math.max(1_000, existing.resetAt - currentTime),
          };
        }
        existing.count += 1;
        return { allowed: true as const, retryAfterMs: 0 };
      }

      if (buckets.size >= MAX_TRACKED_KEYS) {
        pruneExpired(currentTime);
        if (buckets.size >= MAX_TRACKED_KEYS) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey) buckets.delete(oldestKey);
        }
      }

      buckets.set(key, { count: 1, resetAt: currentTime + rule.windowMs });
      return { allowed: true as const, retryAfterMs: 0 };
    },
    reset() {
      buckets.clear();
    },
  };
}

const globalForMatchRateLimit = globalThis as {
  outcodeMatchRateLimiter?: ReturnType<typeof createMatchRateLimiter>;
};

export const matchRateLimiter =
  globalForMatchRateLimit.outcodeMatchRateLimiter ?? createMatchRateLimiter();

if (process.env.NODE_ENV !== "production") {
  globalForMatchRateLimit.outcodeMatchRateLimiter = matchRateLimiter;
}
