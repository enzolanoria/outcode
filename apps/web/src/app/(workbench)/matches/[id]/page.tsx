import type { Metadata } from "next";
import { MatchArena } from "@/components/matches/match-arena";
import { ButtonLink, Eyebrow } from "@/components/ui/primitives";
import type { CodeDraftSnapshot } from "@/config/execution";
import { isMultiplayerEnabled } from "@/config/deployment";
import { getPrisma } from "@/lib/db";
import { listAuthorizedDrafts } from "@/lib/execution/drafts";
import { resolveCompetitiveExecutionAvailability } from "@/lib/execution/engine";
import { listAuthorizedSubmissions } from "@/lib/execution/service";
import { resolveInitialExecutionLanguage } from "@/lib/execution/workbench-state";
import { getAuthorizedMatchSnapshot } from "@/lib/matches/service";
import { requireProfile } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Match Arena | outcode",
};

export default async function MatchArenaPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await requireProfile();
  if (!isMultiplayerEnabled()) {
    return (
      <main id="main" className="arena-results-shell">
        <section className="arena-results-card" aria-labelledby="match-lan-heading">
          <Eyebrow>LAN Multiplayer</Eyebrow>
          <h1 id="match-lan-heading">Competitive matches run on the local LAN host</h1>
          <p className="arena-results-subtitle">
            Outcode Online Practice does not host live competitive matches. Connect to the local LAN
            host over HTTPS using a one-time LAN code to compete.
          </p>
          <div className="arena-results-actions">
            <ButtonLink href="/lan-connect">Generate LAN code</ButtonLink>
            <ButtonLink href="/dashboard" variant="secondary">
              Dashboard
            </ButtonLink>
          </div>
        </section>
      </main>
    );
  }
  const { id } = await params;
  const prisma = getPrisma();

  const result = await getAuthorizedMatchSnapshot(prisma, profile.userId, id);

  if (result.status !== "ok") {
    const title =
      result.status === "forbidden" ? "You are not a participant in this match" : "Match not found";
    const description =
      result.status === "forbidden"
        ? "Only authenticated participants who joined this room before the match started can open the arena."
        : "This match does not exist or its link is invalid.";

    return (
      <main id="main" className="arena-results-shell">
        <section className="arena-results-card" aria-labelledby="match-access-heading">
          <Eyebrow>Competitive Match</Eyebrow>
          <h1 id="match-access-heading">{title}</h1>
          <p className="arena-results-subtitle">{description}</p>
          <div className="arena-results-actions">
            <ButtonLink href="/rooms">Back to Rooms</ButtonLink>
            <ButtonLink href="/dashboard" variant="secondary">
              Dashboard
            </ButtonLink>
          </div>
        </section>
      </main>
    );
  }

  const match = result.match;
  const unlockedProblems = match.problems.filter(
    (p): p is Extract<(typeof match.problems)[number], { locked: false }> => !p.locked,
  );

  // Only load drafts once problems are unlocked (countdown locks problem details and drafts).
  const [initialSubmissions, draftResults] = await Promise.all([
    listAuthorizedSubmissions(prisma, profile.userId, {
      matchId: match.id,
      limit: 50,
    }),
    Promise.all(
      unlockedProblems.map(async (p) => {
        const res = await listAuthorizedDrafts(prisma, profile.userId, {
          problemSlug: p.slug,
          matchId: match.id,
        });
        return [p.problemId, res.status === "ok" ? res.drafts : []] as const;
      }),
    ),
  ]);

  const initialDraftsByProblemId: Record<string, CodeDraftSnapshot[]> =
    Object.fromEntries(draftResults);

  const competitiveExec = resolveCompetitiveExecutionAvailability();
  const executionInfo = competitiveExec.enabled
    ? { enabled: true, message: "Isolated competitive execution active." }
    : { enabled: false, message: competitiveExec.message };

  const initialLanguage = resolveInitialExecutionLanguage(
    profile.language,
    match.rules.allowedLanguages,
    null,
  );

  return (
    <main id="main" className="arena-page">
      <MatchArena
        initialMatch={match}
        initialLanguage={initialLanguage}
        initialDraftsByProblemId={initialDraftsByProblemId}
        initialSubmissions={initialSubmissions}
        executionInfo={executionInfo}
      />
    </main>
  );
}
