import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  EXECUTION_LANGUAGES,
  starterCodeSchema,
  type ExecutionLanguage,
  type PracticeCompletionStatus,
  type PracticeCurriculumModule,
  type PracticeLearningTrack,
  type PracticeLibraryPayload,
  type PracticeProblemLibraryItem,
  type ProblemPrerequisiteRef,
  type ProblemPublicDetail,
  type ProblemPublicSummary,
  type ProblemTopicRef,
  type ProblemTrackPlacementRef,
  type TrackStatus,
} from "@/config/execution";
import { computeRecommendedNextSlugs } from "./workbench-state";

function isSimulatedEvaluationConfig(evaluationConfig: Prisma.JsonValue): boolean {
  if (
    evaluationConfig &&
    typeof evaluationConfig === "object" &&
    !Array.isArray(evaluationConfig)
  ) {
    const obj = evaluationConfig as Record<string, unknown>;
    return obj.isSimulated === true || obj.engineMode === "mock";
  }
  return false;
}

function normalizeSupportedLanguages(raw: readonly string[]): ExecutionLanguage[] {
  const valid = raw.filter((lang): lang is ExecutionLanguage =>
    (EXECUTION_LANGUAGES as readonly string[]).includes(lang),
  );
  return valid.length > 0 ? valid : [...EXECUTION_LANGUAGES];
}

const PROBLEM_METADATA_SELECT = {
  id: true,
  slug: true,
  title: true,
  difficulty: true,
  supportedLanguages: true,
  learningObjectives: true,
  conceptPracticeNote: true,
  topics: {
    orderBy: [{ topic: { orderIndex: "asc" as const } }, { topic: { name: "asc" as const } }],
    select: {
      topic: {
        select: { slug: true, name: true },
      },
    },
  },
  trackPlacements: {
    orderBy: [
      { isPrimary: "desc" as const },
      { track: { orderIndex: "asc" as const } },
      { module: { orderIndex: "asc" as const } },
      { orderIndex: "asc" as const },
    ],
    select: {
      orderIndex: true,
      isPrimary: true,
      track: {
        select: { slug: true, code: true, title: true },
      },
      module: {
        select: { slug: true, title: true },
      },
    },
  },
  prerequisites: {
    orderBy: { prerequisite: { title: "asc" as const } },
    select: {
      prerequisite: {
        select: { slug: true, title: true, difficulty: true, isPublished: true },
      },
    },
  },
} satisfies Prisma.ProblemSelect;

function mapProblemMetadata(row: {
  supportedLanguages: string[];
  learningObjectives: string[];
  conceptPracticeNote: string | null;
  topics: Array<{ topic: { slug: string; name: string } }>;
  trackPlacements: Array<{
    orderIndex: number;
    isPrimary: boolean;
    track: { slug: string; code: string; title: string };
    module: { slug: string; title: string };
  }>;
  prerequisites: Array<{
    prerequisite: { slug: string; title: string; difficulty: string; isPublished: boolean };
  }>;
}) {
  const topics: ProblemTopicRef[] = row.topics.map((t) => ({
    slug: t.topic.slug,
    name: t.topic.name,
  }));
  const concepts = topics.length > 0 ? topics.map((t) => t.name) : ["Algorithms"];
  const placements: ProblemTrackPlacementRef[] = row.trackPlacements.map((p) => ({
    trackSlug: p.track.slug,
    trackCode: p.track.code,
    trackTitle: p.track.title,
    moduleSlug: p.module.slug,
    moduleTitle: p.module.title,
    orderIndex: p.orderIndex,
    isPrimary: p.isPrimary,
  }));
  const prerequisites: ProblemPrerequisiteRef[] = row.prerequisites
    .filter((pr) => pr.prerequisite.isPublished)
    .map((pr) => ({
      slug: pr.prerequisite.slug,
      title: pr.prerequisite.title,
      difficulty: pr.prerequisite.difficulty as ProblemPrerequisiteRef["difficulty"],
    }));

  return {
    topics,
    concepts,
    supportedLanguages: normalizeSupportedLanguages(row.supportedLanguages),
    learningObjectives: [...row.learningObjectives],
    conceptPracticeNote: row.conceptPracticeNote,
    placements,
    prerequisites,
  };
}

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
      ...PROBLEM_METADATA_SELECT,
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
    const meta = mapProblemMetadata(row);
    summaries.push({
      id: row.id,
      slug: row.slug,
      title: row.title,
      difficulty: row.difficulty,
      ...meta,
      activeVersion: row.activeRevision.version,
      publicTestCount,
      hiddenTestCount,
    });
  }
  return summaries;
}

/**
 * Returns published problems dynamically from PostgreSQL enriched with the viewer's
 * honest completion status. Simulated mock passes are never promoted to genuine "solved".
 */
export async function listPublishedProblemsForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<PracticeProblemLibraryItem[]> {
  const [summaries, userSubmissions] = await Promise.all([
    listPublishedProblems(prisma),
    prisma.submission.findMany({
      where: {
        userId,
        kind: "submit",
      },
      select: {
        problemId: true,
        status: true,
        verdict: true,
        evaluationConfig: true,
      },
    }),
  ]);

  const byProblem = new Map<
    string,
    { count: number; hasGenuineAccepted: boolean; hasSimulatedAccepted: boolean }
  >();

  for (const sub of userSubmissions) {
    let stats = byProblem.get(sub.problemId);
    if (!stats) {
      stats = { count: 0, hasGenuineAccepted: false, hasSimulatedAccepted: false };
      byProblem.set(sub.problemId, stats);
    }
    stats.count += 1;
    if (sub.status === "completed" && sub.verdict === "accepted") {
      if (isSimulatedEvaluationConfig(sub.evaluationConfig)) {
        stats.hasSimulatedAccepted = true;
      } else {
        stats.hasGenuineAccepted = true;
      }
    }
  }

  return summaries.map((summary) => {
    const stats = byProblem.get(summary.id);
    let completionStatus: PracticeCompletionStatus = "unstarted";
    if (stats) {
      if (stats.hasGenuineAccepted) completionStatus = "solved";
      else if (stats.hasSimulatedAccepted) completionStatus = "simulated_accepted";
      else if (stats.count > 0) completionStatus = "attempted";
    }
    return {
      ...summary,
      completionStatus,
      submissionCount: stats?.count ?? 0,
    };
  });
}

/**
 * Loads the complete database-backed practice library (tracks, ordered modules, topics,
 * problems with honest user completion status, and prerequisite-aware recommendations).
 * All problem counts are computed dynamically from PostgreSQL records.
 */
export async function getPracticeLibraryForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<PracticeLibraryPayload> {
  const [problems, trackRows, topicRows] = await Promise.all([
    listPublishedProblemsForUser(prisma, userId),
    prisma.learningTrack.findMany({
      orderBy: { orderIndex: "asc" },
      select: {
        id: true,
        slug: true,
        code: true,
        title: true,
        subtitle: true,
        description: true,
        orderIndex: true,
        status: true,
        targetProblemCount: true,
        curriculumNote: true,
        modules: {
          orderBy: { orderIndex: "asc" },
          select: {
            id: true,
            slug: true,
            title: true,
            description: true,
            orderIndex: true,
            placements: {
              orderBy: { orderIndex: "asc" },
              select: {
                problem: {
                  select: { slug: true, isPublished: true, activeRevisionId: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.topic.findMany({
      orderBy: [{ orderIndex: "asc" }, { name: "asc" }],
      select: { slug: true, name: true },
    }),
  ]);

  const problemBySlug = new Map(problems.map((p) => [p.slug, p]));

  const tracks: PracticeLearningTrack[] = trackRows.map((track) => {
    const trackProblemSet = new Set<string>();
    const modules: PracticeCurriculumModule[] = track.modules.map((mod) => {
      const slugs: string[] = [];
      let solvedCount = 0;
      let simulatedCount = 0;
      let attemptedCount = 0;

      for (const placement of mod.placements) {
        const slug = placement.problem.slug;
        const item = problemBySlug.get(slug);
        if (!item) continue;
        slugs.push(slug);
        trackProblemSet.add(slug);
        if (item.completionStatus === "solved") solvedCount += 1;
        else if (item.completionStatus === "simulated_accepted") simulatedCount += 1;
        else if (item.completionStatus === "attempted") attemptedCount += 1;
      }

      return {
        id: mod.id,
        slug: mod.slug,
        title: mod.title,
        description: mod.description,
        orderIndex: mod.orderIndex,
        problemSlugs: slugs,
        totalProblems: slugs.length,
        solvedCount,
        simulatedCount,
        attemptedCount,
      };
    });

    let trackSolved = 0;
    let trackSimulated = 0;
    let trackAttempted = 0;
    for (const slug of trackProblemSet) {
      const item = problemBySlug.get(slug);
      if (!item) continue;
      if (item.completionStatus === "solved") trackSolved += 1;
      else if (item.completionStatus === "simulated_accepted") trackSimulated += 1;
      else if (item.completionStatus === "attempted") trackAttempted += 1;
    }

    return {
      id: track.id,
      slug: track.slug,
      code: track.code,
      title: track.title,
      subtitle: track.subtitle,
      description: track.description,
      orderIndex: track.orderIndex,
      status: track.status as TrackStatus,
      targetProblemCount: track.targetProblemCount,
      curriculumNote: track.curriculumNote,
      modules,
      totalProblems: trackProblemSet.size,
      solvedCount: trackSolved,
      simulatedCount: trackSimulated,
      attemptedCount: trackAttempted,
    };
  });

  const recommendedSlugs = computeRecommendedNextSlugs(problems, tracks, 4);

  return {
    tracks,
    topics: topicRows,
    problems,
    recommendedSlugs,
  };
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
      ...PROBLEM_METADATA_SELECT,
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
  const meta = mapProblemMetadata(problem);

  return {
    id: problem.id,
    slug: problem.slug,
    title: problem.title,
    difficulty: problem.difficulty,
    ...meta,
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
