"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Clock, Copy, Crown, Link2, LogOut, Users } from "lucide-react";
import { leaveRoomAction } from "@/app/(account)/rooms/actions";
import { ProfileAvatar } from "@/components/account/profile-avatar";
import { Button, ButtonLink, Eyebrow } from "@/components/ui/primitives";
import { languages, skills } from "@/config/profile";
import type { RoomSnapshot } from "@/config/rooms";
import { getRoomModeMeta, ROOM_STATUS_LABELS } from "./room-helpers";

export function RoomLobby({
  snapshot,
  viewerAvatarFile,
}: {
  snapshot: RoomSnapshot;
  viewerAvatarFile: string | null;
}) {
  const router = useRouter();
  const leavingRef = useRef(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<"code" | "link" | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const mode = getRoomModeMeta(snapshot.mode);
  const ModeIcon = mode.icon;
  const openSlots = Math.max(0, snapshot.maxPlayers - snapshot.members.length);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function copyText(target: "code" | "link", value: string) {
    setCopyError(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedTarget(null), 2200);
    } catch {
      setCopyError(
        target === "code"
          ? `Copy unavailable. Share code ${snapshot.formattedCode} manually.`
          : `Copy unavailable. Share /rooms/${snapshot.code} manually.`,
      );
    }
  }

  async function handleLeave() {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    setLeaveError(null);

    try {
      const result = await leaveRoomAction({ code: snapshot.code });
      if (result.status === "left" || result.status === "closed" || result.status === "not_found") {
        router.push("/rooms");
        router.refresh();
        return;
      }
      if (result.status === "invalid") {
        setLeaveError(result.error);
      } else {
        setLeaveError("Could not leave the room right now. Refresh and try again.");
      }
    } catch {
      setLeaveError("Could not leave the room right now. Try again.");
    } finally {
      leavingRef.current = false;
      setLeaving(false);
    }
  }

  return (
    <div className="room-lobby">
      <div className="room-lobby-header">
        <div>
          <Eyebrow>Private room</Eyebrow>
          <h1>{snapshot.name}</h1>
          <div className="room-lobby-badges">
            <span className="room-status-pill" data-status={snapshot.status}>
              <Clock size={14} aria-hidden="true" />
              {ROOM_STATUS_LABELS[snapshot.status]}
            </span>
            <span className={`room-mode-pill ${snapshot.mode}`}>
              <ModeIcon size={15} aria-hidden="true" />
              {mode.name} · {mode.format}
            </span>
            <span className="dashboard-status">
              <Users size={14} aria-hidden="true" />
              {snapshot.members.length} / {snapshot.maxPlayers} players
            </span>
          </div>
        </div>

        <div className="room-invite-box" aria-label="Room invitation">
          <span className="room-invite-label">Room code</span>
          <strong className="room-code-display">{snapshot.formattedCode}</strong>
          <div className="room-action-row">
            <Button variant="secondary" onClick={() => copyText("code", snapshot.formattedCode)}>
              {copiedTarget === "code" ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Copy size={16} aria-hidden="true" />
              )}
              {copiedTarget === "code" ? "Code copied" : "Copy code"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => copyText("link", `${window.location.origin}/rooms/${snapshot.code}`)}
            >
              {copiedTarget === "link" ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Link2 size={16} aria-hidden="true" />
              )}
              {copiedTarget === "link" ? "Link copied" : "Copy invite link"}
            </Button>
          </div>
          <span className="sr-only" aria-live="polite">
            {copiedTarget === "code"
              ? "Room code copied to clipboard."
              : copiedTarget === "link"
                ? "Room invite link copied to clipboard."
                : ""}
          </span>
          {copyError && (
            <p className="form-hint room-copy-fallback" role="status">
              {copyError}
            </p>
          )}
        </div>
      </div>

      <div className="room-lobby-grid">
        <section className="dashboard-panel room-roster-panel" aria-labelledby="roster-heading">
          <div className="dashboard-card-top">
            <h2 id="roster-heading">Players</h2>
            <span className="dashboard-status">
              {snapshot.members.length} of {snapshot.maxPlayers} occupied
            </span>
          </div>

          <ul className="room-roster-list">
            {snapshot.members.map((member) => {
              const isViewer = member.userId === snapshot.viewer.userId;
              const ownImageSrc =
                isViewer && member.avatar === "custom" && viewerAvatarFile
                  ? `/api/avatar/${viewerAvatarFile}`
                  : null;
              return (
                <li key={member.userId} className="room-member-row">
                  <div className="profile-identity">
                    <ProfileAvatar
                      avatar={member.avatar}
                      displayName={member.displayName}
                      imageSrc={ownImageSrc}
                    />
                    <div className="room-member-text">
                      <div className="room-member-name-row">
                        <span className="dashboard-display-name">{member.displayName}</span>
                        {member.isHost && (
                          <span className="room-role-badge" data-role="host">
                            <Crown size={13} aria-hidden="true" />
                            Host
                          </span>
                        )}
                        {isViewer && (
                          <span className="room-role-badge" data-role="viewer">
                            You
                          </span>
                        )}
                      </div>
                      <p className="room-member-sub">
                        @{member.username} · {languages[member.language]} ·{" "}
                        {skills[member.skillClassification]}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}

            {Array.from({ length: openSlots }, (_, index) => (
              <li key={`open-${index}`} className="room-member-row room-member-open">
                <span>Open player slot</span>
              </li>
            ))}
          </ul>
        </section>

        <aside
          className="dashboard-panel room-sidebar-panel"
          aria-labelledby="room-details-heading"
        >
          <h2 id="room-details-heading">Room details</h2>
          <dl className="profile-details">
            <div>
              <dt>Game mode</dt>
              <dd>{mode.name}</dd>
            </div>
            <div>
              <dt>Format</dt>
              <dd>
                {mode.format} · {mode.style}
              </dd>
            </div>
            <div>
              <dt>Capacity</dt>
              <dd>
                {snapshot.minPlayers}–{snapshot.maxPlayers} players (max {snapshot.maxPlayers})
              </dd>
            </div>
            <div>
              <dt>Your role</dt>
              <dd>{snapshot.viewer.isHost ? "Host" : "Player"}</dd>
            </div>
          </dl>

          <p className="dashboard-note">
            Invite friends with the room code or link above. Readiness controls, host management,
            and live lobby updates will be added in the next update.
          </p>

          {leaveError && (
            <p className="form-error email-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{leaveError}</span>
            </p>
          )}

          <div className="room-action-row room-sidebar-actions">
            <Button variant="secondary" onClick={handleLeave} disabled={leaving}>
              <LogOut size={17} aria-hidden="true" />
              {leaving ? "Leaving room..." : "Leave room"}
            </Button>
            <ButtonLink href="/rooms" variant="quiet">
              Rooms hub
            </ButtonLink>
          </div>
        </aside>
      </div>
    </div>
  );
}
