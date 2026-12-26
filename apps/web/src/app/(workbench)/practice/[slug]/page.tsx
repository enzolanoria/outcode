import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PracticeWorkbench } from "@/components/practice/practice-workbench";
import { getPrisma } from "@/lib/db";
import { listAuthorizedDrafts } from "@/lib/execution/drafts";
import { practiceAvailability } from "@/lib/execution/practice-availability";
import { getPublishedProblemBySlug } from "@/lib/execution/problems";
import { listAuthorizedSubmissions } from "@/lib/execution/service";
import { resolveInitialExecutionLanguage } from "@/lib/execution/workbench-state";
import { requireProfile } from "@/lib/session";

export const dynamic = "force-dynamic";

const loadProblem = cache((slug: string) => getPublishedProblemBySlug(getPrisma(), slug));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const problem = await loadProblem(slug);
  return {
    title: problem ? `${problem.title} — Practice | outcode` : "Practice | outcode",
  };
}

export default async function PracticeProblemPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const prisma = getPrisma();
  const [profile, problem] = await Promise.all([requireProfile(), loadProblem(slug)]);

  if (!problem) {
    notFound();
  }

  const executionAvailability = practiceAvailability();
  const browser = executionAvailability.mode === "browser";
  const [initialSubmissions, draftsResult, initialChecks] = await Promise.all([
    browser
      ? []
      : listAuthorizedSubmissions(prisma, profile.userId, {
          problemSlug: problem.slug,
          limit: 20,
        }),
    listAuthorizedDrafts(
      prisma,
      profile.userId,
      {
        problemSlug: problem.slug,
        matchId: null,
      },
      { id: problem.id, slug: problem.slug },
    ),
    browser
      ? prisma.browserPracticeCheck.findMany({
          where: { userId: profile.userId, problemId: problem.id },
          select: { language: true, publicPassed: true, publicTotal: true },
        })
      : [],
  ]);

  const initialDrafts = draftsResult.status === "ok" ? draftsResult.drafts : [];
  const primaryTrackSlug =
    problem.placements.find((pl) => pl.isPrimary)?.trackSlug ??
    problem.placements[0]?.trackSlug ??
    null;

  return (
    <main id="main" className="practice-workbench-page">
      <PracticeWorkbench
        userId={profile.userId}
        problem={problem}
        initialLanguage={resolveInitialExecutionLanguage(
          profile.language,
          problem.supportedLanguages,
          primaryTrackSlug,
        )}
        initialDrafts={initialDrafts}
        initialSubmissions={initialSubmissions}
        initialChecks={initialChecks}
        executionAvailability={executionAvailability}
      />
    </main>
  );
}
