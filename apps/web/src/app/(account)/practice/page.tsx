import type { Metadata } from "next";
import { PracticeLibrary } from "@/components/practice/practice-library";
import { Container, Eyebrow } from "@/components/ui/primitives";
import { getPrisma } from "@/lib/db";
import { resolveSubmissionExecutionAvailability } from "@/lib/execution/engine";
import { getPracticeLibraryForUser } from "@/lib/execution/problems";
import { requireProfile } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Practice | outcode" };

export default async function PracticePage() {
  const profile = await requireProfile();
  const library = await getPracticeLibraryForUser(getPrisma(), profile.userId);
  const availability = resolveSubmissionExecutionAvailability();

  const executionAvailability = availability.enabled
    ? {
        enabled: true,
        mode: availability.mode,
        isSimulated: availability.isSimulated,
        message: "Mock execution active for local development.",
      }
    : {
        enabled: false,
        mode: "disabled" as const,
        isSimulated: false,
        message: availability.message,
      };

  return (
    <main id="main" className="practice-page">
      <Container>
        <Eyebrow>Practice arena</Eyebrow>
        <h1>Practice library</h1>
        <p>
          Follow curriculum-aligned tracks from first-year fundamentals through data structures and
          algorithms, or jump straight into all problems across Python, C++, and JavaScript.
        </p>

        <PracticeLibrary library={library} executionAvailability={executionAvailability} />
      </Container>
    </main>
  );
}
