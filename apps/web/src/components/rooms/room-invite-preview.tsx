"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Clock, DoorOpen, Users } from "lucide-react";
import { joinRoomAction } from "@/app/(account)/rooms/actions";
import { Button, ButtonLink } from "@/components/ui/primitives";
import { formatRoomCode, type RoomJoinPreview } from "@/config/rooms";
import { formatRetryMessage, getRoomModeMeta, ROOM_STATUS_LABELS } from "./room-helpers";

export function RoomInvitePreviewCard({
  preview,
  onClear,
  showBackLink = false,
}: {
  preview: RoomJoinPreview;
  onClear?: () => void;
  showBackLink?: boolean;
}) {
  const router = useRouter();
  const pendingRef = useRef(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionConflictCode, setActionConflictCode] = useState<string | null>(null);
  const conflictCode = actionConflictCode ?? preview.viewerActiveRoomCode;

  const mode = getRoomModeMeta(preview.mode);
  const ModeIcon = mode.icon;
  const isFull = preview.activeCount >= preview.maxPlayers;
  const isInProgress = preview.status !== "waiting";
  const hasOtherRoom = Boolean(conflictCode && conflictCode !== preview.code);
  const joinBlocked = isFull || isInProgress || hasOtherRoom;

  async function handleJoin() {
    if (pendingRef.current || joinBlocked) return;
    pendingRef.current = true;
    setJoining(true);
    setError(null);

    try {
      const result = await joinRoomAction({ code: preview.code });
      switch (result.status) {
        case "joined":
          router.push(`/rooms/${result.snapshot.code}`);
          router.refresh();
          return;
        case "already_in_room":
          setActionConflictCode(result.activeRoomCode);
          setError(
            `You are already in room ${formatRoomCode(result.activeRoomCode)}. Leave your current room before joining another.`,
          );
          break;
        case "full":
          setError("This room is now full.");
          break;
        case "in_progress":
          setError("This room has already started and is no longer accepting new players.");
          break;
        case "closed":
          setError("This room has been closed.");
          break;
        case "kicked":
          setError("You were removed from this room and cannot rejoin.");
          break;
        case "not_found":
          setError("This room could not be found.");
          break;
        case "rate_limited":
          setError(formatRetryMessage(result.retryAfterSeconds));
          break;
        case "invalid":
          setError(result.error);
          break;
        case "profile_required":
          router.push("/onboarding");
          return;
      }
    } catch {
      setError("Could not join the room right now. Try again.");
    } finally {
      pendingRef.current = false;
      setJoining(false);
    }
  }

  return (
    <div className={`room-preview-card ${preview.mode}`} aria-live="polite">
      <div className="dashboard-card-top">
        <span className="room-code-badge">{preview.formattedCode}</span>
        <span className="room-status-pill" data-status={preview.status}>
          <Clock size={14} aria-hidden="true" />
          {ROOM_STATUS_LABELS[preview.status]}
        </span>
      </div>

      <h3 className="room-preview-title">{preview.name}</h3>

      <dl className="room-meta-list">
        <div>
          <dt>Mode</dt>
          <dd className="room-mode-inline">
            <ModeIcon size={16} aria-hidden="true" />
            <span>
              {mode.name} ({mode.format})
            </span>
          </dd>
        </div>
        <div>
          <dt>Players</dt>
          <dd className="room-mode-inline">
            <Users size={16} aria-hidden="true" />
            <span>
              {preview.activeCount} / {preview.maxPlayers}
            </span>
          </dd>
        </div>
      </dl>

      {hasOtherRoom && conflictCode && (
        <p className="room-inline-notice" role="status">
          <AlertCircle size={16} aria-hidden="true" />
          <span>
            You are already in room <strong>{formatRoomCode(conflictCode)}</strong>. Leave it before
            joining another room.{" "}
            <a className="room-inline-link" href={`/rooms/${conflictCode}`}>
              Return to your active room
            </a>
          </span>
        </p>
      )}

      {!hasOtherRoom && isFull && (
        <p className="room-inline-notice" role="status">
          <AlertCircle size={16} aria-hidden="true" />
          <span>This room has reached its player limit.</span>
        </p>
      )}

      {!hasOtherRoom && !isFull && isInProgress && (
        <p className="room-inline-notice" role="status">
          <AlertCircle size={16} aria-hidden="true" />
          <span>This room is already in progress and cannot be joined.</span>
        </p>
      )}

      {error && (
        <p className="form-error email-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      <div className="room-action-row">
        <Button onClick={handleJoin} loading={joining} disabled={joinBlocked}>
          <DoorOpen size={18} aria-hidden="true" />
          {joining ? "Joining room..." : "Join room"}
        </Button>
        {onClear && (
          <Button variant="secondary" onClick={onClear} disabled={joining}>
            Clear
          </Button>
        )}
        {showBackLink && (
          <ButtonLink href="/rooms" variant="secondary">
            Back to Rooms <ArrowRight size={16} aria-hidden="true" />
          </ButtonLink>
        )}
      </div>
    </div>
  );
}
