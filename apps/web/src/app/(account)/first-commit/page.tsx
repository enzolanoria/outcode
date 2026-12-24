import type { Metadata } from "next";
import { FirstCommit } from "@/components/account/first-commit";
import { getFirstCommitResult } from "@/lib/first-commit/attempts";
import { getPrisma } from "@/lib/db";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { title: "First Commit | outcode" };

export default async function FirstCommitPage() {
  const profile = await requireProfile();
  const result = await getFirstCommitResult(getPrisma(), profile.userId);
  return <FirstCommit initialResult={result} />;
}
