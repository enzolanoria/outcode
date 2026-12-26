-- Phase 07.5A: Persistent Visitor Analytics & Daily Aggregates (strictly additive migration).
-- Isolates counts by environment (production, preview, development, test), starts all
-- statistics strictly at zero, stores daily calendar-date aggregates for historical charts,
-- enforces bounded anonymous deduplication hashes, and provides serverless-safe rate limiting.

CREATE TABLE "visitor_counter" (
    "environment" TEXT NOT NULL,
    "totalVisits" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visitor_counter_pkey" PRIMARY KEY ("environment"),
    CONSTRAINT "visitor_counter_env_check" CHECK (
        "environment" IN ('production', 'preview', 'development', 'test')
    ),
    CONSTRAINT "visitor_counter_total_non_negative" CHECK ("totalVisits" >= 0)
);

CREATE TABLE "visitor_daily_stat" (
    "environment" TEXT NOT NULL,
    "dayDate" TEXT NOT NULL,
    "visits" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visitor_daily_stat_pkey" PRIMARY KEY ("environment", "dayDate"),
    CONSTRAINT "visitor_daily_stat_env_check" CHECK (
        "environment" IN ('production', 'preview', 'development', 'test')
    ),
    CONSTRAINT "visitor_daily_stat_date_format" CHECK (
        "dayDate" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    ),
    CONSTRAINT "visitor_daily_stat_visits_non_negative" CHECK ("visits" >= 0)
);

CREATE TABLE "visitor_session" (
    "environment" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "dayDate" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visitor_session_pkey" PRIMARY KEY ("environment", "tokenHash"),
    CONSTRAINT "visitor_session_env_check" CHECK (
        "environment" IN ('production', 'preview', 'development', 'test')
    ),
    CONSTRAINT "visitor_session_token_hash_format" CHECK (char_length("tokenHash") = 64),
    CONSTRAINT "visitor_session_date_format" CHECK (
        "dayDate" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    ),
    CONSTRAINT "visitor_session_expiry_after_created" CHECK ("expiresAt" > "createdAt")
);

CREATE TABLE "visitor_rate_limit" (
    "bucketKey" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "windowEndsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visitor_rate_limit_pkey" PRIMARY KEY ("bucketKey"),
    CONSTRAINT "visitor_rate_limit_count_positive" CHECK ("count" >= 1)
);

CREATE INDEX "visitor_daily_stat_environment_dayDate_idx"
    ON "visitor_daily_stat"("environment", "dayDate");
CREATE INDEX "visitor_session_expiresAt_idx" ON "visitor_session"("expiresAt");
CREATE INDEX "visitor_rate_limit_windowEndsAt_idx" ON "visitor_rate_limit"("windowEndsAt");
