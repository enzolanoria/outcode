"use server";

import { selectAssessment } from "@/lib/first-commit/bank";
import { requireProfile } from "@/lib/session";

export async function beginFirstCommit() {
  const profile = await requireProfile();
  return selectAssessment(profile.language);
}
