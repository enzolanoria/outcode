import "server-only";
import { z } from "zod";
import type { FirstCommitAttempt, PrismaClient } from "@/generated/prisma/client";
import type { FirstCommitResult } from "@/config/first-commit";
import {
  authorizedQuestionsSchema,
  createAuthorizedQuestions,
  publicQuestions,
  SCORE_UNITS_PER_PERCENT,
  scoreAssessment,
  submissionSchema,
} from "./scoring";

const performanceSchema = z.object({
  fundamentals: z.number().int().min(0).max(3),
  output: z.number().int().min(0).max(3),
  bugs: z.number().int().min(0).max(2),
  logic: z.number().int().min(0).max(2),
});

function completedResult(attempt: FirstCommitAttempt): FirstCommitResult | null {
  if (!attempt.completedAt) return null;
  if (
    attempt.scoreUnits === null ||
    !attempt.classification ||
    attempt.classification === "unranked"
  ) {
    throw new Error("Incomplete stored assessment result.");
  }

  return {
    score: attempt.scoreUnits / SCORE_UNITS_PER_PERCENT,
    classification: attempt.classification,
    categoryPerformance: performanceSchema.parse(attempt.categoryPerformance),
    completedAt: attempt.completedAt.toISOString(),
  };
}

export async function getFirstCommitResult(prisma: PrismaClient, userId: string) {
  const attempt = await prisma.firstCommitAttempt.findUnique({ where: { userId } });
  return attempt ? completedResult(attempt) : null;
}

export async function beginAssessment(prisma: PrismaClient, userId: string, language: string) {
  let attempt = await prisma.firstCommitAttempt.findUnique({ where: { userId } });
  if (!attempt) {
    // The unique player key makes simultaneous starts converge on the same stored form.
    await prisma.firstCommitAttempt.createMany({
      data: { userId, questions: createAuthorizedQuestions(language) },
      skipDuplicates: true,
    });
    attempt = await prisma.firstCommitAttempt.findUniqueOrThrow({ where: { userId } });
  }

  const result = completedResult(attempt);
  if (result) return { status: "completed" as const, result };
  return {
    status: "ready" as const,
    attemptId: attempt.id,
    questions: publicQuestions(authorizedQuestionsSchema.parse(attempt.questions)),
  };
}

export async function submitAssessment(prisma: PrismaClient, userId: string, input: unknown) {
  const parsed = submissionSchema.safeParse(input);
  if (!parsed.success) return { status: "invalid" as const };

  return prisma.$transaction(
    async (tx) => {
      const attempt = await tx.firstCommitAttempt.findUnique({ where: { userId } });
      if (!attempt || attempt.id !== parsed.data.attemptId) return { status: "invalid" as const };

      const scored = scoreAssessment(
        authorizedQuestionsSchema.parse(attempt.questions),
        parsed.data.answers,
      );
      if (!scored) return { status: "invalid" as const };

      // A conditional write claims the completion. PostgreSQL rechecks the predicate
      // after a concurrent writer commits, leaving the original result intact.
      const claimed = await tx.firstCommitAttempt.updateMany({
        where: { id: attempt.id, userId, completedAt: null },
        data: { ...scored, completedAt: new Date() },
      });
      if (claimed.count === 1) {
        await tx.playerProfile.update({
          where: { userId },
          data: { skillClassification: scored.classification },
        });
      }

      const saved = await tx.firstCommitAttempt.findUniqueOrThrow({ where: { userId } });
      const result = completedResult(saved);
      if (!result) throw new Error("Assessment completion was not saved.");
      return { status: "completed" as const, result };
    },
    { isolationLevel: "ReadCommitted" },
  );
}
