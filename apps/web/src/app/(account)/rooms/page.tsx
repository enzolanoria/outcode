import type { Metadata } from "next";
import { RoomsHub } from "@/components/rooms/rooms-hub";
import { Container, Eyebrow } from "@/components/ui/primitives";
import { getPrisma } from "@/lib/db";
import { getActiveRoomForUser } from "@/lib/rooms/service";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { title: "Rooms | outcode" };

export default async function RoomsPage() {
  const profile = await requireProfile();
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
