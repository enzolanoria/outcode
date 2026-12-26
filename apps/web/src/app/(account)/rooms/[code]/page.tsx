import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AlertCircle, ArrowLeft, Clock, Lock } from "lucide-react";
import { RoomInvitePreviewCard } from "@/components/rooms/room-invite-preview";
import { RoomLobby } from "@/components/rooms/room-lobby";
import { formatRetryMessage, getRoomModeMeta } from "@/components/rooms/room-helpers";
import { ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { isMultiplayerEnabled } from "@/config/deployment";
import { isValidRoomCode, normalizeRoomCode } from "@/config/rooms";
import { getPrisma } from "@/lib/db";
import { resolveCompetitiveExecutionAvailability } from "@/lib/execution/engine";
import { roomRateLimiter } from "@/lib/rooms/rate-limit";
import { getRoomJoinPreview, getRoomSnapshot } from "@/lib/rooms/service";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { title: "Room | outcode" };

function RoomStateNotice({
  eyebrow,
  title,
  message,
  icon: Icon,
  detail,
}: {
  eyebrow: string;
  title: string;
  message: string;
  icon: typeof AlertCircle;
  detail?: string;
}) {
  return (
    <main id="main" className="dashboard-page rooms-page">
      <Container>
        <section className="dashboard-panel room-state-panel" aria-labelledby="room-state-heading">
          <Eyebrow>{eyebrow}</Eyebrow>
          <span className="dashboard-icon">
            <Icon size={24} aria-hidden="true" />
          </span>
          <h1 id="room-state-heading">{title}</h1>
          <p>{message}</p>
          {detail && <p className="dashboard-note">{detail}</p>}
          <div className="room-action-row">
            <ButtonLink href="/rooms">
              <ArrowLeft size={17} aria-hidden="true" /> Back to Rooms
            </ButtonLink>
            <ButtonLink href="/dashboard" variant="secondary">
              Dashboard
            </ButtonLink>
          </div>
        </section>
      </Container>
    </main>
  );
}

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const profile = await requireProfile();
  if (!isMultiplayerEnabled()) {
    return (
      <RoomStateNotice
        eyebrow="LAN multiplayer"
        title="Rooms are hosted on the local LAN server."
        message="Multiplayer lobbies are not served from Online Practice. Generate a one-time LAN code and open the room on the local HTTPS LAN host."
        icon={Lock}
      />
    );
  }
  const { code: rawCode } = await params;
  const code = normalizeRoomCode(rawCode);

  if (!isValidRoomCode(code)) {
    return (
      <RoomStateNotice
        eyebrow="Invalid room code"
        title="That room code isn't valid."
        message="Room codes use six letters and numbers (excluding 0, O, 1, I, and L)."
        icon={AlertCircle}
      />
    );
  }

  const prisma = getPrisma();
  const activeMembership = await prisma.roomMember.findFirst({
    where: { userId: profile.userId, status: "active", room: { code } },
    select: { id: true },
  });

  if (!activeMembership) {
    const limit = roomRateLimiter.consume("lookup", profile.userId);
    if (!limit.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
      return (
        <RoomStateNotice
          eyebrow="Rate limit"
          title="Too many room lookups."
          message={formatRetryMessage(retryAfterSeconds)}
          icon={Clock}
        />
      );
    }
  }

  const snapshotResult = await getRoomSnapshot(prisma, profile.userId, code);

  if (snapshotResult.status === "ok") {
    const snap = snapshotResult.snapshot;
    if (
      snap.status === "in_progress" &&
      snap.activeMatchId &&
      (snap.activeMatchStatus === "countdown" ||
        snap.activeMatchStatus === "active" ||
        snap.activeMatchStatus === "finalizing")
    ) {
      redirect(`/matches/${snap.activeMatchId}`);
    }

    const competitiveExec = resolveCompetitiveExecutionAvailability();

    return (
      <main id="main" className="dashboard-page rooms-page">
        <Container>
          <RoomLobby
            initialSnapshot={snap}
            competitiveExecution={{
              enabled: competitiveExec.enabled,
              message: competitiveExec.enabled ? null : competitiveExec.message,
            }}
          />
        </Container>
      </main>
    );
  }

  if (snapshotResult.status === "closed") {
    const mode = getRoomModeMeta(snapshotResult.room.mode);
    return (
      <RoomStateNotice
        eyebrow="Room closed"
        title={`${snapshotResult.room.name} has closed.`}
        message={`Room ${snapshotResult.room.formattedCode} (${mode.name}) is no longer active.`}
        icon={Clock}
        detail="Create a new room or join another invite from the Rooms hub."
      />
    );
  }

  if (snapshotResult.status === "kicked") {
    return (
      <RoomStateNotice
        eyebrow="Access denied"
        title="You were removed from this room."
        message="You can no longer view or rejoin this private lobby."
        icon={Lock}
      />
    );
  }

  if (snapshotResult.status === "not_found") {
    return (
      <RoomStateNotice
        eyebrow="Room not found"
        title="No room matches this code."
        message="Check that the invite link or six-character room code is correct."
        icon={AlertCircle}
      />
    );
  }

  // Non-member visiting a direct invite URL: show safe preview with explicit POST join confirmation.
  const previewResult = await getRoomJoinPreview(prisma, profile.userId, code);

  if (previewResult.status === "preview") {
    return (
      <main id="main" className="dashboard-page rooms-page">
        <Container>
          <div className="room-invite-page">
            <Eyebrow>Room invitation</Eyebrow>
            <h1>Join private room?</h1>
            <p>Review the room details below and confirm if you want to join this lobby.</p>
            <RoomInvitePreviewCard preview={previewResult.preview} showBackLink />
          </div>
        </Container>
      </main>
    );
  }

  if (previewResult.status === "closed") {
    return (
      <RoomStateNotice
        eyebrow="Room closed"
        title="This room is closed."
        message="This invitation is no longer active."
        icon={Clock}
      />
    );
  }

  if (previewResult.status === "kicked") {
    return (
      <RoomStateNotice
        eyebrow="Access denied"
        title="You were removed from this room."
        message="You can no longer view or rejoin this private lobby."
        icon={Lock}
      />
    );
  }

  return (
    <RoomStateNotice
      eyebrow="Room not found"
      title="No room matches this code."
      message="Check that the invite link or six-character room code is correct."
      icon={AlertCircle}
    />
  );
}
