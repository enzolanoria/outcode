"use client";

import { useState } from "react";
import type { PresenceStatus } from "@outcode/realtime-contracts";
import { AlertCircle, Crown, Lock, ShieldAlert, Timer, Users, XCircle } from "lucide-react";
import { ProfileAvatar } from "@/components/account/profile-avatar";
import { DifficultyBadge } from "@/components/practice/practice-badges";
import { roomMemberAvatarSrc } from "@/components/rooms/room-helpers";
import { RoomConnectionBadge, RoomPresenceBadge } from "@/components/rooms/room-status-badges";
import { Dialog } from "@/components/ui/dialog";
import { Button, Eyebrow } from "@/components/ui/primitives";
import type { MatchSnapshot } from "@/config/matches";
import type { RealtimeConnectionState } from "@/lib/rooms/realtime-client";

export function MatchCountdownOverlay({
  match,
  remainingCountdownMs,
  connectionState,
  presenceAvailable,
  presenceByUser,
  cancelling,
  cancelError,
  onCancelMatch,
}: {
  match: MatchSnapshot;
  remainingCountdownMs: number;
  connectionState: RealtimeConnectionState;
  presenceAvailable: boolean;
  presenceByUser: Record<string, PresenceStatus>;
  cancelling: boolean;
  cancelError: string | null;
  onCancelMatch: () => void;
}) {
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const secondsLeft = Math.max(0, Math.ceil(remainingCountdownMs / 1_000));
  const { scoring } = match.rules;
  const maxScore = match.problems.reduce((sum, p) => sum + p.pointsPossible, 0);

  return (
    <div className="arena-countdown-shell">
      <section className="arena-countdown-card" aria-labelledby="countdown-heading">
        <div className="arena-countdown-top">
          <div>
            <Eyebrow>Code Rush · Room {match.roomCode}</Eyebrow>
            <h1 id="countdown-heading">Match starting</h1>
          </div>
          <RoomConnectionBadge state={connectionState} />
        </div>

        <div className="arena-countdown-hero">
          <div className="arena-countdown-clock" aria-label={`Starting in ${secondsLeft} seconds`}>
            <span className="arena-countdown-digit" key={secondsLeft}>
              {secondsLeft > 0 ? secondsLeft : "GO"}
            </span>
            <span className="arena-countdown-caption">
              <Timer size={14} aria-hidden="true" />
              {secondsLeft > 0
                ? "Synchronized server countdown — problems unlock at zero"
                : "Unlocking assigned problems…"}
            </span>
          </div>
          <span className="sr-only" aria-live="polite">
            {secondsLeft === 5 || secondsLeft === 3 || secondsLeft === 1 || secondsLeft === 0
              ? secondsLeft > 0
                ? `Match starts in ${secondsLeft} seconds.`
                : "Match starting now."
              : ""}
          </span>
        </div>

        {cancelError && (
          <p className="form-error email-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{cancelError}</span>
          </p>
        )}

        <div className="arena-countdown-grid">
          <div className="arena-countdown-box">
            <h2 className="arena-subhead">
              <Lock size={14} aria-hidden="true" />
              Locked problem slots ({match.problems.length})
            </h2>
            <ul className="arena-locked-slots">
              {match.problems.map((slot) => (
                <li key={slot.slotIndex} className="arena-locked-slot">
                  <span className="arena-slot-letter">{slot.label}</span>
                  <DifficultyBadge difficulty={slot.difficulty} />
                  <span className="arena-slot-pts">{slot.pointsPossible} pts</span>
                  <span className="arena-slot-lock">
                    <Lock size={12} aria-hidden="true" /> Hidden until start
                  </span>
                </li>
              ))}
            </ul>
            <p className="arena-rules-summary">
              {Math.round(match.rules.durationSeconds / 60)} min · Max {maxScore} pts (Easy{" "}
              {scoring.pointsByDifficulty.easy} / Medium {scoring.pointsByDifficulty.medium} / Hard{" "}
              {scoring.pointsByDifficulty.hard}) · +{scoring.wrongSubmissionPenaltySeconds}s penalty
              per failed graded submit before first solve · Run Code &amp; system errors carry no
              penalty.
            </p>
          </div>

          <div className="arena-countdown-box">
            <h2 className="arena-subhead">
              <Users size={14} aria-hidden="true" />
              Participants ({match.participants.length})
            </h2>
            <ul className="arena-countdown-roster">
              {match.participants.map((p) => {
                const presence: PresenceStatus = !presenceAvailable
                  ? "unknown"
                  : (presenceByUser[p.userId] ?? "offline");
                return (
                  <li key={p.userId} className="arena-countdown-player">
                    <ProfileAvatar
                      avatar={p.avatar}
                      displayName={p.displayName}
                      imageSrc={roomMemberAvatarSrc(match.roomCode, p)}
                    />
                    <div className="arena-countdown-player-meta">
                      <span className="arena-player-name">
                        {p.displayName}
                        {p.isHost && (
                          <span className="room-role-badge" data-role="host">
                            <Crown size={11} aria-hidden="true" /> Host
                          </span>
                        )}
                        {p.userId === match.viewer.userId && (
                          <span className="room-role-badge" data-role="viewer">
                            You
                          </span>
                        )}
                      </span>
                      <span className="arena-player-handle">@{p.username}</span>
                    </div>
                    <RoomPresenceBadge status={presence} />
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {match.viewer.isHost && (
          <div className="arena-countdown-footer">
            <Button
              variant="secondary"
              className="room-danger-btn"
              onClick={() => setConfirmCancelOpen(true)}
              loading={cancelling}
              disabled={cancelling}
            >
              <XCircle size={16} aria-hidden="true" />
              {cancelling ? "Cancelling match…" : "Cancel match"}
            </Button>
            <span className="arena-cancel-hint">
              <ShieldAlert size={14} aria-hidden="true" />
              Host cancellation is only available before the countdown ends.
            </span>
          </div>
        )}
      </section>

      {confirmCancelOpen && (
        <Dialog
          title="Cancel this match?"
          descriptionId="cancel-match-desc"
          onDismiss={() => setConfirmCancelOpen(false)}
          confirmation={{
            continueLabel: "Keep starting",
            leaveLabel: "Cancel match",
            onLeave: () => {
              setConfirmCancelOpen(false);
              onCancelMatch();
            },
          }}
        >
          <p id="cancel-match-desc">
            Cancelling during the countdown returns everyone in room{" "}
            <strong>{match.roomCode}</strong> to the waiting lobby with no score recorded.
          </p>
        </Dialog>
      )}
    </div>
  );
}
