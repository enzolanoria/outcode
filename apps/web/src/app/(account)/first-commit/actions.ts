"use server";

import { revalidatePath } from "next/cache";
import { beginAssessment, submitAssessment } from "@/lib/first-commit/attempts";
import { getPrisma } from "@/lib/db";
import { requireProfile } from "@/lib/session";

export async function beginFirstCommit() {
  const profile = await requireProfile();
  return beginAssessment(getPrisma(), profile.userId, profile.language);
}

export async function submitFirstCommit(input: unknown) {
  const profile = await requireProfile();
  const submission = await submitAssessment(getPrisma(), profile.userId, input);
  if (submission.status === "completed") {
    revalidatePath("/dashboard");
    revalidatePath("/profile");
  }
  return submission;
}
