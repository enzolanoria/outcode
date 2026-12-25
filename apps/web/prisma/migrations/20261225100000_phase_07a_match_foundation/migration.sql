-- Phase 07A: Competitive Match Foundation (strictly additive migration).
-- Adds Match, MatchParticipant, MatchProblem, and links Submission.matchId cleanly
-- without modifying or dropping any existing Phase 01-06 tables or records.

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('countdown', 'active', 'finalizing', 'completed', 'cancelled', 'failed');

-- CreateEnum
CREATE TYPE "MatchParticipantStatus" AS ENUM ('active', 'forfeited');

-- CreateTable
CREATE TABLE "match" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "mode" "GameMode" NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'countdown',
    "version" INTEGER NOT NULL DEFAULT 1,
    "rulesSnapshot" JSONB NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "countdownEndsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "finalizationGraceEndsAt" TIMESTAMP(3) NOT NULL,
    "finalizingAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "match_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "match_version_positive_check" CHECK ("version" >= 1),
    CONSTRAINT "match_timeline_order_check" CHECK (
        "countdownEndsAt" > "startedAt"
        AND "endsAt" > "countdownEndsAt"
        AND "finalizationGraceEndsAt" >= "endsAt"
    ),
    CONSTRAINT "match_terminal_ended_at_check" CHECK (
        ("status" IN ('completed', 'cancelled', 'failed') AND "endedAt" IS NOT NULL)
        OR ("status" IN ('countdown', 'active', 'finalizing') AND "endedAt" IS NULL)
    ),
    CONSTRAINT "match_end_reason_length_check" CHECK (
        "endReason" IS NULL OR char_length("endReason") <= 128
    )
);

-- CreateTable
CREATE TABLE "match_participant" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isHost" BOOLEAN NOT NULL DEFAULT false,
    "joinedOrder" INTEGER NOT NULL,
    "status" "MatchParticipantStatus" NOT NULL DEFAULT 'active',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "match_participant_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "match_participant_joined_order_check" CHECK ("joinedOrder" >= 0),
    CONSTRAINT "match_participant_forfeit_left_at_check" CHECK (
        ("status" = 'forfeited' AND "leftAt" IS NOT NULL)
        OR ("status" = 'active' AND "leftAt" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "match_problem" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "slotIndex" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "difficulty" "ProblemDifficulty" NOT NULL,
    "problemId" TEXT NOT NULL,
    "problemRevisionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_problem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "match_problem_slot_index_check" CHECK ("slotIndex" >= 0),
    CONSTRAINT "match_problem_label_length_check" CHECK (char_length("label") BETWEEN 1 AND 8)
);

-- CreateIndex
CREATE INDEX "match_roomId_createdAt_idx" ON "match"("roomId", "createdAt");

-- CreateIndex
CREATE INDEX "match_status_endsAt_idx" ON "match"("status", "endsAt");

-- Partial unique index: at most one non-terminal competitive match per room at any time.
CREATE UNIQUE INDEX "match_one_active_per_room_idx"
    ON "match"("roomId")
    WHERE "status" IN ('countdown', 'active', 'finalizing');

-- CreateIndex
CREATE UNIQUE INDEX "match_participant_matchId_userId_key" ON "match_participant"("matchId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "match_participant_matchId_joinedOrder_key" ON "match_participant"("matchId", "joinedOrder");

-- CreateIndex
CREATE INDEX "match_participant_userId_matchId_idx" ON "match_participant"("userId", "matchId");

-- CreateIndex
CREATE INDEX "match_participant_matchId_status_idx" ON "match_participant"("matchId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "match_problem_matchId_slotIndex_key" ON "match_problem"("matchId", "slotIndex");

-- CreateIndex
CREATE UNIQUE INDEX "match_problem_matchId_label_key" ON "match_problem"("matchId", "label");

-- CreateIndex
CREATE UNIQUE INDEX "match_problem_matchId_problemId_key" ON "match_problem"("matchId", "problemId");

-- CreateIndex
CREATE INDEX "match_problem_matchId_slotIndex_idx" ON "match_problem"("matchId", "slotIndex");

-- CreateIndex
CREATE INDEX "submission_matchId_status_createdAt_idx" ON "submission"("matchId", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "match"
    ADD CONSTRAINT "match_roomId_fkey"
    FOREIGN KEY ("roomId") REFERENCES "room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_participant"
    ADD CONSTRAINT "match_participant_matchId_fkey"
    FOREIGN KEY ("matchId") REFERENCES "match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_participant"
    ADD CONSTRAINT "match_participant_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "player_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_problem"
    ADD CONSTRAINT "match_problem_matchId_fkey"
    FOREIGN KEY ("matchId") REFERENCES "match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_problem"
    ADD CONSTRAINT "match_problem_problemId_fkey"
    FOREIGN KEY ("problemId") REFERENCES "problem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Composite FK guarantees MatchProblem.problemRevisionId belongs strictly to MatchProblem.problemId.
ALTER TABLE "match_problem"
    ADD CONSTRAINT "match_problem_problemRevisionId_problemId_fkey"
    FOREIGN KEY ("problemRevisionId", "problemId") REFERENCES "problem_revision"("id", "problemId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey (additive nullable link on existing Submission table)
ALTER TABLE "submission"
    ADD CONSTRAINT "submission_matchId_fkey"
    FOREIGN KEY ("matchId") REFERENCES "match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
