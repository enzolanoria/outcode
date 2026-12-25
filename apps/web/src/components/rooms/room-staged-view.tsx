"use client";

import { useEffect, useState } from "react";
import type { PresenceStatus } from "@outcode/realtime-contracts";
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Construction,
  Crown,
  LogOut,
  Users,
  WifiOff,
  XCircle,
} from "lucide-react";
import { ProfileAvatar } from "@/components/account/profile-avatar";
import { Button, ButtonLink, Eyebrow } from "@/components/ui/primitives";
import { languages, skills } from "@/config/profile";
import type { RoomSnapshot } from "@/config/rooms";
import {
  formatStagedElapsed,
  resolveMemberPresence,
  type RealtimeConnectionState,
} from "@/lib/rooms/realtime-client";
import { getRoomModeMeta, roomMemberAvatarSrc } from "./room-helpers";
import { RoomConnectionBadge, RoomPresenceBadge } from "./room-status-badges";

export function RoomStagedView({
  snapshot,
  connectionState,
  presenceAvailable,
  presenceByUser,
  clockOffsetMs,
  busy,
  returning,
  leaving,
  closing,
  feedback,
  error,
  syncIssue,
  onReturnToLobby,
  onRequestClose,
  onLeave,
}: {
  snapshot: RoomSnapshot;
  connectionState: RealtimeConnectionState;
  presenceAvailable: boolean;
  presenceByUser: Record<string, PresenceStatus>;
  clockOffsetMs: number;
  busy: boolean;
  returning: boolean;
  leaving: boolean;
  closing: boolean;
  feedback: string | null;
  error: string | null;
  syncIssue: string | null;
  onReturnToLobby: () => void;
  onRequestClose: () => void;
  onLeave: () => void;
}) {
  const mode = getRoomModeMeta(snapshot.mode);
  const ModeIcon = mode.icon;
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (!snapshot.startedAt) return;

    let intervalId: ReturnType<typeof setInterval> | null = null;
    const initTimer = setTimeout(() => setNowMs(Date.now()), 0);

    function startTicker() {
      if (intervalId !== null || document.hidden) return;
      intervalId = setInterval(() => {
        setNowMs(Date.now());
      }, 1_000);
    }

    function stopTicker() {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    }

    function handleVisibility() {
      if (document.hidden) {
        stopTicker();
      } else {
        setNowMs(Date.now());
        startTicker();
      }
    }

    startTicker();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearTimeout(initTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      stopTicker();
    };
  }, [snapshot.startedAt]);

  const elapsedLabel =
    nowMs === null ? null : formatStagedElapsed(snapshot.startedAt, nowMs, clockOffsetMs);

  return (
    <div className="room-lobby room-staged">
      <div className="room-lobby-header">
        <div>
          <Eyebrow>
            {snapshot.name} · {snapshot.formattedCode}
          </Eyebrow>
          <h1>Match staged</h1>
          <p className="room-staged-lead">
            This room is locked and staged for <strong>{mode.name}</strong>. Live gameplay and code
            execution are not yet available.
          </p>
          <div className="room-lobby-badges">
            <span className="room-status-pill" data-status="in_progress">
              <Construction size={14} aria-hidden="true" />
              Match staged
            </span>
            {elapsedLabel && (
              <span
                className="room-staged-timer"
                aria-label={`Staged elapsed time ${elapsedLabel}`}
                title="Aligned to server clock"
              >
                <Clock size={14} aria-hidden="true" />
                Staged {elapsedLabel}
              </span>
            )}
            <span className={`room-mode-pill ${snapshot.mode}`}>
              <ModeIcon size={15} aria-hidden="true" />
              {mode.name} · {mode.format}
            </span>
            <span className="dashboard-status">
              <Users size={14} aria-hidden="true" />
              {snapshot.members.length} / {snapshot.maxPlayers} players
            </span>
            <RoomConnectionBadge state={connectionState} />
          </div>
        </div>
      </div>

      {syncIssue && (
        <p className="room-sync-banner" role="status" aria-live="polite">
          <WifiOff size={16} aria-hidden="true" />
          <span>{syncIssue}</span>
        </p>
      )}

      {feedback && (
        <p className="room-feedback-banner" role="status" aria-live="polite">
          <span>{feedback}</span>
        </p>
      )}

      {error && (
        <p className="form-error email-error room-feedback-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      <div className="room-lobby-grid">
        <section className="dashboard-panel room-roster-panel" aria-labelledby="staged-roster">
          <div className="dashboard-card-top">
            <h2 id="staged-roster">Staged players</h2>
            <span className="dashboard-status">Locked roster</span>
          </div>

          <ul className="room-roster-list">
            {snapshot.members.map((member) => {
              const isViewer = member.userId === snapshot.viewer.userId;
              return (
                <li key={member.userId} className="room-member-row">
                  <div className="profile-identity">
                    <ProfileAvatar
                      avatar={member.avatar}
                      displayName={member.displayName}
                      imageSrc={roomMemberAvatarSrc(snapshot.code, member)}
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
                        <RoomPresenceBadge
                          status={resolveMemberPresence(
                            { presenceAvailable, presenceByUser },
                            member.userId,
                          )}
                        />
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
          </ul>
        </section>

        <aside className="dashboard-panel room-sidebar-panel" aria-labelledby="staged-mode-heading">
          <h2 id="staged-mode-heading">{mode.name}</h2>
          <p>{mode.description}</p>

          <div className="room-rules-box">
            <h3>Planned rules</h3>
            <ol className="room-rules-list">
              {mode.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ol>
          </div>

          <p className="room-inline-notice" role="status">
            <Construction size={16} aria-hidden="true" />
            <span>
              Live gameplay and code execution will arrive in upcoming phases. Room state and
              presence stay synchronized automatically while this tab is active.
            </span>
          </p>

          <div className="room-action-row room-sidebar-actions">
            {snapshot.activeMatchId && (
              <ButtonLink href={`/matches/${snapshot.activeMatchId}`}>
                {snapshot.activeMatchStatus === "completed"
                  ? "View match results"
                  : "Enter match arena"}
              </ButtonLink>
            )}
            {snapshot.viewer.isHost && (
              <>
                <Button onClick={onReturnToLobby} loading={returning} disabled={busy}>
                  <ArrowLeft size={17} aria-hidden="true" />
                  {returning ? "Returning to lobby..." : "Return to lobby"}
                </Button>
                <Button
                  variant="secondary"
                  className="room-danger-btn"
                  onClick={onRequestClose}
                  loading={closing}
                  disabled={busy}
                >
                  <XCircle size={17} aria-hidden="true" />
                  {closing ? "Closing room..." : "Close room"}
                </Button>
              </>
            )}
            <Button variant="secondary" onClick={onLeave} loading={leaving} disabled={busy}>
              <LogOut size={17} aria-hidden="true" />
              {leaving ? "Leaving room..." : "Leave room"}
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}
