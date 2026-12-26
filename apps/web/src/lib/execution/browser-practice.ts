import "server-only";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { EXECUTION_LANGUAGES, type ExecutionLanguage } from "@/config/execution";

export const browserPracticeCheckInputSchema = z.strictObject({
  problemSlug: z
    .string()
    .trim()
    .min(1)
    .max(96)
    .regex(/^[a-z0-9-]+$/),
  language: z.enum(EXECUTION_LANGUAGES),
  publicPassed: z.number().int().min(0).max(500),
});

export type BrowserPracticeCheckInput = z.infer<typeof browserPracticeCheckInputSchema>;

export type BrowserPracticeCheckRecord = {
  id: string;
  problemId: string;
  problemSlug: string;
  language: ExecutionLanguage;
  publicPassed: number;
  publicTotal: number;
  allPublicPassed: boolean;
  checkedAt: string;
  updatedAt: string;
};

export type UpsertBrowserPracticeCheckResult =
  | { status: "saved"; check: BrowserPracticeCheckRecord }
  | { status: "not_found" }
  | { status: "unsupported_language"; supportedLanguages: ExecutionLanguage[] }
  | { status: "invalid_counts"; maxPublicTotal: number };

/**
 * Persists a client-side browser public-test practice check strictly inside the isolated
 * `browser_practice_check` table.
 *
 * Security invariants:
 * - Never writes to `submission`, `submission_case_result`, `execution_job`, `match`,
 *   `match_participant`, or any competitive standing table.
 * - Derives `publicTotal` authoritatively from PostgreSQL (`isHidden = false`) rather than
 *   trusting client-supplied totals, and never reads hidden test cases.
 * - Computes `allPublicPassed` server-side from `(publicPassed === publicTotal)`.
 */
export async function upsertBrowserPracticeCheck(
  prisma: PrismaClient,
  userId: string,
  rawInput: unknown,
): Promise<UpsertBrowserPracticeCheckResult> {
  const input = browserPracticeCheckInputSchema.parse(rawInput);

  const problem = await prisma.problem.findFirst({
    where: {
      slug: input.problemSlug,
      isPublished: true,
      activeRevisionId: { not: null },
    },
    select: {
      id: true,
      slug: true,
      supportedLanguages: true,
      activeRevision: {
        select: {
          testCases: {
            where: { isHidden: false },
            select: { id: true },
          },
        },
      },
    },
  });

  if (!problem || !problem.activeRevision) {
    return { status: "not_found" };
  }

  const supportedLanguages = problem.supportedLanguages.filter((lang): lang is ExecutionLanguage =>
    (EXECUTION_LANGUAGES as readonly string[]).includes(lang),
  );
  if (!supportedLanguages.includes(input.language)) {
    return { status: "unsupported_language", supportedLanguages };
  }

  const publicTotal = problem.activeRevision.testCases.length;
  if (publicTotal <= 0 || input.publicPassed > publicTotal) {
    return { status: "invalid_counts", maxPublicTotal: publicTotal };
  }

  const allPublicPassed = input.publicPassed === publicTotal;
  const now = new Date();

  const saved = await prisma.browserPracticeCheck.upsert({
    where: {
      userId_problemId_language: {
        userId,
        problemId: problem.id,
        language: input.language,
      },
    },
    create: {
      userId,
      problemId: problem.id,
      language: input.language,
      publicPassed: input.publicPassed,
      publicTotal,
      allPublicPassed,
      checkedAt: now,
    },
    update: {
      publicPassed: input.publicPassed,
      publicTotal,
      allPublicPassed,
      checkedAt: now,
    },
    select: {
      id: true,
      problemId: true,
      language: true,
      publicPassed: true,
      publicTotal: true,
      allPublicPassed: true,
      checkedAt: true,
      updatedAt: true,
    },
  });

  return {
    status: "saved",
    check: {
      id: saved.id,
      problemId: saved.problemId,
      problemSlug: problem.slug,
      language: saved.language as ExecutionLanguage,
      publicPassed: saved.publicPassed,
      publicTotal: saved.publicTotal,
      allPublicPassed: saved.allPublicPassed,
      checkedAt: saved.checkedAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
    },
  };
}

/**
 * Lists the viewer's own browser-evaluated practice checks strictly from `browser_practice_check`.
 */
export async function listBrowserPracticeChecksForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<BrowserPracticeCheckRecord[]> {
  const rows = await prisma.browserPracticeCheck.findMany({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }],
    select: {
      id: true,
      problemId: true,
      language: true,
      publicPassed: true,
      publicTotal: true,
      allPublicPassed: true,
      checkedAt: true,
      updatedAt: true,
      problem: {
        select: { slug: true },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    problemId: row.problemId,
    problemSlug: row.problem.slug,
    language: row.language as ExecutionLanguage,
    publicPassed: row.publicPassed,
    publicTotal: row.publicTotal,
    allPublicPassed: row.allPublicPassed,
    checkedAt: row.checkedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}
