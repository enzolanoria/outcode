-- Phase 1: Shared Supabase Foundation (strictly additive & reversible migration).
-- 1. Adds isolated `browser_practice_check` table (zero foreign keys to competitive tables).
-- 2. Adds `rate_limit` table for Better Auth PostgreSQL-backed rate limiting.
-- 3. Adds SQL CHECK constraints on `submission` preventing browser-evaluated or non-authoritative
--    records from entering `submission` or competitive matches.
--
-- Reversible rollback (run only when rolling back Phase 1):
--   ALTER TABLE "submission" DROP CONSTRAINT IF EXISTS "submission_competitive_authoritative_check";
--   ALTER TABLE "submission" DROP CONSTRAINT IF EXISTS "submission_engine_not_browser_check";
--   DROP TABLE IF EXISTS "browser_practice_check";
--   DROP TABLE IF EXISTS "rate_limit";

-- CreateTable
CREATE TABLE "rate_limit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,

    CONSTRAINT "rate_limit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rate_limit_count_non_negative_check" CHECK ("count" >= 0)
);

-- CreateTable
CREATE TABLE "browser_practice_check" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "language" "Language" NOT NULL,
    "publicPassed" INTEGER NOT NULL,
    "publicTotal" INTEGER NOT NULL,
    "allPublicPassed" BOOLEAN NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "browser_practice_check_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "browser_practice_check_language_check" CHECK (
        "language" IN ('cpp', 'python', 'javascript')
    ),
    CONSTRAINT "browser_practice_check_counts_check" CHECK (
        "publicPassed" >= 0 AND "publicTotal" > 0 AND "publicPassed" <= "publicTotal"
    ),
    CONSTRAINT "browser_practice_check_all_passed_check" CHECK (
        "allPublicPassed" = ("publicPassed" = "publicTotal")
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "rate_limit_key_key" ON "rate_limit"("key");

-- CreateIndex
CREATE UNIQUE INDEX "browser_practice_check_userId_problemId_language_key"
    ON "browser_practice_check"("userId", "problemId", "language");

-- CreateIndex
CREATE INDEX "browser_practice_check_userId_allPublicPassed_idx"
    ON "browser_practice_check"("userId", "allPublicPassed");

-- AddForeignKey
ALTER TABLE "browser_practice_check"
    ADD CONSTRAINT "browser_practice_check_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "player_profile"("userId")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "browser_practice_check"
    ADD CONSTRAINT "browser_practice_check_problemId_fkey"
    FOREIGN KEY ("problemId") REFERENCES "problem"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- Database-level integrity constraints on `submission`:
-- Browser-evaluated practice results must never be stored in `submission`, and competitive
-- match submissions must always be genuine server-authoritative `submit` evaluations.
ALTER TABLE "submission"
    ADD CONSTRAINT "submission_engine_not_browser_check" CHECK (
        COALESCE("evaluationConfig"->>'engineMode', '') <> 'browser'
    ) NOT VALID;

ALTER TABLE "submission"
    ADD CONSTRAINT "submission_competitive_authoritative_check" CHECK (
        "matchId" IS NULL OR (
            COALESCE("evaluationConfig"->>'isSimulated', 'false') <> 'true'
            AND COALESCE("evaluationConfig"->>'engineMode', '') IN ('piston', 'judge0')
        )
    ) NOT VALID;
