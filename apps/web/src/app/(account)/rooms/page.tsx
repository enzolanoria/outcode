import type { Metadata } from "next";
import { ArrowUpRight, Wifi } from "lucide-react";
import { RoomsHub } from "@/components/rooms/rooms-hub";
import { ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { isMultiplayerEnabled } from "@/config/deployment";
import { getPrisma } from "@/lib/db";
import { getActiveRoomForUser } from "@/lib/rooms/service";
import { requireProfile } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rooms | outcode" };

export default async function RoomsPage() {
  const profile = await requireProfile();

  if (!isMultiplayerEnabled()) {
    return (
      <main id="main" className="dashboard-page rooms-page">
        <Container>
          <section className="dashboard-panel room-state-panel" aria-labelledby="lan-rooms-heading">
            <Eyebrow>LAN multiplayer</Eyebrow>
            <span className="dashboard-icon">
              <Wifi size={24} aria-hidden="true" />
            </span>
            <h1 id="lan-rooms-heading">Multiplayer rooms run on the local LAN host.</h1>
            <p>
              Outcode Online Practice is focused on solo coding practice. To play 2–8 player Code
              Rush matches on shared Wi-Fi, connect to the host PC&apos;s HTTPS LAN address and sign
              in with a 60-second one-time code.
            </p>
            <div className="room-action-row">
              <ButtonLink href="/lan-connect">
                Generate LAN sign-in code <ArrowUpRight size={17} aria-hidden="true" />
              </ButtonLink>
              <ButtonLink href="/practice" variant="secondary">
                Open Practice Library
              </ButtonLink>
            </div>
          </section>
        </Container>
      </main>
    );
  }

  const activeRoom = await getActiveRoomForUser(getPrisma(), profile.userId);

  return (
    <main id="main" className="dashboard-page rooms-page">
      <Container>
        <Eyebrow>Multiplayer rooms</Eyebrow>
        <h1>Private rooms.</h1>
        <p>Create a private lobby for friends or join an existing room with an invite code.</p>
        <RoomsHub displayName={profile.displayName} initialActiveRoom={activeRoom} />
      </Container>
    </main>
  );
}
