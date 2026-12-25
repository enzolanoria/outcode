import type { PrismaClient } from "../../generated/prisma/client";
import { starterCodeSchema } from "../../config/execution";
import { CURATED_PROBLEMS, type CuratedProblemDefinition } from "./problem-bank";
import {
  CURRICULUM_TOPICS,
  LEARNING_TRACKS,
  PROBLEM_CURRICULUM_MAPPINGS,
} from "./problems-data/curriculum";

export type SeedProblemsResult = {
  tracksSynced: number;
  modulesSynced: number;
  topicsSynced: number;
  problemsCreated: number;
  revisionsCreated: number;
  testCasesCreated: number;
  problemsSkipped: number;
  placementsSynced: number;
  prerequisitesSynced: number;
};

/**
 * Idempotently seeds learning tracks, modules, topics, curated problems, initial immutable
 * revisions/test cases, and curriculum placements/prerequisites.
 * Existing revisions, test cases, drafts, and submissions are never overwritten or deleted.
 */
export async function seedCuratedProblems(
  prisma: PrismaClient,
  definitions: readonly CuratedProblemDefinition[] = CURATED_PROBLEMS,
): Promise<SeedProblemsResult> {
  const result: SeedProblemsResult = {
    tracksSynced: 0,
    modulesSynced: 0,
    topicsSynced: 0,
    problemsCreated: 0,
    revisionsCreated: 0,
    testCasesCreated: 0,
    problemsSkipped: 0,
    placementsSynced: 0,
    prerequisitesSynced: 0,
  };

  // 1. Idempotently seed learning tracks and their ordered modules.
  const trackIdBySlug = new Map<string, string>();
  const moduleIdByKey = new Map<string, string>();

  for (const trackDef of LEARNING_TRACKS) {
    const track = await prisma.learningTrack.upsert({
      where: { slug: trackDef.slug },
      create: {
        slug: trackDef.slug,
        code: trackDef.code,
        title: trackDef.title,
        subtitle: trackDef.subtitle,
        description: trackDef.description,
        orderIndex: trackDef.orderIndex,
        targetProblemCount: trackDef.targetProblemCount,
        status: trackDef.status,
        curriculumNote: trackDef.curriculumNote,
      },
      update: {
        code: trackDef.code,
        title: trackDef.title,
        subtitle: trackDef.subtitle,
        description: trackDef.description,
        orderIndex: trackDef.orderIndex,
        targetProblemCount: trackDef.targetProblemCount,
        status: trackDef.status,
        curriculumNote: trackDef.curriculumNote,
      },
      select: { id: true },
    });
    trackIdBySlug.set(trackDef.slug, track.id);
    result.tracksSynced += 1;

    const desiredModuleSlugs: string[] = [];
    for (const modDef of trackDef.modules) {
      const mod = await prisma.curriculumModule.upsert({
        where: {
          trackId_slug: {
            trackId: track.id,
            slug: modDef.slug,
          },
        },
        create: {
          trackId: track.id,
          slug: modDef.slug,
          title: modDef.title,
          description: modDef.description,
          orderIndex: modDef.orderIndex,
        },
        update: {
          title: modDef.title,
          description: modDef.description,
          orderIndex: modDef.orderIndex,
        },
        select: { id: true },
      });
      moduleIdByKey.set(`${trackDef.slug}/${modDef.slug}`, mod.id);
      desiredModuleSlugs.push(modDef.slug);
      result.modulesSynced += 1;
    }

    // Reconcile obsolete curriculum modules for this track without touching problems/revisions/submissions.
    await prisma.curriculumModule.deleteMany({
      where: {
        trackId: track.id,
        slug: { notIn: desiredModuleSlugs },
      },
    });
  }

  // 2. Idempotently seed curriculum topics.
  const topicIdBySlug = new Map<string, string>();
  const desiredTopicSlugs: string[] = [];
  for (const topicDef of CURRICULUM_TOPICS) {
    const topic = await prisma.topic.upsert({
      where: { slug: topicDef.slug },
      create: {
        slug: topicDef.slug,
        name: topicDef.name,
        description: topicDef.description,
        orderIndex: topicDef.orderIndex,
      },
      update: {
        name: topicDef.name,
        description: topicDef.description,
        orderIndex: topicDef.orderIndex,
      },
      select: { id: true },
    });
    topicIdBySlug.set(topicDef.slug, topic.id);
    desiredTopicSlugs.push(topicDef.slug);
    result.topicsSynced += 1;
  }

  // 3. Idempotently seed problems and their immutable initial revision + test cases.
  const problemIdBySlug = new Map<string, string>();

  for (const def of definitions) {
    const validatedStarter = starterCodeSchema.parse(def.starterCode);
    for (const lang of def.supportedLanguages) {
      if (!validatedStarter[lang]) {
        throw new Error(`Problem "${def.slug}" is missing starter code for "${lang}".`);
      }
    }

    const problemId = await prisma.$transaction(async (tx) => {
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
            supportedLanguages: [...def.supportedLanguages],
            learningObjectives: [...def.learningObjectives],
            conceptPracticeNote: def.conceptPracticeNote,
          },
          select: { id: true, activeRevisionId: true },
        });
        result.problemsCreated += 1;
      } else {
        // Sync mutable catalog metadata without altering existing immutable ProblemRevision rows.
        await tx.problem.update({
          where: { id: problem.id },
          data: {
            supportedLanguages: [...def.supportedLanguages],
            learningObjectives: [...def.learningObjectives],
            conceptPracticeNote: def.conceptPracticeNote,
          },
        });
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
        return problem.id;
      }

      // Create the new immutable revision (preserving any prior revisions & historical submissions).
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

      // Advance activeRevisionId to the newly seeded latest revision without altering older revisions.
      const currentActive = problem.activeRevisionId
        ? await tx.problemRevision.findUnique({
            where: { id: problem.activeRevisionId },
            select: { version: true },
          })
        : null;
      if (!currentActive || def.version > currentActive.version) {
        await tx.problem.update({
          where: { id: problem.id },
          data: { activeRevisionId: revision.id, isPublished: true },
        });
      }

      return problem.id;
    });

    problemIdBySlug.set(def.slug, problemId);
  }

  // 4. Idempotently seed problem <-> track/module placements, topics, and prerequisites.
  for (const mapping of PROBLEM_CURRICULUM_MAPPINGS) {
    const problemId = problemIdBySlug.get(mapping.slug);
    if (!problemId) continue;

    const desiredModuleIds: string[] = [];
    for (const placement of mapping.placements) {
      const trackId = trackIdBySlug.get(placement.trackSlug);
      const moduleId = moduleIdByKey.get(`${placement.trackSlug}/${placement.moduleSlug}`);
      if (!trackId || !moduleId) {
        throw new Error(
          `Invalid curriculum placement "${placement.trackSlug}/${placement.moduleSlug}" for "${mapping.slug}".`,
        );
      }
      desiredModuleIds.push(moduleId);

      await prisma.problemTrackPlacement.upsert({
        where: {
          problemId_moduleId: {
            problemId,
            moduleId,
          },
        },
        create: {
          problemId,
          trackId,
          moduleId,
          orderIndex: placement.orderIndex,
          isPrimary: placement.isPrimary,
        },
        update: {
          trackId,
          orderIndex: placement.orderIndex,
          isPrimary: placement.isPrimary,
        },
      });
      result.placementsSynced += 1;
    }

    // Reconcile moved/removed placements when a problem is reclassified.
    await prisma.problemTrackPlacement.deleteMany({
      where: {
        problemId,
        moduleId: { notIn: desiredModuleIds },
      },
    });

    const desiredTopicIds: string[] = [];
    for (const topicSlug of mapping.topicSlugs) {
      const topicId = topicIdBySlug.get(topicSlug);
      if (!topicId) {
        throw new Error(`Unknown topic "${topicSlug}" referenced by "${mapping.slug}".`);
      }
      desiredTopicIds.push(topicId);
      await prisma.problemTopic.upsert({
        where: {
          problemId_topicId: {
            problemId,
            topicId,
          },
        },
        create: { problemId, topicId },
        update: {},
      });
    }

    // Reconcile removed topic links when curriculum tags are refined.
    await prisma.problemTopic.deleteMany({
      where: {
        problemId,
        topicId: { notIn: desiredTopicIds },
      },
    });

    const desiredPrereqIds: string[] = [];
    for (const prereqSlug of mapping.prerequisiteSlugs) {
      const prereqId = problemIdBySlug.get(prereqSlug);
      if (!prereqId || prereqId === problemId) continue;
      desiredPrereqIds.push(prereqId);
      await prisma.problemPrerequisite.upsert({
        where: {
          problemId_prerequisiteProblemId: {
            problemId,
            prerequisiteProblemId: prereqId,
          },
        },
        create: {
          problemId,
          prerequisiteProblemId: prereqId,
        },
        update: {},
      });
      result.prerequisitesSynced += 1;
    }

    // Reconcile removed prerequisites when curriculum mappings are revised.
    await prisma.problemPrerequisite.deleteMany({
      where: {
        problemId,
        ...(desiredPrereqIds.length > 0
          ? { prerequisiteProblemId: { notIn: desiredPrereqIds } }
          : {}),
      },
    });
  }

  // Clean up unreferenced retired topics (never touches problems or submissions).
  await prisma.topic.deleteMany({
    where: {
      slug: { notIn: desiredTopicSlugs },
      problems: { none: {} },
    },
  });

  return result;
}
