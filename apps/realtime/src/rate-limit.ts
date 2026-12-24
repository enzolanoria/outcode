type Bucket = {
  count: number;
  resetAt: number;
};

/**
 * Simple bounded in-memory fixed-window rate limiter for handshake and clock-sync protection.
 */
export function createFixedWindowLimiter({
  windowMs,
  max,
  maxKeys = 10_000,
}: {
  windowMs: number;
  max: number;
  maxKeys?: number;
}) {
  const buckets = new Map<string, Bucket>();

  function pruneExpired(nowMs: number) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= nowMs) buckets.delete(key);
    }
  }

  return {
    consume(key: string, nowMs: number = Date.now()): { allowed: boolean; retryAfterMs: number } {
      const existing = buckets.get(key);
      if (existing && existing.resetAt > nowMs) {
        if (existing.count >= max) {
          return { allowed: false, retryAfterMs: Math.max(1, existing.resetAt - nowMs) };
        }
        existing.count += 1;
        return { allowed: true, retryAfterMs: 0 };
      }

      if (buckets.size >= maxKeys) {
        pruneExpired(nowMs);
        if (buckets.size >= maxKeys) {
          return { allowed: false, retryAfterMs: windowMs };
        }
      }

      buckets.set(key, { count: 1, resetAt: nowMs + windowMs });
      return { allowed: true, retryAfterMs: 0 };
    },
    clear() {
      buckets.clear();
    },
  };
}
