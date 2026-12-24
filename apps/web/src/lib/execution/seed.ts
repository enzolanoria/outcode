import type { PrismaClient } from "../../generated/prisma/client";
import { starterCodeSchema } from "../../config/execution";
import { CURATED_PROBLEMS, type CuratedProblemDefinition } from "./problem-bank";

export type SeedProblemsResult = {
  problemsCreated: number;
  revisionsCreated: number;
  testCasesCreated: number;
  problemsSkipped: number;
};

/**
 * Idempotently seeds curated problems and their initial published revision.
 * Existing problems, revisions, test cases, drafts, and submissions are never overwritten or deleted.
 */
export async function seedCuratedProblems(
  prisma: PrismaClient,
  definitions: readonly CuratedProblemDefinition[] = CURATED_PROBLEMS,
): Promise<SeedProblemsResult> {
  const result: SeedProblemsResult = {
    problemsCreated: 0,
    revisionsCreated: 0,
    testCasesCreated: 0,
    problemsSkipped: 0,
  };

  for (const def of definitions) {
    const validatedStarter = starterCodeSchema.parse(def.starterCode);

    await prisma.$transaction(async (tx) => {
      let problem = await tx.problem.findUnique({
        where: { slug: def.slug },
        select: { id: true, activeRevisionId: true },
      });

      if (!problem) {
        problem = await tx.problem.create({
          data: {
            slug: def.slug,
            title: def.title,
            difficulty: def.difficulty,
            isPublished: true,
          },
          select: { id: true, activeRevisionId: true },
        });
        result.problemsCreated += 1;
      }

      const existingRevision = await tx.problemRevision.findUnique({
        where: {
          problemId_version: {
            problemId: problem.id,
            version: def.version,
          },
        },
        select: { id: true },
      });

      if (existingRevision) {
        if (!problem.activeRevisionId) {
          await tx.problem.update({
            where: { id: problem.id },
            data: { activeRevisionId: existingRevision.id, isPublished: true },
          });
        }
        result.problemsSkipped += 1;
        return;
      }

      const revision = await tx.problemRevision.create({
        data: {
          problemId: problem.id,
          version: def.version,
          statementMd: def.statementMd,
          constraintsMd: def.constraintsMd,
          starterCode: validatedStarter,
          baseTimeLimitMs: def.baseTimeLimitMs,
          baseMemoryLimitKb: def.baseMemoryLimitKb,
        },
        select: { id: true },
      });
      result.revisionsCreated += 1;

      await tx.problemTestCase.createMany({
        data: def.testCases.map((tc, index) => ({
          problemRevisionId: revision.id,
          orderIndex: index,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          isHidden: tc.isHidden,
        })),
      });
      result.testCasesCreated += def.testCases.length;

      if (!problem.activeRevisionId) {
        await tx.problem.update({
          where: { id: problem.id },
          data: { activeRevisionId: revision.id, isPublished: true },
        });
      }
    });
  }

  return result;
}
