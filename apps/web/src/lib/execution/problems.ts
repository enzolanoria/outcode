import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  starterCodeSchema,
  type ProblemPublicDetail,
  type ProblemPublicSummary,
} from "@/config/execution";

/**
 * Returns published problem summaries without ever exposing hidden test case contents.
 */
export async function listPublishedProblems(prisma: PrismaClient): Promise<ProblemPublicSummary[]> {
  const rows = await prisma.problem.findMany({
    where: {
      isPublished: true,
      activeRevisionId: { not: null },
    },
    orderBy: [{ difficulty: "asc" }, { title: "asc" }],
    select: {
      id: true,
      slug: true,
      title: true,
      difficulty: true,
      activeRevision: {
        select: {
          version: true,
          testCases: {
            select: { isHidden: true },
          },
        },
      },
    },
  });

  const summaries: ProblemPublicSummary[] = [];
  for (const row of rows) {
    if (!row.activeRevision) continue;
    let publicTestCount = 0;
    let hiddenTestCount = 0;
    for (const tc of row.activeRevision.testCases) {
      if (tc.isHidden) hiddenTestCount += 1;
      else publicTestCount += 1;
    }
    summaries.push({
      id: row.id,
      slug: row.slug,
      title: row.title,
      difficulty: row.difficulty,
      activeVersion: row.activeRevision.version,
      publicTestCount,
      hiddenTestCount,
    });
  }
  return summaries;
}

/**
 * Returns a single published problem with ONLY public sample test cases and an aggregate
 * hidden test count. Hidden test inputs and expected outputs are filtered out at SQL level.
 */
export async function getPublishedProblemBySlug(
  prisma: PrismaClient,
  slug: string,
): Promise<ProblemPublicDetail | null> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!normalizedSlug || normalizedSlug.length > 80) return null;

  const problem = await prisma.problem.findFirst({
    where: {
      slug: normalizedSlug,
      isPublished: true,
      activeRevisionId: { not: null },
    },
    select: {
      id: true,
      slug: true,
      title: true,
      difficulty: true,
      activeRevision: {
        select: {
          id: true,
          version: true,
          statementMd: true,
          constraintsMd: true,
          starterCode: true,
          baseTimeLimitMs: true,
          baseMemoryLimitKb: true,
          testCases: {
            where: { isHidden: false },
            orderBy: { orderIndex: "asc" },
            select: {
              id: true,
              orderIndex: true,
              input: true,
              expectedOutput: true,
            },
          },
        },
      },
    },
  });

  if (!problem?.activeRevision) return null;

  const hiddenTestCount = await prisma.problemTestCase.count({
    where: {
      problemRevisionId: problem.activeRevision.id,
      isHidden: true,
    },
  });

  const starterCode = starterCodeSchema.parse(problem.activeRevision.starterCode);

  return {
    id: problem.id,
    slug: problem.slug,
    title: problem.title,
    difficulty: problem.difficulty,
    activeRevisionId: problem.activeRevision.id,
    activeVersion: problem.activeRevision.version,
    statementMd: problem.activeRevision.statementMd,
    constraintsMd: problem.activeRevision.constraintsMd,
    starterCode,
    baseTimeLimitMs: problem.activeRevision.baseTimeLimitMs,
    baseMemoryLimitKb: problem.activeRevision.baseMemoryLimitKb,
    publicTestCount: problem.activeRevision.testCases.length,
    hiddenTestCount,
    publicTestCases: problem.activeRevision.testCases,
  };
}
