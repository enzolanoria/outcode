import type { Metadata } from "next";
import { AccountCard } from "@/components/account/account-card";
import { ProfileForm } from "@/components/account/profile-form";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { title: "Edit profile | outcode" };

export default async function ProfilePage() {
  const { username, displayName, avatar, avatarFile, language, skillClassification } =
    await requireProfile();

  return (
    <AccountCard
      label="Player profile"
      title="Edit your profile."
      description="Update your player identity and coding preferences."
    >
      <ProfileForm
        profile={{ username, displayName, avatar, avatarFile, language, skillClassification }}
      />
    </AccountCard>
  );
}
