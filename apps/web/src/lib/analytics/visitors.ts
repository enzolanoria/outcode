import "server-only";
import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { getPrisma } from "@/lib/db";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  VISITOR_SESSION_TTL_MS,
  enumerateIsoDates,
  formatDateInTimeZone,
  resolveAnalyticsEnvironment,
  resolveAnalyticsTimeZone,
  resolveDateRangeQuery,
  shiftIsoDate,
  type AnalyticsEnvironment,
  type AnalyticsRangeOption,
} from "@/lib/analytics/config";

export const visitorSessionPayloadSchema = z.object({
  sessionId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{16,64}$/, "Invalid anonymous session identifier."),
  path: z.literal("/"),
});

export type RateLimitScope = "visit_post" | "visit_global_new" | "visit_read" | "admin_read";

const RATE_LIMIT_RULES: Record<RateLimitScope, { max: number; windowMs: number }> = {
  visit_post: { max: 20, windowMs: 10 * 60 * 1000 },
  visit_global_new: { max: 150, windowMs: 60 * 1000 },
  visit_read: { max: 60, windowMs: 60 * 1000 },
  admin_read: { max: 60, windowMs: 60 * 1000 },
};

const PRUNE_BATCH_SIZE = 100;
const MAX_LOCAL_BUCKETS = 1_500;

type LocalBucket = { count: number; resetAt: number };
const localPreFilterBuckets = new Map<string, LocalBucket>();

export function resetAnalyticsLocalRateLimitCache() {
  localPreFilterBuckets.clear();
}

export function hashVisitorSessionToken(
  environment: AnalyticsEnvironment,
  sessionId: string,
): string {
  return createHash("sha256").update(`outcode-visit-v1:${environment}:${sessionId}`).digest("hex");
}

export function buildEphemeralRateLimitBucketKey(params: {
  scope: RateLimitScope;
  environment: AnalyticsEnvironment;
  clientKey: string;
  windowId: number;
  secret: string;
}): string {
  return createHmac("sha256", params.secret)
    .update(`${params.scope}:${params.environment}:${params.windowId}:${params.clientKey}`)
    .digest("hex");
}

function resolveRateLimitSecret(env: Record<string, string | undefined> = process.env): string {
  return (
    env.VISITOR_ANALYTICS_SALT?.trim() ||
    env.BETTER_AUTH_SECRET?.trim() ||
    "outcode-local-ephemeral-analytics-salt"
  );
}

function checkLocalPreFilter(
  bucketKey: string,
  max: number,
  windowEndsAtMs: number,
  nowMs: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const existing = localPreFilterBuckets.get(bucketKey);
  if (existing && existing.resetAt > nowMs) {
    if (existing.count >= max) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
      };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (localPreFilterBuckets.size >= MAX_LOCAL_BUCKETS) {
    for (const [key, entry] of localPreFilterBuckets) {
      if (entry.resetAt <= nowMs) localPreFilterBuckets.delete(key);
    }
    if (localPreFilterBuckets.size >= MAX_LOCAL_BUCKETS) {
      const oldest = localPreFilterBuckets.keys().next().value;
      if (oldest) localPreFilterBuckets.delete(oldest);
    }
  }

  localPreFilterBuckets.set(bucketKey, { count: 1, resetAt: windowEndsAtMs });
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Serverless-compatible fixed-window rate limiter backed by PostgreSQL with an
 * in-memory fast pre-filter. Window-scoped HMAC bucket keys expire automatically
 * and never persist raw IP addresses.
 */
export async function consumeServerlessRateLimit(
  prisma: PrismaClient,
  params: {
    scope: RateLimitScope;
    environment: AnalyticsEnvironment;
    clientKey: string;
    now?: Date;
    secret?: string;
    maxOverride?: number;
    windowMsOverride?: number;
  },
): Promise<{ allowed: true; count: number } | { allowed: false; retryAfterSeconds: number }> {
  const rule = RATE_LIMIT_RULES[params.scope];
  const max = params.maxOverride ?? rule.max;
  const windowMs = params.windowMsOverride ?? rule.windowMs;
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const windowId = Math.floor(nowMs / windowMs);
  const windowEndsAt = new Date((windowId + 1) * windowMs);
  const secret = params.secret ?? resolveRateLimitSecret();

  const bucketKey = buildEphemeralRateLimitBucketKey({
    scope: params.scope,
    environment: params.environment,
    clientKey: params.clientKey,
    windowId,
    secret,
  });

  const localCheck = checkLocalPreFilter(bucketKey, max, windowEndsAt.getTime(), nowMs);
  if (!localCheck.allowed) {
    return { allowed: false, retryAfterSeconds: localCheck.retryAfterSeconds };
  }

  const rows = await prisma.$queryRaw<Array<{ count: number; windowEndsAt: Date }>>`
    INSERT INTO "visitor_rate_limit" ("bucketKey", "count", "windowEndsAt")
    VALUES (${bucketKey}, 1, ${windowEndsAt})
    ON CONFLICT ("bucketKey") DO UPDATE
    SET "count" = CASE
          WHEN "visitor_rate_limit"."windowEndsAt" <= ${now} THEN 1
          ELSE "visitor_rate_limit"."count" + 1
        END,
        "windowEndsAt" = CASE
          WHEN "visitor_rate_limit"."windowEndsAt" <= ${now} THEN ${windowEndsAt}
          ELSE "visitor_rate_limit"."windowEndsAt"
        END
    RETURNING "count", "windowEndsAt"
  `;

  const row = rows[0];
  const count = row ? Number(row.count) : 1;
  const endsAtMs = row ? new Date(row.windowEndsAt).getTime() : windowEndsAt.getTime();

  if (count > max) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((endsAtMs - nowMs) / 1000)),
    };
  }

  return { allowed: true, count };
}

/**
 * Deletes expired anonymous deduplication and ephemeral rate-limit records in
 * bounded batches while preserving cumulative counters and daily aggregates forever.
 */
export async function pruneExpiredVisitorRecords(
  prisma: PrismaClient,
  now: Date = new Date(),
  batchSize: number = PRUNE_BATCH_SIZE,
): Promise<{ prunedSessions: number; prunedRateLimits: number }> {
  const [prunedSessions, prunedRateLimits] = await Promise.all([
    prisma.$executeRaw`
      DELETE FROM "visitor_session"
      WHERE ("environment", "tokenHash") IN (
        SELECT "environment", "tokenHash"
        FROM "visitor_session"
        WHERE "expiresAt" <= ${now}
        ORDER BY "expiresAt" ASC
        LIMIT ${batchSize}
      )
    `,
    prisma.$executeRaw`
      DELETE FROM "visitor_rate_limit"
      WHERE "bucketKey" IN (
        SELECT "bucketKey"
        FROM "visitor_rate_limit"
        WHERE "windowEndsAt" <= ${now}
        ORDER BY "windowEndsAt" ASC
        LIMIT ${batchSize}
      )
    `,
  ]);

  return {
    prunedSessions: Number(prunedSessions),
    prunedRateLimits: Number(prunedRateLimits),
  };
}

export async function getLandingVisitCount(
  prisma: PrismaClient,
  environment: AnalyticsEnvironment = resolveAnalyticsEnvironment(),
): Promise<number> {
  const row = await prisma.visitorCounter.findUnique({
    where: { environment },
    select: { totalVisits: true },
  });
  return row ? Number(row.totalVisits) : 0;
}

/**
 * Safe Server Component read that never throws or blocks page rendering when
 * the database is unavailable or a migration has not yet been applied.
 */
export async function getLandingVisitCountSafe(
  environment: AnalyticsEnvironment = resolveAnalyticsEnvironment(),
): Promise<number | null> {
  try {
    return await getLandingVisitCount(getPrisma(), environment);
  } catch {
    return null;
  }
}

export type RecordVisitResult =
  | { status: "ok"; counted: boolean; totalVisits: number }
  | { status: "rate_limited"; retryAfterSeconds: number };

/**
 * Atomically records at most one landing-page visit per anonymous browser-tab
 * session hash, updating both cumulative counter and daily aggregate in a single
 * PostgreSQL transaction.
 */
export async function recordLandingVisit(
  prisma: PrismaClient,
  params: {
    sessionId: string;
    environment?: AnalyticsEnvironment;
    timeZone?: string;
    now?: Date;
    clientKey: string;
    rateLimitSecret?: string;
    skipRateLimit?: boolean;
  },
): Promise<RecordVisitResult> {
  const environment = params.environment ?? resolveAnalyticsEnvironment();
  const timeZone = params.timeZone ?? resolveAnalyticsTimeZone();
  const now = params.now ?? new Date();

  if (!params.skipRateLimit) {
    const clientLimit = await consumeServerlessRateLimit(prisma, {
      scope: "visit_post",
      environment,
      clientKey: params.clientKey,
      now,
      secret: params.rateLimitSecret,
    });
    if (!clientLimit.allowed) {
      return { status: "rate_limited", retryAfterSeconds: clientLimit.retryAfterSeconds };
    }
  }

  const tokenHash = hashVisitorSessionToken(environment, params.sessionId);
  const dayDate = formatDateInTimeZone(now, timeZone);
  const expiresAt = new Date(now.getTime() + VISITOR_SESSION_TTL_MS);

  // Check global new-visit burst cap before creating a fresh session increment.
  const existingSession = await prisma.visitorSession.findUnique({
    where: { environment_tokenHash: { environment, tokenHash } },
    select: { tokenHash: true },
  });

  if (existingSession) {
    const totalVisits = await getLandingVisitCount(prisma, environment);
    return { status: "ok", counted: false, totalVisits };
  }

  if (!params.skipRateLimit) {
    const globalLimit = await consumeServerlessRateLimit(prisma, {
      scope: "visit_global_new",
      environment,
      clientKey: "global",
      now,
      secret: params.rateLimitSecret,
    });
    if (!globalLimit.allowed) {
      return { status: "rate_limited", retryAfterSeconds: globalLimit.retryAfterSeconds };
    }
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const inserted = await tx.$queryRaw<Array<{ tokenHash: string }>>`
      INSERT INTO "visitor_session" ("environment", "tokenHash", "dayDate", "createdAt", "expiresAt")
      VALUES (${environment}, ${tokenHash}, ${dayDate}, ${now}, ${expiresAt})
      ON CONFLICT ("environment", "tokenHash") DO NOTHING
      RETURNING "tokenHash"
    `;

    if (inserted.length === 0) {
      const counter = await tx.visitorCounter.findUnique({
        where: { environment },
        select: { totalVisits: true },
      });
      return {
        counted: false,
        totalVisits: counter ? Number(counter.totalVisits) : 0,
      };
    }

    const updatedCounter = await tx.$queryRaw<Array<{ totalVisits: bigint }>>`
      INSERT INTO "visitor_counter" ("environment", "totalVisits", "updatedAt")
      VALUES (${environment}, 1, ${now})
      ON CONFLICT ("environment") DO UPDATE
      SET "totalVisits" = "visitor_counter"."totalVisits" + 1,
          "updatedAt" = ${now}
      RETURNING "totalVisits"
    `;

    await tx.$executeRaw`
      INSERT INTO "visitor_daily_stat" ("environment", "dayDate", "visits", "updatedAt")
      VALUES (${environment}, ${dayDate}, 1, ${now})
      ON CONFLICT ("environment", "dayDate") DO UPDATE
      SET "visits" = "visitor_daily_stat"."visits" + 1,
          "updatedAt" = ${now}
    `;

    return {
      counted: true,
      totalVisits: updatedCounter[0] ? Number(updatedCounter[0].totalVisits) : 1,
    };
  });

  // Best-effort bounded cleanup of expired dedupe and rate-limit records.
  try {
    await pruneExpiredVisitorRecords(prisma, now);
  } catch {
    // Never fail a valid visit response due to background housekeeping.
  }

  return { status: "ok", counted: txResult.counted, totalVisits: txResult.totalVisits };
}

export type DailyVisitPoint = {
  date: string;
  visits: number;
};

export type OwnerAnalyticsReport = {
  environment: AnalyticsEnvironment;
  timeZone: string;
  today: string;
  range: AnalyticsRangeOption;
  from: string;
  to: string;
  dayCount: number;
  totalVisits: number;
  visitsToday: number;
  visitsLast7Days: number;
  visitsLast30Days: number;
  rangeTotalVisits: number;
  averageDailyVisits: number;
  highestTrafficDay: DailyVisitPoint | null;
  dailySeries: DailyVisitPoint[];
  recentBreakdown: DailyVisitPoint[];
};

export type OwnerAnalyticsReportResult =
  { status: "ok"; report: OwnerAnalyticsReport } | { status: "invalid"; error: string };

export async function getOwnerAnalyticsReport(
  prisma: PrismaClient,
  params: {
    environment?: AnalyticsEnvironment;
    timeZone?: string;
    range?: string | null;
    from?: string | null;
    to?: string | null;
    now?: Date;
  } = {},
): Promise<OwnerAnalyticsReportResult> {
  const environment = params.environment ?? resolveAnalyticsEnvironment();
  const timeZone = params.timeZone ?? resolveAnalyticsTimeZone();
  const now = params.now ?? new Date();
  const today = formatDateInTimeZone(now, timeZone);

  const resolvedRange = resolveDateRangeQuery({
    range: params.range,
    from: params.from,
    to: params.to,
    today,
  });

  if (!resolvedRange.ok) {
    return { status: "invalid", error: resolvedRange.error };
  }

  const last7Start = shiftIsoDate(today, -6);
  const last30Start = shiftIsoDate(today, -29);
  const minQueryDate = resolvedRange.from < last30Start ? resolvedRange.from : last30Start;
  const maxQueryDate = resolvedRange.to > today ? resolvedRange.to : today;

  const [counter, dailyRows] = await Promise.all([
    prisma.visitorCounter.findUnique({
      where: { environment },
      select: { totalVisits: true },
    }),
    prisma.visitorDailyStat.findMany({
      where: {
        environment,
        dayDate: { gte: minQueryDate, lte: maxQueryDate },
      },
      select: { dayDate: true, visits: true },
      orderBy: { dayDate: "asc" },
    }),
  ]);

  const countsByDate = new Map<string, number>();
  for (const row of dailyRows) {
    countsByDate.set(row.dayDate, row.visits);
  }

  const totalVisits = counter ? Number(counter.totalVisits) : 0;
  const visitsToday = countsByDate.get(today) ?? 0;

  let visitsLast7Days = 0;
  let visitsLast30Days = 0;
  for (const [day, count] of countsByDate) {
    if (day >= last7Start && day <= today) visitsLast7Days += count;
    if (day >= last30Start && day <= today) visitsLast30Days += count;
  }

  const rangeDates = enumerateIsoDates(resolvedRange.from, resolvedRange.to);
  let rangeTotalVisits = 0;
  let highestTrafficDay: DailyVisitPoint | null = null;

  const dailySeries: DailyVisitPoint[] = rangeDates.map((date) => {
    const visits = countsByDate.get(date) ?? 0;
    rangeTotalVisits += visits;
    if (visits > 0 && (!highestTrafficDay || visits > highestTrafficDay.visits)) {
      highestTrafficDay = { date, visits };
    } else if (
      visits > 0 &&
      highestTrafficDay &&
      visits === highestTrafficDay.visits &&
      date > highestTrafficDay.date
    ) {
      highestTrafficDay = { date, visits };
    }
    return { date, visits };
  });

  const averageDailyVisits =
    dailySeries.length > 0 ? Math.round((rangeTotalVisits / dailySeries.length) * 10) / 10 : 0;

  return {
    status: "ok",
    report: {
      environment,
      timeZone,
      today,
      range: resolvedRange.range,
      from: resolvedRange.from,
      to: resolvedRange.to,
      dayCount: dailySeries.length,
      totalVisits,
      visitsToday,
      visitsLast7Days,
      visitsLast30Days,
      rangeTotalVisits,
      averageDailyVisits,
      highestTrafficDay,
      dailySeries,
      recentBreakdown: [...dailySeries].reverse(),
    },
  };
}
