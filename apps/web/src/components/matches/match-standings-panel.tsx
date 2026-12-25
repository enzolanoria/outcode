"use client";

import { useState } from "react";
import type { PresenceStatus } from "@outcode/realtime-contracts";
import { Check, Crown, Flag, HelpCircle, Trophy, WifiOff } from "lucide-react";
import { ProfileAvatar } from "@/components/account/profile-avatar";
import { roomMemberAvatarSrc } from "@/components/rooms/room-helpers";
import type { MatchRulesConfig, MatchStandingsSnapshot } from "@/config/matches";
import { formatPenaltyDuration } from "@/lib/matches/arena-state";

export function MatchStandingsPanel({
  roomCode,
  viewerUserId,
  standings,
  rules,
  presenceAvailable,
  presenceByUser,
  onSelectSlot,
  activeSlotIndex,
}: {
  roomCode: string;
  viewerUserId: string;
  standings: MatchStandingsSnapshot;
  rules: MatchRulesConfig;
  presenceAvailable: boolean;
  presenceByUser: Record<string, PresenceStatus>;
  onSelectSlot?: (slotIndex: number) => void;
  activeSlotIndex?: number;
}) {
  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <aside className="arena-standings-panel" aria-label="Live match standings">
      <div className="arena-panel-head">
        <div className="arena-panel-title">
          <Trophy size={14} aria-hidden="true" />
          <span>{standings.isFinal ? "Final Standings" : "Live Standings"}</span>
        </div>
        <button
          type="button"
          className="arena-icon-btn"
          aria-expanded={rulesOpen}
          aria-label="Toggle scoring and penalty rules"
          title="Scoring & penalty rules"
          onClick={() => setRulesOpen((open) => !open)}
        >
          <HelpCircle size={14} aria-hidden="true" />
          <span>Rules</span>
        </button>
      </div>

      {rulesOpen && (
        <div className="arena-rules-popover" role="region" aria-label="Code Rush scoring rules">
          <p>
            <strong>Points:</strong> Easy {rules.scoring.pointsByDifficulty.easy}, Medium{" "}
            {rules.scoring.pointsByDifficulty.medium}, Hard {rules.scoring.pointsByDifficulty.hard}{" "}
            (max {standings.maxPossibleScore}). Awarded once on first accepted Submit.
          </p>
          <p>
            <strong>Penalty:</strong> Sum of solve elapsed times +{" "}
            {rules.scoring.wrongSubmissionPenaltySeconds}s per failed graded attempt before first
            solve. Unsolved problems, Run Code, and system errors add 0 penalty.
          </p>
          <p>
            <strong>Ranking:</strong> Score descending, then penalty ascending. Ties share a rank;
            forfeited players rank below active players.
          </p>
        </div>
      )}

      <ol className="arena-standings-list">
        {standings.entries.map((entry) => {
          const isViewer = entry.userId === viewerUserId;
          const isForfeited = entry.status === "forfeited";
          const presence: PresenceStatus = !presenceAvailable
            ? "unknown"
            : (presenceByUser[entry.userId] ?? "offline");

          return (
            <li
              key={entry.userId}
              className="arena-standing-row"
              data-viewer={isViewer ? "true" : "false"}
              data-forfeited={isForfeited ? "true" : "false"}
              data-rank={entry.rank}
            >
              <div className="arena-standing-top">
                <span className="arena-standing-rank" aria-label={`Rank ${entry.rank}`}>
                  #{entry.rank}
                </span>
                <ProfileAvatar
                  avatar={entry.avatar}
                  displayName={entry.displayName}
                  imageSrc={roomMemberAvatarSrc(roomCode, entry)}
                />
                <div className="arena-standing-ident">
                  <span className="arena-standing-name">
                    <span className="arena-standing-username">@{entry.username}</span>
                    {entry.isHost && (
                      <Crown size={12} className="arena-host-icon" aria-label="Room host" />
                    )}
                    {isViewer && <span className="arena-you-tag">You</span>}
                  </span>
                  <span className="arena-standing-meta">
                    {isForfeited ? (
                      <span className="arena-forfeit-tag">
                        <Flag size={11} aria-hidden="true" /> Forfeited
                      </span>
                    ) : presence === "reconnecting" ? (
                      <span className="arena-reconnecting-tag">
                        <WifiOff size={11} aria-hidden="true" /> Reconnecting
                      </span>
                    ) : presence === "offline" ? (
                      <span className="arena-disconnected-tag">
                        <WifiOff size={11} aria-hidden="true" /> Disconnected
                      </span>
                    ) : (
                      <span className="arena-active-tag">Active</span>
                    )}
                    <span className="arena-penalty-text" title="Total penalty time">
                      {formatPenaltyDuration(entry.totalPenaltySeconds)}
                    </span>
                  </span>
                </div>
                <div className="arena-standing-score">
                  <strong>{entry.totalScore}</strong>
                  <span>/{entry.maxPossibleScore}</span>
                </div>
              </div>

              <div className="arena-standing-slots" aria-label="Solved problems">
                {entry.problemProgress.map((slot) => {
                  const slotState = slot.solved
                    ? "solved"
                    : slot.failedAttempts > 0
                      ? "attempted"
                      : "unsolved";
                  const chipTitle = slot.solved
                    ? `${slot.label}: Solved (+${slot.pointsAwarded} pts, ${formatPenaltyDuration(slot.penaltySeconds)} penalty${slot.failedAttempts > 0 ? `, ${slot.failedAttempts} prior failed` : ""})`
                    : slot.failedAttempts > 0
                      ? `${slot.label}: ${slot.failedAttempts} failed attempt${slot.failedAttempts === 1 ? "" : "s"}`
                      : `${slot.label}: Not solved (${slot.pointsPossible} pts)`;

                  if (onSelectSlot) {
                    return (
                      <button
                        key={slot.slotIndex}
                        type="button"
                        className="arena-slot-chip"
                        data-state={slotState}
                        data-active={activeSlotIndex === slot.slotIndex ? "true" : "false"}
                        title={chipTitle}
                        onClick={() => onSelectSlot(slot.slotIndex)}
                      >
                        <span>{slot.label}</span>
                        {slot.solved ? (
                          <Check size={11} aria-hidden="true" />
                        ) : slot.failedAttempts > 0 ? (
                          <span className="arena-slot-fails">-{slot.failedAttempts}</span>
                        ) : null}
                      </button>
                    );
                  }

                  return (
                    <span
                      key={slot.slotIndex}
                      className="arena-slot-chip"
                      data-state={slotState}
                      title={chipTitle}
                    >
                      <span>{slot.label}</span>
                      {slot.solved ? (
                        <Check size={11} aria-hidden="true" />
                      ) : slot.failedAttempts > 0 ? (
                        <span className="arena-slot-fails">-{slot.failedAttempts}</span>
                      ) : null}
                    </span>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
