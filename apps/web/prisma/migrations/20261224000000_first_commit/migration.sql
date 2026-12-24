BEGIN;

CREATE TABLE "first_commit_attempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "answers" JSONB,
    "scoreUnits" INTEGER,
    "categoryPerformance" JSONB,
    "classification" "SkillClassification",
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "first_commit_attempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "first_commit_attempt_completion_check" CHECK (
        ("completedAt" IS NULL AND "answers" IS NULL AND "scoreUnits" IS NULL
            AND "categoryPerformance" IS NULL AND "classification" IS NULL)
        OR
        ("completedAt" IS NOT NULL AND "answers" IS NOT NULL AND "scoreUnits" IS NOT NULL
            AND "scoreUnits" BETWEEN 0 AND 600 AND "categoryPerformance" IS NOT NULL
            AND "classification" IS NOT NULL AND "classification" <> 'unranked')
    )
);

CREATE UNIQUE INDEX "first_commit_attempt_userId_key" ON "first_commit_attempt"("userId");
ALTER TABLE "first_commit_attempt" ADD CONSTRAINT "first_commit_attempt_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "player_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
