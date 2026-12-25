import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PracticeWorkbench } from "@/components/practice/practice-workbench";
import { getPrisma } from "@/lib/db";
import { listAuthorizedDrafts } from "@/lib/execution/drafts";
import { resolveSubmissionExecutionAvailability } from "@/lib/execution/engine";
import { getPublishedProblemBySlug } from "@/lib/execution/problems";
import { listAuthorizedSubmissions } from "@/lib/execution/service";
import { resolveInitialExecutionLanguage } from "@/lib/execution/workbench-state";
import { requireProfile } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const problem = await getPublishedProblemBySlug(getPrisma(), slug);
  return {
    title: problem ? `${problem.title} — Practice | outcode` : "Practice | outcode",
  };
}

export default async function PracticeProblemPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const profile = await requireProfile();
  const { slug } = await params;
  const prisma = getPrisma();

  const problem = await getPublishedProblemBySlug(prisma, slug);
  if (!problem) {
    notFound();
  }

  const [initialSubmissions, draftsResult] = await Promise.all([
    listAuthorizedSubmissions(prisma, profile.userId, {
      problemSlug: problem.slug,
      limit: 20,
    }),
    listAuthorizedDrafts(prisma, profile.userId, {
      problemSlug: problem.slug,
      matchId: null,
    }),
  ]);

  const initialDrafts = draftsResult.status === "ok" ? draftsResult.drafts : [];
  const primaryTrackSlug =
    problem.placements.find((pl) => pl.isPrimary)?.trackSlug ??
    problem.placements[0]?.trackSlug ??
    null;

  const availability = resolveSubmissionExecutionAvailability();
  const executionAvailability = availability.enabled
    ? {
        enabled: true,
        mode: availability.mode,
        isSimulated: availability.isSimulated,
        message: availability.isSimulated
          ? "Mock execution active for local development."
          : "Isolated local sandbox active.",
      }
    : {
        enabled: false,
        mode: "disabled" as const,
        isSimulated: false,
        message: availability.message,
      };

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
        executionAvailability={executionAvailability}
      />
    </main>
  );
}
