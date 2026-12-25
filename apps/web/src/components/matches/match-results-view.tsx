"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Crown,
  Flag,
  LayoutDashboard,
  Loader2,
  Trophy,
  XCircle,
} from "lucide-react";
import { returnToLobbyAction } from "@/app/(account)/rooms/actions";
import { ProfileAvatar } from "@/components/account/profile-avatar";
import { roomMemberAvatarSrc } from "@/components/rooms/room-helpers";
import { Button, ButtonLink, Eyebrow } from "@/components/ui/primitives";
import type { MatchSnapshot } from "@/config/matches";
import {
  formatEndReasonLabel,
  formatMatchDuration,
  formatPenaltyDuration,
  resolveMatchWinners,
} from "@/lib/matches/arena-state";

export function MatchResultsView({ match }: { match: MatchSnapshot }) {
  const router = useRouter();
  const [returning, setReturning] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);

  const isFinalizing = match.status === "finalizing";
  const isCompleted = match.status === "completed";
  const isCancelled = match.status === "cancelled";
  const isFailed = match.status === "failed";

  const viewerEntry = match.standings.entries.find((e) => e.userId === match.viewer.userId) ?? null;
  const winnerSummary = isCompleted ? resolveMatchWinners(match.standings) : null;
  const durationLabel = formatMatchDuration(match.countdownEndsAt, match.endedAt);
  const reasonLabel = formatEndReasonLabel(match.endReason, match.status);

  async function handleReturnToLobby() {
    if (returning) return;
    setReturning(true);
    setReturnError(null);
    try {
      const result = await returnToLobbyAction({ code: match.roomCode });
      if (result.status === "returned" || result.status === "not_in_progress") {
        router.push(`/rooms/${match.roomCode}`);
        router.refresh();
        return;
      }
      if (result.status === "match_in_progress") {
        setReturnError("Wait for final grading to complete before returning to the lobby.");
        return;
      }
      if (result.status === "closed" || result.status === "not_found") {
        router.push("/rooms");
        router.refresh();
        return;
      }
      setReturnError(
        result.status === "invalid"
          ? result.error
          : "Could not return the room to lobby right now.",
      );
    } catch {
      setReturnError("Could not return the room to lobby right now.");
    } finally {
      setReturning(false);
    }
  }

  return (
    <div className="arena-results-shell">
      <section className="arena-results-card" aria-labelledby="results-heading">
        <div className="arena-results-head">
          <div>
            <Eyebrow>Code Rush · Room {match.roomCode}</Eyebrow>
            <h1 id="results-heading">
              {isFinalizing
                ? "Finalizing match results…"
                : isCompleted
                  ? "Match complete"
                  : isCancelled
                    ? "Match cancelled"
                    : "Match ended"}
            </h1>
            <p className="arena-results-subtitle">{reasonLabel}</p>
          </div>

          <div className="arena-results-meta-pills">
            <span className="arena-meta-pill">
              <Clock size={14} aria-hidden="true" />
              Duration {isFinalizing ? "In finalization" : durationLabel}
            </span>
            <span className="arena-meta-pill" data-status={match.status}>
              {isFinalizing
                ? `Grading (${match.pendingGradingCount} pending)`
                : isCompleted
                  ? "Official immutable standings"
                  : isCancelled
                    ? "Cancelled"
                    : "System fault"}
            </span>
          </div>
        </div>

        {isFinalizing && (
          <div className="arena-finalizing-banner" role="status" aria-live="polite">
            <Loader2 size={20} className="arena-spin" aria-hidden="true" />
            <div>
              <strong>Grading pre-deadline submissions in progress</strong>
              <p>
                Final standings and winners will appear automatically as soon as all in-flight
                submissions finish grading (no premature winner is announced during finalization).
              </p>
            </div>
          </div>
        )}

        {isCancelled && (
          <div className="arena-terminal-notice" data-kind="cancelled" role="status">
            <XCircle size={20} aria-hidden="true" />
            <div>
              <strong>No official result recorded</strong>
              <p>{reasonLabel}. You can return to the lobby to start a fresh match.</p>
            </div>
          </div>
        )}

        {isFailed && (
          <div className="arena-terminal-notice" data-kind="failed" role="alert">
            <AlertCircle size={20} aria-hidden="true" />
            <div>
              <strong>Match ended due to an execution fault</strong>
              <p>
                An unrecoverable backend error interrupted this match ({reasonLabel}). Return to the
                lobby once the execution service is healthy.
              </p>
            </div>
          </div>
        )}

        {isCompleted && winnerSummary && (
          <div className="arena-winner-banner" role="region" aria-label="Match winner">
            <div className="arena-winner-icon">
              <Trophy size={24} aria-hidden="true" />
            </div>
            <div className="arena-winner-copy">
              {winnerSummary.winners.length === 0 ? (
                <>
                  <span className="arena-winner-eyebrow">Result</span>
                  <h2>No active winner</h2>
                  <p>No active participants remained at match completion.</p>
                </>
              ) : winnerSummary.isTie ? (
                <>
                  <span className="arena-winner-eyebrow">Shared First Place</span>
                  <h2>{winnerSummary.winners.map((w) => w.displayName).join(" & ")}</h2>
                  <p>
                    Tied at <strong>{winnerSummary.winners[0].totalScore} pts</strong> with{" "}
                    <strong>
                      {formatPenaltyDuration(winnerSummary.winners[0].totalPenaltySeconds)}
                    </strong>{" "}
                    penalty time.
                  </p>
                </>
              ) : (
                <>
                  <span className="arena-winner-eyebrow">Winner</span>
                  <h2>{winnerSummary.winners[0].displayName}</h2>
                  <p>
                    @{winnerSummary.winners[0].username} ·{" "}
                    <strong>{winnerSummary.winners[0].totalScore}</strong> /{" "}
                    {winnerSummary.winners[0].maxPossibleScore} pts ·{" "}
                    {winnerSummary.winners[0].solvedCount} /{" "}
                    {winnerSummary.winners[0].totalProblems} solved ·{" "}
                    {formatPenaltyDuration(winnerSummary.winners[0].totalPenaltySeconds)} penalty
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {viewerEntry && (isCompleted || isFinalizing) && (
          <section className="arena-personal-summary" aria-label="Your performance summary">
            <div>
              <span className="arena-summary-label">Your rank</span>
              <strong className="arena-summary-value">
                {isFinalizing ? "Pending" : `#${viewerEntry.rank}`}
              </strong>
            </div>
            <div>
              <span className="arena-summary-label">Score</span>
              <strong className="arena-summary-value">
                {viewerEntry.totalScore} / {viewerEntry.maxPossibleScore}
              </strong>
            </div>
            <div>
              <span className="arena-summary-label">Solved</span>
              <strong className="arena-summary-value">
                {viewerEntry.solvedCount} / {viewerEntry.totalProblems}
              </strong>
            </div>
            <div>
              <span className="arena-summary-label">Penalty</span>
              <strong className="arena-summary-value">
                {formatPenaltyDuration(viewerEntry.totalPenaltySeconds)}
              </strong>
            </div>
            <div>
              <span className="arena-summary-label">Status</span>
              <strong className="arena-summary-value">
                {viewerEntry.status === "forfeited"
                  ? "Forfeited"
                  : isCompleted
                    ? "Finished"
                    : "Finalizing"}
              </strong>
            </div>
          </section>
        )}

        {(isCompleted || isFinalizing) && (
          <div className="arena-results-table-wrap">
            <table className="arena-results-table">
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Player</th>
                  <th scope="col">Score</th>
                  <th scope="col">Problems</th>
                  <th scope="col">Penalty</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {match.standings.entries.map((entry) => (
                  <tr
                    key={entry.userId}
                    data-viewer={entry.userId === match.viewer.userId ? "true" : "false"}
                    data-forfeited={entry.status === "forfeited" ? "true" : "false"}
                  >
                    <td className="arena-td-mono">#{entry.rank}</td>
                    <td>
                      <div className="arena-table-player">
                        <ProfileAvatar
                          avatar={entry.avatar}
                          displayName={entry.displayName}
                          imageSrc={roomMemberAvatarSrc(match.roomCode, entry)}
                        />
                        <div>
                          <span className="arena-table-name">
                            {entry.displayName}
                            {entry.isHost && (
                              <Crown size={12} className="arena-host-icon" aria-label="Host" />
                            )}
                            {entry.userId === match.viewer.userId && (
                              <span className="arena-you-tag">You</span>
                            )}
                          </span>
                          <span className="arena-player-handle">@{entry.username}</span>
                        </div>
                      </div>
                    </td>
                    <td className="arena-td-mono">
                      <strong>{entry.totalScore}</strong>/{entry.maxPossibleScore}
                    </td>
                    <td>
                      <div className="arena-results-slots">
                        {entry.problemProgress.map((slot) => (
                          <span
                            key={slot.slotIndex}
                            className="arena-slot-chip"
                            data-state={
                              slot.solved
                                ? "solved"
                                : slot.failedAttempts > 0
                                  ? "attempted"
                                  : "unsolved"
                            }
                            title={
                              slot.solved
                                ? `${slot.label}: +${slot.pointsAwarded} pts (${formatPenaltyDuration(slot.penaltySeconds)} penalty)`
                                : `${slot.label}: Unsolved (${slot.failedAttempts} failed)`
                            }
                          >
                            <span>{slot.label}</span>
                            {slot.solved ? (
                              <Check size={11} aria-hidden="true" />
                            ) : slot.failedAttempts > 0 ? (
                              <span className="arena-slot-fails">-{slot.failedAttempts}</span>
                            ) : null}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="arena-td-mono">
                      {formatPenaltyDuration(entry.totalPenaltySeconds)}
                    </td>
                    <td>
                      {entry.status === "forfeited" ? (
                        <span className="arena-forfeit-tag">
                          <Flag size={11} aria-hidden="true" /> Forfeited
                        </span>
                      ) : isCompleted ? (
                        <span className="arena-active-tag">Finished</span>
                      ) : (
                        <span className="arena-reconnecting-tag">Grading</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {returnError && (
          <p className="form-error email-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{returnError}</span>
          </p>
        )}

        <div className="arena-results-actions">
          {!isFinalizing && match.viewer.isHost && match.viewer.status === "active" && (
            <Button onClick={handleReturnToLobby} loading={returning} disabled={returning}>
              <ArrowLeft size={16} aria-hidden="true" />
              {returning ? "Returning to lobby…" : "Return to lobby"}
            </Button>
          )}
          {!isFinalizing && (!match.viewer.isHost || match.viewer.status === "forfeited") && (
            <ButtonLink href={`/rooms/${match.roomCode}`}>
              <ArrowLeft size={16} aria-hidden="true" />
              Back to room
            </ButtonLink>
          )}
          <ButtonLink href="/dashboard" variant="secondary">
            <LayoutDashboard size={16} aria-hidden="true" />
            Dashboard
          </ButtonLink>
        </div>
      </section>
    </div>
  );
}
