import "server-only";

export type SubmissionRateLimitAction = "run" | "submit" | "read" | "draft_read" | "draft_write";

type RateLimitRule = {
  windowMs: number;
  max: number;
};

type Bucket = {
  count: number;
  resetAt: number;
};

export const SUBMISSION_RATE_LIMITS: Record<SubmissionRateLimitAction, RateLimitRule> = {
  run: { windowMs: 60_000, max: 15 },
  submit: { windowMs: 60_000, max: 6 },
  read: { windowMs: 60_000, max: 120 },
  draft_read: { windowMs: 60_000, max: 120 },
  draft_write: { windowMs: 60_000, max: 60 },
};

const MAX_BUCKETS = 5_000;

export function createSubmissionRateLimiter(
  rules: Record<SubmissionRateLimitAction, RateLimitRule> = SUBMISSION_RATE_LIMITS,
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
    consume(action: SubmissionRateLimitAction, subject: string, nowMs: number = Date.now()) {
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

const globalForSubmissionRateLimit = globalThis as typeof globalThis & {
  submissionRateLimiter?: ReturnType<typeof createSubmissionRateLimiter>;
};

export const submissionRateLimiter =
  globalForSubmissionRateLimit.submissionRateLimiter ??
  (globalForSubmissionRateLimit.submissionRateLimiter = createSubmissionRateLimiter());
