import type { Metadata } from "next";
import { ArrowRight, Pencil } from "lucide-react";
import { ProfileAvatar } from "@/components/account/profile-avatar";
import { ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { skills, languages } from "@/config/profile";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard | outcode" };

export default async function DashboardPage() {
  const profile = await requireProfile();

  return (
    <main id="main" className="dashboard-page">
      <Container>
        <Eyebrow>Player dashboard</Eyebrow>
        <h1>Welcome, {profile.displayName}.</h1>
        <p>Your outcode profile is ready.</p>
        <div className="dashboard-grid">
          <section className="dashboard-panel" aria-labelledby="profile-heading">
            <h2 id="profile-heading">Your profile</h2>
            <div className="profile-identity">
              <ProfileAvatar
                avatar={profile.avatar}
                displayName={profile.displayName}
                imageSrc={profile.avatarFile ? `/api/avatar/${profile.avatarFile}` : null}
              />
              <div>
                <h3>{profile.displayName}</h3>
                <p>@{profile.username}</p>
              </div>
            </div>
            <dl className="profile-details">
              <div>
                <dt>Preferred language</dt>
                <dd>{languages[profile.language]}</dd>
              </div>
              <div>
                <dt>Skill classification</dt>
                <dd>{skills[profile.skillClassification]}</dd>
              </div>
            </dl>
            <ButtonLink href="/profile" variant="secondary">
              <Pencil /> Edit profile
            </ButtonLink>
          </section>
          <section className="dashboard-panel" aria-labelledby="arena-heading">
            <Eyebrow>Coming soon</Eyebrow>
            <h2 id="arena-heading">The arena</h2>
            <p>
              Multiplayer rooms and playable challenges are in development. Explore the planned game
              modes in the meantime.
            </p>
            <ButtonLink href="/#game-modes">
              Explore mode previews <ArrowRight />
            </ButtonLink>
          </section>
        </div>
      </Container>
    </main>
  );
}
