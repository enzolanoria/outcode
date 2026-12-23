import type { Metadata } from "next";
import { FirstCommit } from "@/components/account/first-commit";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { title: "First Commit | outcode" };

export default async function FirstCommitPage() {
  await requireProfile();
  return <FirstCommit />;
}
