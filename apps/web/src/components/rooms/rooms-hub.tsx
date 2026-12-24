"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowUpRight, Check, Clock, LogOut, Plus, Search, Users } from "lucide-react";
import { createRoomAction, leaveRoomAction, lookupRoomAction } from "@/app/(account)/rooms/actions";
import { Button, ButtonLink } from "@/components/ui/primitives";
import { modes } from "@/config/content";
import {
  defaultRoomName,
  formatRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_DEFAULT_MAX_PLAYERS,
  ROOM_MAX_PLAYERS,
  ROOM_MIN_PLAYERS,
  ROOM_NAME_MAX_LENGTH,
  type RoomJoinPreview,
  type RoomMode,
  type RoomStatus,
} from "@/config/rooms";
import {
  formatRetryMessage,
  formatRoomCodeInput,
  getRoomModeMeta,
  ROOM_STATUS_LABELS,
} from "./room-helpers";
import { RoomInvitePreviewCard } from "./room-invite-preview";

type ActiveRoomSummary = {
  code: string;
  formattedCode: string;
  name: string;
  mode: RoomMode;
  status: RoomStatus;
};

const PLAYER_COUNT_OPTIONS = Array.from(
  { length: ROOM_MAX_PLAYERS - ROOM_MIN_PLAYERS + 1 },
  (_, index) => ROOM_MIN_PLAYERS + index,
);

export function RoomsHub({
  displayName,
  initialActiveRoom,
}: {
  displayName: string;
  initialActiveRoom: ActiveRoomSummary | null;
}) {
  const router = useRouter();
  const [leftRoomCode, setLeftRoomCode] = useState<string | null>(null);
  const activeRoom =
    initialActiveRoom && initialActiveRoom.code !== leftRoomCode ? initialActiveRoom : null;

  // Active-room leave state
  const leavingRef = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  // Create room form state
  const creatingRef = useRef(false);
  const [roomName, setRoomName] = useState("");
  const [mode, setMode] = useState<RoomMode>("rush");
  const [maxPlayers, setMaxPlayers] = useState<number>(ROOM_DEFAULT_MAX_PLAYERS);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createConflictCode, setCreateConflictCode] = useState<string | null>(null);

  // Join room lookup state
  const lookingUpRef = useRef(false);
  const [codeInput, setCodeInput] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [alreadyMemberCode, setAlreadyMemberCode] = useState<string | null>(null);
  const [preview, setPreview] = useState<RoomJoinPreview | null>(null);

  const placeholderName = defaultRoomName(displayName);

  async function handleLeaveActiveRoom() {
    if (!activeRoom || leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    setLeaveError(null);

    try {
      const result = await leaveRoomAction({ code: activeRoom.code });
      if (result.status === "left" || result.status === "closed" || result.status === "not_found") {
        setLeftRoomCode(activeRoom.code);
        setCreateConflictCode(null);
        setPreview((current) => (current ? { ...current, viewerActiveRoomCode: null } : current));
        router.refresh();
      } else if (result.status === "invalid") {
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

  async function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creatingRef.current || activeRoom) return;
    creatingRef.current = true;
    setCreating(true);
    setCreateError(null);
    setCreateConflictCode(null);

    try {
      const trimmed = roomName.trim();
      const result = await createRoomAction({
        ...(trimmed ? { name: trimmed } : {}),
        mode,
        maxPlayers,
      });

      switch (result.status) {
        case "created":
          router.push(`/rooms/${result.snapshot.code}`);
          router.refresh();
          return;
        case "already_in_room":
          setCreateConflictCode(result.activeRoomCode);
          setCreateError(
            `You already have an active room (${formatRoomCode(result.activeRoomCode)}). Leave it before creating another.`,
          );
          router.refresh();
          break;
        case "invalid":
          setCreateError(result.error);
          break;
        case "rate_limited":
          setCreateError(formatRetryMessage(result.retryAfterSeconds));
          break;
        case "code_unavailable":
          setCreateError("Could not allocate a unique room code. Please try again.");
          break;
        case "profile_required":
          router.push("/onboarding");
          return;
      }
    } catch {
      setCreateError("Could not create the room right now. Try again.");
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  async function handleLookupSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lookingUpRef.current) return;

    const normalized = normalizeRoomCode(codeInput);
    setLookupError(null);
    setAlreadyMemberCode(null);
    setPreview(null);

    if (!isValidRoomCode(normalized)) {
      setLookupError(
        "Enter a valid 6-character code (letters and numbers; 0, O, 1, I, and L are not used).",
      );
      return;
    }

    lookingUpRef.current = true;
    setLookingUp(true);

    try {
      const result = await lookupRoomAction({ code: normalized });
      switch (result.status) {
        case "preview":
          setPreview(result.preview);
          break;
        case "already_member":
          setAlreadyMemberCode(result.code);
          break;
        case "not_found":
          setLookupError("No active room matches that code. Check the code and try again.");
          break;
        case "closed":
          setLookupError("That room has already closed.");
          break;
        case "kicked":
          setLookupError("You were removed from that room and cannot rejoin.");
          break;
        case "rate_limited":
          setLookupError(formatRetryMessage(result.retryAfterSeconds));
          break;
        case "invalid":
          setLookupError(result.error);
          break;
      }
    } catch {
      setLookupError("Could not look up that room right now. Try again.");
    } finally {
      lookingUpRef.current = false;
      setLookingUp(false);
    }
  }

  const activeModeMeta = activeRoom ? getRoomModeMeta(activeRoom.mode) : null;
  const ActiveModeIcon = activeModeMeta?.icon;

  return (
    <div className="rooms-hub">
      {activeRoom && activeModeMeta && ActiveModeIcon && (
        <section
          className={`room-active-banner ${activeRoom.mode}`}
          aria-labelledby="active-room-heading"
        >
          <div className="room-active-summary">
            <div className="dashboard-card-top">
              <span className="room-code-badge">{activeRoom.formattedCode}</span>
              <span className="room-status-pill" data-status={activeRoom.status}>
                <Clock size={14} aria-hidden="true" />
                {ROOM_STATUS_LABELS[activeRoom.status]}
              </span>
            </div>
            <h2 id="active-room-heading">Active room: {activeRoom.name}</h2>
            <p className="room-mode-inline">
              <ActiveModeIcon size={16} aria-hidden="true" />
              <span>
                {activeModeMeta.name} · {activeModeMeta.format} · You can be in one active room at a
                time.
              </span>
            </p>
            {leaveError && (
              <p className="form-error email-error" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{leaveError}</span>
              </p>
            )}
          </div>
          <div className="room-action-row">
            <ButtonLink href={`/rooms/${activeRoom.code}`}>
              Return to room <ArrowUpRight size={18} aria-hidden="true" />
            </ButtonLink>
            <Button variant="secondary" onClick={handleLeaveActiveRoom} loading={leaving}>
              <LogOut size={17} aria-hidden="true" />
              {leaving ? "Leaving..." : "Leave room"}
            </Button>
          </div>
        </section>
      )}

      <div className="rooms-hub-grid">
        <section
          className="dashboard-panel room-hub-panel"
          id="create-room"
          aria-labelledby="create-room-heading"
        >
          <div className="dashboard-card-top">
            <span className="dashboard-icon">
              <Plus size={24} aria-hidden="true" />
            </span>
            <span className="dashboard-status">Private lobby</span>
          </div>
          <div>
            <h2 id="create-room-heading">Create a room</h2>
            <p>Configure a private lobby and share its six-character code with friends.</p>
          </div>

          <form className="account-form room-form" onSubmit={handleCreateSubmit} noValidate>
            <div className="form-field">
              <label htmlFor="create-room-name">Room name (optional)</label>
              <input
                id="create-room-name"
                name="name"
                type="text"
                maxLength={ROOM_NAME_MAX_LENGTH}
                placeholder={placeholderName}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                disabled={creating || Boolean(activeRoom)}
                aria-describedby="create-room-name-hint"
              />
              <span id="create-room-name-hint" className="form-hint">
                Leave blank to use &ldquo;{placeholderName}&rdquo;. Up to {ROOM_NAME_MAX_LENGTH}{" "}
                characters.
              </span>
            </div>

            <fieldset className="form-field" disabled={creating || Boolean(activeRoom)}>
              <legend>Game mode</legend>
              <div className="room-mode-picker">
                {modes.map((item) => {
                  const Icon = item.icon;
                  const selected = mode === item.id;
                  return (
                    <label
                      key={item.id}
                      className={`room-mode-option ${item.id}`}
                      data-selected={selected}
                    >
                      <input
                        type="radio"
                        name="mode"
                        value={item.id}
                        checked={selected}
                        onChange={() => setMode(item.id)}
                      />
                      <span className="room-mode-option-head">
                        <Icon size={17} aria-hidden="true" />
                        <strong>{item.name}</strong>
                        {selected && (
                          <Check size={15} className="room-mode-check" aria-hidden="true" />
                        )}
                      </span>
                      <span className="room-mode-option-meta">
                        {item.format} · {item.style}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="form-field">
              <label htmlFor="create-room-capacity">Maximum players</label>
              <select
                id="create-room-capacity"
                name="maxPlayers"
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                disabled={creating || Boolean(activeRoom)}
              >
                {PLAYER_COUNT_OPTIONS.map((count) => (
                  <option key={count} value={count}>
                    {count} players
                  </option>
                ))}
              </select>
            </div>

            {activeRoom && (
              <p className="room-inline-notice" role="status">
                <AlertCircle size={16} aria-hidden="true" />
                <span>Leave your active room above to create a new one.</span>
              </p>
            )}

            {createError && (
              <p className="form-error email-error" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>
                  {createError}{" "}
                  {createConflictCode && (
                    <a className="room-inline-link" href={`/rooms/${createConflictCode}`}>
                      Open {formatRoomCode(createConflictCode)}
                    </a>
                  )}
                </span>
              </p>
            )}

            <Button type="submit" loading={creating} disabled={Boolean(activeRoom)}>
              <Plus size={18} aria-hidden="true" />
              {creating ? "Creating room..." : "Create room"}
            </Button>
          </form>
        </section>

        <section
          className="dashboard-panel room-hub-panel"
          id="join-room"
          aria-labelledby="join-room-heading"
        >
          <div className="dashboard-card-top">
            <span className="dashboard-icon">
              <Users size={24} aria-hidden="true" />
            </span>
            <span className="dashboard-status">Invite code</span>
          </div>
          <div>
            <h2 id="join-room-heading">Join a room</h2>
            <p>Enter a six-character invitation code to preview room details before joining.</p>
          </div>

          <form className="account-form room-form" onSubmit={handleLookupSubmit} noValidate>
            <div className="form-field">
              <label htmlFor="join-room-code">Room code</label>
              <input
                id="join-room-code"
                name="code"
                type="text"
                inputMode="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="K7M-9P2"
                maxLength={7}
                className="room-code-input"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(formatRoomCodeInput(e.target.value));
                  if (lookupError) setLookupError(null);
                }}
                aria-invalid={Boolean(lookupError)}
                aria-describedby="join-room-code-hint"
                disabled={lookingUp}
              />
              <span id="join-room-code-hint" className="form-hint">
                Formats automatically as XXX-XXX. Ambiguous characters (0, O, 1, I, L) are excluded.
              </span>
            </div>

            {lookupError && (
              <p className="form-error email-error" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{lookupError}</span>
              </p>
            )}

            <Button type="submit" variant="secondary" loading={lookingUp}>
              <Search size={18} aria-hidden="true" />
              {lookingUp ? "Looking up room..." : "Look up room"}
            </Button>
          </form>

          {alreadyMemberCode && (
            <div className="room-preview-card" aria-live="polite">
              <p className="room-inline-notice">
                <Check size={16} aria-hidden="true" />
                <span>
                  You are already a member of room{" "}
                  <strong>{formatRoomCode(alreadyMemberCode)}</strong>.
                </span>
              </p>
              <div className="room-action-row">
                <ButtonLink href={`/rooms/${alreadyMemberCode}`}>
                  Return to room <ArrowUpRight size={18} aria-hidden="true" />
                </ButtonLink>
              </div>
            </div>
          )}

          {preview && (
            <RoomInvitePreviewCard
              key={preview.code}
              preview={preview}
              onClear={() => {
                setPreview(null);
                setLookupError(null);
              }}
            />
          )}

          {!preview && !alreadyMemberCode && (
            <p className="dashboard-note">
              Looking up a room shows only its title, mode, status, and occupancy before you choose
              to join.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
