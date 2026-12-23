import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountCard } from "@/components/account/account-card";
import { ProfileForm } from "@/components/account/profile-form";
import { getPlayerProfile, requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Set up your profile | outcode" };

export default async function OnboardingPage() {
  const session = await requireSession();
  if (await getPlayerProfile(session.user.id)) redirect("/dashboard");

  return (
    <AccountCard
      label="Player setup"
      title="Make it yours."
      description="Choose your in-game identity, avatar, and preferred coding language."
    >
      <ProfileForm />
    </AccountCard>
  );
}
