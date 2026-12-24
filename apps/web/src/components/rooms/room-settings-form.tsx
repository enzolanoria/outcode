"use client";

import { useState } from "react";
import { AlertCircle, Check, RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { modes } from "@/config/content";
import {
  ROOM_MAX_PLAYERS,
  ROOM_MIN_PLAYERS,
  ROOM_NAME_MAX_LENGTH,
  type RoomMode,
  type RoomSnapshot,
} from "@/config/rooms";
import {
  createHostSettingsDraft,
  reconcileHostSettingsDraft,
  updateHostSettingsDraftField,
  type HostSettingsDraft,
  type RoomSettingsValues,
} from "@/lib/rooms/sync";

const PLAYER_COUNT_OPTIONS = Array.from(
  { length: ROOM_MAX_PLAYERS - ROOM_MIN_PLAYERS + 1 },
  (_, index) => ROOM_MIN_PLAYERS + index,
);

export function RoomSettingsForm({
  snapshot,
  busy,
  saving,
  onSave,
}: {
  snapshot: RoomSnapshot;
  busy: boolean;
  saving: boolean;
  onSave: (input: {
    name: string;
    mode: RoomMode;
    maxPlayers: number;
    modeChanged: boolean;
  }) => Promise<RoomSettingsValues | null>;
}) {
  const serverValues: RoomSettingsValues = {
    name: snapshot.name,
    mode: snapshot.mode,
    maxPlayers: snapshot.maxPlayers,
  };

  const [draftState, setDraftState] = useState<HostSettingsDraft>(() =>
    createHostSettingsDraft(serverValues),
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const draft = reconcileHostSettingsDraft(draftState, serverValues);
  const { name, mode, maxPlayers } = draft.values;
  const trimmedName = name.trim();
  const activeCount = snapshot.members.length;
  const modeChanged = mode !== serverValues.mode;
  const hasChanges =
    trimmedName !== serverValues.name ||
    mode !== serverValues.mode ||
    maxPlayers !== serverValues.maxPlayers;
  const capacityTooSmall = maxPlayers < activeCount;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasChanges || busy) return;

    if (!trimmedName) {
      setValidationError("Enter a room name.");
      return;
    }
    if (capacityTooSmall) {
      setValidationError(`Maximum players cannot be lower than current players (${activeCount}).`);
      return;
    }

    setValidationError(null);
    const saved = await onSave({ name: trimmedName, mode, maxPlayers, modeChanged });
    if (saved) {
      setDraftState(createHostSettingsDraft(saved));
    }
  }

  return (
    <form className="account-form room-form" onSubmit={handleSubmit} noValidate>
      {draft.conflict && (
        <div className="room-conflict-notice" role="status" aria-live="polite">
          <div className="room-conflict-text">
            <AlertCircle size={16} aria-hidden="true" />
            <span>
              Room settings changed elsewhere while you were editing. Load the latest settings or
              save to keep your draft.
            </span>
          </div>
          <Button
            variant="quiet"
            className="room-compact-btn"
            disabled={busy}
            onClick={() => {
              setDraftState(createHostSettingsDraft(serverValues));
              setValidationError(null);
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            Load latest settings
          </Button>
        </div>
      )}

      <div className="form-field">
        <label htmlFor="settings-room-name">Room name</label>
        <input
          id="settings-room-name"
          name="name"
          type="text"
          maxLength={ROOM_NAME_MAX_LENGTH}
          value={name}
          onChange={(e) => {
            setDraftState(updateHostSettingsDraftField(draft, "name", e.target.value));
            if (validationError) setValidationError(null);
          }}
          disabled={busy}
          aria-invalid={Boolean(validationError && !trimmedName)}
        />
      </div>

      <fieldset className="form-field" disabled={busy}>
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
                  name="settings-mode"
                  value={item.id}
                  checked={selected}
                  onChange={() =>
                    setDraftState(updateHostSettingsDraftField(draft, "mode", item.id))
                  }
                />
                <span className="room-mode-option-head">
                  <Icon size={17} aria-hidden="true" />
                  <strong>{item.name}</strong>
                  {selected && <Check size={15} className="room-mode-check" aria-hidden="true" />}
                </span>
                <span className="room-mode-option-meta">
                  {item.format} · {item.style}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {modeChanged && (
        <p className="room-inline-notice" role="status">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Changing the game mode will reset all players&apos; ready status.</span>
        </p>
      )}

      <div className="form-field">
        <label htmlFor="settings-room-capacity">Maximum players</label>
        <select
          id="settings-room-capacity"
          name="maxPlayers"
          value={maxPlayers}
          onChange={(e) => {
            setDraftState(
              updateHostSettingsDraftField(draft, "maxPlayers", Number(e.target.value)),
            );
            if (validationError) setValidationError(null);
          }}
          disabled={busy}
          aria-invalid={capacityTooSmall}
        >
          {PLAYER_COUNT_OPTIONS.map((count) => (
            <option key={count} value={count} disabled={count < activeCount}>
              {count} players{count < activeCount ? " (below current count)" : ""}
            </option>
          ))}
        </select>
      </div>

      {validationError && (
        <p className="form-error email-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{validationError}</span>
        </p>
      )}

      <Button
        type="submit"
        variant="secondary"
        loading={saving}
        disabled={!hasChanges || busy || !trimmedName || capacityTooSmall}
      >
        <Save size={17} aria-hidden="true" />
        {saving ? "Saving settings..." : "Save settings"}
      </Button>
    </form>
  );
}
