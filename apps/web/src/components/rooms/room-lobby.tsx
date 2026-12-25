"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  Crown,
  Link2,
  LogOut,
  Play,
  UserMinus,
  Users,
  WifiOff,
  XCircle,
} from "lucide-react";
import {
  closeRoomAction,
  kickMemberAction,
  leaveRoomAction,
  returnToLobbyAction,
  startRoomAction,
  toggleReadyAction,
  transferHostAction,
  updateRoomSettingsAction,
} from "@/app/(account)/rooms/actions";
import { ProfileAvatar } from "@/components/account/profile-avatar";
import { Dialog } from "@/components/ui/dialog";
import { Button, ButtonLink, Eyebrow } from "@/components/ui/primitives";
import { isCompetitiveModeSupported } from "@/config/matches";
import { languages, skills } from "@/config/profile";
import type { RoomMemberSnapshot, RoomMode, RoomSnapshot } from "@/config/rooms";
import { useRoomRealtime } from "@/hooks/use-room-realtime";
import type { RoomTerminalOutcome } from "@/lib/rooms/poller";
import { resolveMemberPresence } from "@/lib/rooms/realtime-client";
import {
  areRoomSnapshotsEqual,
  parseRoomPollResponse,
  ROOM_POLL_TIMEOUT_MS,
  validateConfirmDialog,
  type RoomConfirmDialogState,
  type RoomSettingsValues,
} from "@/lib/rooms/sync";
import {
  getRoomModeMeta,
  ROOM_STATUS_LABELS,
  roomMemberAvatarSrc,
  startBlockerMessage,
} from "./room-helpers";
import { RoomSettingsForm } from "./room-settings-form";
import { RoomStagedView } from "./room-staged-view";
import { RoomConnectionBadge, RoomPresenceBadge } from "./room-status-badges";

type BusyAction =
  "ready" | "settings" | "kick" | "transfer" | "start" | "return" | "close" | "leave" | null;

export function RoomLobby({
  initialSnapshot,
  competitiveExecution = { enabled: false, message: null },
  allowLegacyStaging = false,
}: {
  initialSnapshot: RoomSnapshot;
  competitiveExecution?: { enabled: boolean; message: string | null };
  allowLegacyStaging?: boolean;
}) {
  const router = useRouter();
  const mutatingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigatedMatchRef = useRef<string | null>(null);

  const [snapshotOverride, setSnapshotOverride] = useState<{
    base: RoomSnapshot;
    snapshot: RoomSnapshot;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncIssue, setSyncIssue] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<RoomConfirmDialogState>(null);
  const [copiedTarget, setCopiedTarget] = useState<"code" | "link" | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const snapshot =
    snapshotOverride && snapshotOverride.base === initialSnapshot
      ? snapshotOverride.snapshot
      : initialSnapshot;

  const latestSnapshotRef = useRef(snapshot);
  const confirmStateRef = useRef(confirmState);

  useEffect(() => {
    latestSnapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    confirmStateRef.current = confirmState;
  }, [confirmState]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  function applySnapshot(next: RoomSnapshot, { fromPoll = false } = {}) {
    const previous = latestSnapshotRef.current;
    if (next.version < previous.version) return;
    if (fromPoll && areRoomSnapshotsEqual(previous, next)) return;

    latestSnapshotRef.current = next;
    setSnapshotOverride({ base: initialSnapshot, snapshot: next });

    if (
      fromPoll &&
      (previous.status !== next.status ||
        previous.viewer.isReady !== next.viewer.isReady ||
        previous.viewer.isHost !== next.viewer.isHost ||
        previous.mode !== next.mode ||
        previous.name !== next.name)
    ) {
      setFeedback(null);
    }

    const validation = validateConfirmDialog(confirmStateRef.current, next);
    if (!validation.valid) {
      confirmStateRef.current = null;
      setConfirmState(null);
      setFeedback(null);
      setError(validation.reason);
    }
  }

  function handleTerminalOutcome(outcome: RoomTerminalOutcome) {
    confirmStateRef.current = null;
    setConfirmState(null);
    if (outcome.kind === "unauthorized") {
      router.push("/login");
      return;
    }
    if (outcome.kind === "profile_required") {
      router.push("/onboarding");
      return;
    }
    router.refresh();
  }

  const {
    connectionState,
    presenceAvailable,
    presenceByUser,
    clockOffsetMs,
    pauseForMutation,
    resumeAfterMutation,
    stopSync: stopPolling,
  } = useRoomRealtime({
    code: snapshot.code,
    enabled: snapshot.status !== "closed",
    isMutatingRef: mutatingRef,
    requestSeqRef,
    latestSnapshotRef,
    onSnapshot: (next) => applySnapshot(next, { fromPoll: true }),
    onTerminal: handleTerminalOutcome,
    onSyncIssueChange: (issue) => setSyncIssue((current) => (current === issue ? current : issue)),
  });

  // Automatically transition all room participants into the competitive match arena
  // as soon as realtime updates or HTTP polling report an active match.
  useEffect(() => {
    const matchId = snapshot.activeMatchId;
    const matchStatus = snapshot.activeMatchStatus;
    if (
      snapshot.status === "in_progress" &&
      matchId &&
      (matchStatus === "countdown" || matchStatus === "active" || matchStatus === "finalizing") &&
      navigatedMatchRef.current !== matchId
    ) {
      navigatedMatchRef.current = matchId;
      stopPolling();
      router.push(`/matches/${matchId}`);
    }
  }, [router, snapshot.activeMatchId, snapshot.activeMatchStatus, snapshot.status, stopPolling]);

  const busy = busyAction !== null;

  async function syncLatestSnapshot(seq: number, fallbackMessage: string) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), ROOM_POLL_TIMEOUT_MS);
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(snapshot.code)}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (seq !== requestSeqRef.current) return;

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      if (seq !== requestSeqRef.current) return;

      const outcome = parseRoomPollResponse(response.status, body);
      if (outcome.kind === "ok") {
        applySnapshot(outcome.snapshot);
        setError(fallbackMessage);
        return;
      }
      if (outcome.kind !== "transient_error") {
        stopPolling();
        handleTerminalOutcome(outcome);
        return;
      }
    } catch {
      // Keep the action feedback visible even if snapshot refresh fails.
    } finally {
      clearTimeout(timeoutId);
    }
    if (seq === requestSeqRef.current) setError(fallbackMessage);
  }

  async function runMutation<T>(
    kind: Exclude<BusyAction, null>,
    execute: () => Promise<T>,
    onResult: (result: T, seq: number) => Promise<void> | void,
    fallbackError: string,
  ) {
    if (mutatingRef.current) return;
    mutatingRef.current = true;
    const seq = ++requestSeqRef.current;
    pauseForMutation();
    setBusyAction(kind);
    setError(null);
    setFeedback(null);

    try {
      const result = await execute();
      if (seq !== requestSeqRef.current) return;
      await onResult(result, seq);
    } catch {
      if (seq === requestSeqRef.current) setError(fallbackError);
    } finally {
      if (seq === requestSeqRef.current) {
        mutatingRef.current = false;
        setBusyAction(null);
        resumeAfterMutation();
      }
    }
  }

  async function copyText(target: "code" | "link", value: string) {
    setCopyError(null);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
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

  function handleToggleReady() {
    const nextReady = !snapshot.viewer.isReady;
    void runMutation(
      "ready",
      () => toggleReadyAction({ code: snapshot.code, isReady: nextReady }),
      async (result, seq) => {
        switch (result.status) {
          case "updated":
            applySnapshot(result.snapshot);
            setFeedback(nextReady ? "You are marked ready." : "Ready status cleared.");
            return;
          case "forbidden":
            await syncLatestSnapshot(seq, "Room roles changed. Hosts do not use the ready toggle.");
            return;
          case "not_waiting":
            await syncLatestSnapshot(seq, "The room is no longer in the waiting lobby.");
            return;
          case "closed":
          case "kicked":
          case "not_member":
          case "not_found":
            stopPolling();
            router.refresh();
            return;
          case "invalid":
            setError(result.error);
            return;
        }
      },
      "Could not update your ready status right now. Try again.",
    );
  }

  async function handleSaveSettings(input: {
    name: string;
    mode: RoomMode;
    maxPlayers: number;
    modeChanged: boolean;
  }): Promise<RoomSettingsValues | null> {
    let savedValues: RoomSettingsValues | null = null;
    await runMutation(
      "settings",
      () =>
        updateRoomSettingsAction({
          code: snapshot.code,
          name: input.name,
          mode: input.mode,
          maxPlayers: input.maxPlayers,
        }),
      async (result, seq) => {
        switch (result.status) {
          case "updated":
            applySnapshot(result.snapshot);
            savedValues = {
              name: result.snapshot.name,
              mode: result.snapshot.mode,
              maxPlayers: result.snapshot.maxPlayers,
            };
            setFeedback(
              input.modeChanged
                ? "Room settings saved. Game mode changed, so player readiness was reset."
                : "Room settings saved.",
            );
            return;
          case "capacity_too_small":
            await syncLatestSnapshot(
              seq,
              `Cannot lower max players below the current count (${result.activeCount}). Room state refreshed.`,
            );
            return;
          case "forbidden":
            await syncLatestSnapshot(seq, "Only the current host can update room settings.");
            return;
          case "not_waiting":
            await syncLatestSnapshot(
              seq,
              "Settings can only be edited while waiting in the lobby.",
            );
            return;
          case "closed":
          case "kicked":
          case "not_member":
          case "not_found":
            stopPolling();
            router.refresh();
            return;
          case "invalid":
            setError(result.error);
            return;
        }
      },
      "Could not save room settings right now. Try again.",
    );
    return savedValues;
  }

  function handleConfirmKick(member: RoomMemberSnapshot) {
    setConfirmState(null);
    void runMutation(
      "kick",
      () => kickMemberAction({ code: snapshot.code, targetUserId: member.userId }),
      async (result, seq) => {
        switch (result.status) {
          case "kicked":
            if (result.snapshot) {
              applySnapshot(result.snapshot);
              setFeedback(`${member.displayName} was removed from the room.`);
            } else {
              stopPolling();
              router.refresh();
            }
            return;
          case "target_not_member":
            await syncLatestSnapshot(
              seq,
              `${member.displayName} is no longer in the room. Roster refreshed.`,
            );
            return;
          case "forbidden":
            await syncLatestSnapshot(seq, "Only the current host can kick players.");
            return;
          case "not_waiting":
            await syncLatestSnapshot(seq, "Players can only be kicked while waiting in the lobby.");
            return;
          case "closed":
          case "not_member":
          case "not_found":
            stopPolling();
            router.refresh();
            return;
          case "invalid":
            setError(result.error);
            return;
        }
      },
      "Could not remove that player right now. Try again.",
    );
  }

  function handleConfirmTransfer(member: RoomMemberSnapshot) {
    setConfirmState(null);
    void runMutation(
      "transfer",
      () => transferHostAction({ code: snapshot.code, targetUserId: member.userId }),
      async (result, seq) => {
        switch (result.status) {
          case "transferred":
            applySnapshot(result.snapshot);
            setFeedback(`Host role transferred to ${member.displayName}.`);
            return;
          case "target_not_member":
            await syncLatestSnapshot(
              seq,
              `${member.displayName} is no longer in the room. Roster refreshed.`,
            );
            return;
          case "forbidden":
            await syncLatestSnapshot(seq, "Only the current host can transfer host controls.");
            return;
          case "not_waiting":
            await syncLatestSnapshot(
              seq,
              "Host transfer is only available while waiting in the lobby.",
            );
            return;
          case "closed":
          case "kicked":
          case "not_member":
          case "not_found":
            stopPolling();
            router.refresh();
            return;
          case "invalid":
            setError(result.error);
            return;
        }
      },
      "Could not transfer host right now. Try again.",
    );
  }

  function handleStartMatch() {
    if (!isCompetitiveModeSupported(snapshot.mode)) {
      if (allowLegacyStaging) {
        void runMutation(
          "start",
          () => startRoomAction({ code: snapshot.code }),
          async (result, seq) => {
            if (result.status === "started") {
              applySnapshot(result.snapshot);
            } else {
              await syncLatestSnapshot(
                seq,
                result.status === "invalid" ? result.error : "Could not stage match.",
              );
            }
          },
          "Could not stage match right now.",
        );
        return;
      }
      setError("Only Code Rush is playable right now. Switch the room mode to Code Rush to start.");
      return;
    }

    void runMutation(
      "start",
      async () => {
        const response = await fetch("/api/matches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ roomCode: snapshot.code }),
        });
        let body: Record<string, unknown>;
        try {
          body = (await response.json()) as Record<string, unknown>;
        } catch {
          body = {};
        }
        return { httpStatus: response.status, body };
      },
      async ({ httpStatus, body }, seq) => {
        const status = typeof body.status === "string" ? body.status : "unknown";
        const message =
          typeof body.error === "string" ? body.error : "Could not start the competitive match.";

        if (httpStatus === 201 && status === "ok") {
          const matchObj = body.match as { id?: string } | undefined;
          if (matchObj?.id) {
            navigatedMatchRef.current = matchObj.id;
            stopPolling();
            router.push(`/matches/${matchObj.id}`);
            return;
          }
        }

        if (status === "match_already_active" && typeof body.activeMatchId === "string") {
          navigatedMatchRef.current = body.activeMatchId;
          stopPolling();
          router.push(`/matches/${body.activeMatchId}`);
          return;
        }

        if (status === "execution_unavailable" || status === "insufficient_problems") {
          setError(message);
          return;
        }

        if (status === "unauthorized") {
          stopPolling();
          router.push("/login");
          return;
        }

        if (
          status === "closed" ||
          status === "kicked" ||
          status === "not_member" ||
          status === "not_found"
        ) {
          stopPolling();
          router.refresh();
          return;
        }

        if (
          status === "not_enough_players" ||
          status === "too_many_players" ||
          status === "players_not_ready" ||
          status === "forbidden" ||
          status === "not_waiting"
        ) {
          await syncLatestSnapshot(seq, message);
          return;
        }

        setError(message);
      },
      "Could not start the match right now. Try again.",
    );
  }

  function handleReturnToLobby() {
    void runMutation(
      "return",
      () => returnToLobbyAction({ code: snapshot.code }),
      async (result, seq) => {
        switch (result.status) {
          case "returned":
            applySnapshot(result.snapshot);
            setFeedback("Returned to the waiting lobby. Player readiness has been reset.");
            return;
          case "forbidden":
            await syncLatestSnapshot(seq, "Only the current host can return the room to lobby.");
            return;
          case "not_in_progress":
            await syncLatestSnapshot(seq, "The room is already back in the waiting lobby.");
            return;
          case "match_in_progress":
            await syncLatestSnapshot(
              seq,
              "Finish or cancel the active competitive match before returning to the lobby.",
            );
            return;
          case "closed":
          case "kicked":
          case "not_member":
          case "not_found":
            stopPolling();
            router.refresh();
            return;
          case "invalid":
            setError(result.error);
            return;
        }
      },
      "Could not return to the lobby right now. Try again.",
    );
  }

  function handleConfirmClose() {
    setConfirmState(null);
    void runMutation(
      "close",
      () => closeRoomAction({ code: snapshot.code }),
      async (result, seq) => {
        switch (result.status) {
          case "closed":
            stopPolling();
            router.push("/rooms");
            router.refresh();
            return;
          case "forbidden":
            await syncLatestSnapshot(seq, "Only the current host can close this room.");
            return;
          case "match_in_progress":
            await syncLatestSnapshot(
              seq,
              "An active or finalizing competitive match cannot be closed by the host.",
            );
            return;
          case "kicked":
          case "not_member":
          case "not_found":
            stopPolling();
            router.refresh();
            return;
          case "invalid":
            setError(result.error);
            return;
        }
      },
      "Could not close the room right now. Try again.",
    );
  }

  function handleLeave() {
    void runMutation(
      "leave",
      () => leaveRoomAction({ code: snapshot.code }),
      (result) => {
        if (
          result.status === "left" ||
          result.status === "closed" ||
          result.status === "not_found"
        ) {
          stopPolling();
          router.push("/rooms");
          router.refresh();
          return;
        }
        if (result.status === "kicked" || result.status === "not_member") {
          stopPolling();
          router.refresh();
          return;
        }
        if (result.status === "invalid") {
          setError(result.error);
        }
      },
      "Could not leave the room right now. Try again.",
    );
  }

  const dialog =
    confirmState?.kind === "kick" ? (
      <Dialog
        title={`Kick ${confirmState.member.displayName}?`}
        descriptionId="room-confirm-desc"
        onDismiss={() => setConfirmState(null)}
        confirmation={{
          continueLabel: "Cancel",
          leaveLabel: "Kick player",
          onLeave: () => handleConfirmKick(confirmState.member),
        }}
      >
        <p id="room-confirm-desc">
          <strong>{confirmState.member.displayName}</strong> (@{confirmState.member.username}) will
          be removed from this lobby and will not be able to rejoin.
        </p>
      </Dialog>
    ) : confirmState?.kind === "transfer" ? (
      <Dialog
        title={`Transfer host to ${confirmState.member.displayName}?`}
        descriptionId="room-confirm-desc"
        onDismiss={() => setConfirmState(null)}
        confirmation={{
          continueLabel: "Cancel",
          leaveLabel: "Transfer host",
          onLeave: () => handleConfirmTransfer(confirmState.member),
        }}
      >
        <p id="room-confirm-desc">
          <strong>{confirmState.member.displayName}</strong> will receive host controls (settings,
          kicking, starting, and closing). You will become a regular player.
        </p>
      </Dialog>
    ) : confirmState?.kind === "close" ? (
      <Dialog
        title={`Close ${snapshot.name}?`}
        descriptionId="room-confirm-desc"
        onDismiss={() => setConfirmState(null)}
        confirmation={{
          continueLabel: "Cancel",
          leaveLabel: "Close room",
          onLeave: handleConfirmClose,
        }}
      >
        <p id="room-confirm-desc">
          Closing room <strong>{snapshot.formattedCode}</strong> releases all active players and
          cannot be undone.
        </p>
      </Dialog>
    ) : null;

  if (snapshot.status === "in_progress") {
    return (
      <>
        <RoomStagedView
          snapshot={snapshot}
          connectionState={connectionState}
          presenceAvailable={presenceAvailable}
          presenceByUser={presenceByUser}
          clockOffsetMs={clockOffsetMs}
          busy={busy}
          returning={busyAction === "return"}
          leaving={busyAction === "leave"}
          closing={busyAction === "close"}
          feedback={feedback}
          error={error}
          syncIssue={syncIssue}
          onReturnToLobby={handleReturnToLobby}
          onRequestClose={() => setConfirmState({ kind: "close" })}
          onLeave={handleLeave}
        />
        {dialog}
      </>
    );
  }

  const mode = getRoomModeMeta(snapshot.mode);
  const ModeIcon = mode.icon;
  const openSlots = Math.max(0, snapshot.maxPlayers - snapshot.members.length);
  const blockerText = startBlockerMessage(snapshot.startBlocker, snapshot.minPlayers);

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
            <RoomConnectionBadge state={connectionState} />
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

      {syncIssue && (
        <p className="room-sync-banner" role="status" aria-live="polite">
          <WifiOff size={16} aria-hidden="true" />
          <span>{syncIssue}</span>
        </p>
      )}

      {feedback && (
        <p className="room-feedback-banner" role="status" aria-live="polite">
          <CheckCircle2 size={16} aria-hidden="true" />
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
              const canManageMember = snapshot.viewer.isHost && !member.isHost;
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
                        {!member.isHost && (
                          <span
                            className="room-ready-badge"
                            data-ready={member.isReady ? "true" : "false"}
                          >
                            {member.isReady ? (
                              <CheckCircle2 size={13} aria-hidden="true" />
                            ) : (
                              <Circle size={13} aria-hidden="true" />
                            )}
                            {member.isReady ? "Ready" : "Not ready"}
                          </span>
                        )}
                      </div>
                      <p className="room-member-sub">
                        @{member.username} · {languages[member.language]} ·{" "}
                        {skills[member.skillClassification]}
                      </p>
                    </div>
                  </div>

                  {canManageMember && (
                    <div className="room-member-actions">
                      <Button
                        variant="quiet"
                        className="room-compact-btn"
                        disabled={busy}
                        aria-label={`Transfer host to ${member.displayName}`}
                        onClick={() => setConfirmState({ kind: "transfer", member })}
                      >
                        <Crown size={15} aria-hidden="true" />
                        Make host
                      </Button>
                      <Button
                        variant="quiet"
                        className="room-compact-btn room-danger-action"
                        disabled={busy}
                        aria-label={`Kick ${member.displayName}`}
                        onClick={() => setConfirmState({ kind: "kick", member })}
                      >
                        <UserMinus size={15} aria-hidden="true" />
                        Kick
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}

            {Array.from({ length: openSlots }, (_, index) => (
              <li key={`open-${index}`} className="room-member-row room-member-open">
                <span>Open player slot</span>
              </li>
            ))}
          </ul>

          <div className="room-start-bar">
            {!isCompetitiveModeSupported(snapshot.mode) ? (
              <p className="room-inline-notice" role="status">
                <AlertCircle size={16} aria-hidden="true" />
                <span>
                  {mode.name} is an upcoming mode and is not yet playable. Switch the room mode to{" "}
                  <strong>Code Rush</strong> to start a live match.
                </span>
              </p>
            ) : !competitiveExecution.enabled ? (
              <p className="room-inline-notice" role="status">
                <AlertCircle size={16} aria-hidden="true" />
                <span>
                  {competitiveExecution.message ??
                    "Competitive matches require genuine isolated code execution, which is currently disabled."}
                </span>
              </p>
            ) : snapshot.canStart ? (
              <p className="room-eligibility-ready" role="status">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>
                  {snapshot.viewer.isHost
                    ? "All players are ready. Start Code Rush to launch the 5-second countdown."
                    : "All players are ready. Waiting for the host to start Code Rush."}
                </span>
              </p>
            ) : (
              <p className="room-inline-notice" role="status">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{blockerText}</span>
              </p>
            )}

            <div className="room-action-row">
              {snapshot.viewer.isHost ? (
                <Button
                  onClick={handleStartMatch}
                  loading={busyAction === "start"}
                  disabled={
                    busy ||
                    !snapshot.canStart ||
                    !isCompetitiveModeSupported(snapshot.mode) ||
                    !competitiveExecution.enabled
                  }
                >
                  <Play size={17} aria-hidden="true" />
                  {busyAction === "start" ? "Starting match..." : "Start match"}
                </Button>
              ) : (
                <Button
                  variant={snapshot.viewer.isReady ? "secondary" : "primary"}
                  onClick={handleToggleReady}
                  loading={busyAction === "ready"}
                  disabled={busy}
                >
                  {snapshot.viewer.isReady ? (
                    <Circle size={17} aria-hidden="true" />
                  ) : (
                    <CheckCircle2 size={17} aria-hidden="true" />
                  )}
                  {busyAction === "ready"
                    ? "Updating..."
                    : snapshot.viewer.isReady
                      ? "Cancel ready"
                      : "Ready up"}
                </Button>
              )}
            </div>
          </div>
        </section>

        <aside
          className="dashboard-panel room-sidebar-panel"
          aria-labelledby="room-details-heading"
        >
          {snapshot.viewer.isHost ? (
            <>
              <h2 id="room-details-heading">Host settings</h2>
              <RoomSettingsForm
                snapshot={snapshot}
                busy={busy}
                saving={busyAction === "settings"}
                onSave={handleSaveSettings}
              />
            </>
          ) : (
            <>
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
                  <dd>Player</dd>
                </div>
              </dl>
              <p className="dashboard-note">
                Lobby updates synchronize automatically while this tab is active.
              </p>
            </>
          )}

          <div className="room-action-row room-sidebar-actions">
            {snapshot.viewer.isHost && (
              <Button
                variant="secondary"
                className="room-danger-btn"
                onClick={() => setConfirmState({ kind: "close" })}
                loading={busyAction === "close"}
                disabled={busy}
              >
                <XCircle size={17} aria-hidden="true" />
                {busyAction === "close" ? "Closing room..." : "Close room"}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={handleLeave}
              loading={busyAction === "leave"}
              disabled={busy}
            >
              <LogOut size={17} aria-hidden="true" />
              {busyAction === "leave" ? "Leaving room..." : "Leave room"}
            </Button>
            <ButtonLink href="/rooms" variant="quiet">
              Rooms hub
            </ButtonLink>
          </div>
        </aside>
      </div>

      {dialog}
    </div>
  );
}
