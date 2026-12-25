import {
  ROOM_MODES,
  ROOM_STATUSES,
  type RoomMemberSnapshot,
  type RoomMode,
  type RoomSnapshot,
} from "../../config/rooms";

export const ROOM_POLL_INTERVAL_MS = 2_500;
export const ROOM_POLL_MAX_BACKOFF_MS = 10_000;
export const ROOM_POLL_TIMEOUT_MS = 8_000;

export type RoomSettingsValues = {
  name: string;
  mode: RoomMode;
  maxPlayers: number;
};

export type HostSettingsDraft = {
  values: RoomSettingsValues;
  dirty: { name: boolean; mode: boolean; maxPlayers: boolean };
  base: RoomSettingsValues;
  conflict: boolean;
};

export type RoomConfirmDialogState =
  | { kind: "kick"; member: RoomMemberSnapshot }
  | { kind: "transfer"; member: RoomMemberSnapshot }
  | { kind: "close" }
  | null;

export type RoomPollOutcome =
  | { kind: "ok"; snapshot: RoomSnapshot }
  | { kind: "closed" }
  | { kind: "access_revoked"; reason: "kicked" | "not_member" }
  | { kind: "not_found" }
  | { kind: "unauthorized" }
  | { kind: "profile_required" }
  | { kind: "transient_error" };

export function nextPollDelayMs(consecutiveFailures: number): number {
  if (consecutiveFailures <= 0) return ROOM_POLL_INTERVAL_MS;
  const scaled = ROOM_POLL_INTERVAL_MS * 2 ** Math.min(consecutiveFailures, 3);
  return Math.min(scaled, ROOM_POLL_MAX_BACKOFF_MS);
}

export function areRoomSnapshotsEqual(a: RoomSnapshot, b: RoomSnapshot): boolean {
  if (a === b) return true;
  if (
    a.id !== b.id ||
    a.code !== b.code ||
    a.name !== b.name ||
    a.mode !== b.mode ||
    a.status !== b.status ||
    a.maxPlayers !== b.maxPlayers ||
    a.minPlayers !== b.minPlayers ||
    a.version !== b.version ||
    a.hostUserId !== b.hostUserId ||
    a.startedAt !== b.startedAt ||
    a.closedAt !== b.closedAt ||
    (a.activeMatchId ?? null) !== (b.activeMatchId ?? null) ||
    (a.activeMatchStatus ?? null) !== (b.activeMatchStatus ?? null) ||
    a.canStart !== b.canStart ||
    a.startBlocker !== b.startBlocker ||
    a.viewer.userId !== b.viewer.userId ||
    a.viewer.isHost !== b.viewer.isHost ||
    a.viewer.isReady !== b.viewer.isReady ||
    a.members.length !== b.members.length
  ) {
    return false;
  }

  for (let i = 0; i < a.members.length; i++) {
    const left = a.members[i];
    const right = b.members[i];
    if (
      left.userId !== right.userId ||
      left.username !== right.username ||
      left.displayName !== right.displayName ||
      left.avatar !== right.avatar ||
      left.hasCustomAvatar !== right.hasCustomAvatar ||
      left.language !== right.language ||
      left.skillClassification !== right.skillClassification ||
      left.isHost !== right.isHost ||
      left.isReady !== right.isReady ||
      left.joinedAt !== right.joinedAt
    ) {
      return false;
    }
  }

  return true;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidMemberShape(value: unknown): value is RoomMemberSnapshot {
  if (!isObjectRecord(value)) return false;
  return (
    typeof value.userId === "string" &&
    typeof value.username === "string" &&
    typeof value.displayName === "string" &&
    typeof value.avatar === "string" &&
    typeof value.hasCustomAvatar === "boolean" &&
    typeof value.language === "string" &&
    typeof value.skillClassification === "string" &&
    typeof value.isHost === "boolean" &&
    typeof value.isReady === "boolean" &&
    typeof value.joinedAt === "string"
  );
}

export function isValidRoomSnapshotShape(value: unknown): value is RoomSnapshot {
  if (!isObjectRecord(value)) return false;
  if (
    typeof value.id !== "string" ||
    typeof value.code !== "string" ||
    typeof value.formattedCode !== "string" ||
    typeof value.name !== "string" ||
    !ROOM_MODES.includes(value.mode as RoomMode) ||
    !ROOM_STATUSES.includes(value.status as (typeof ROOM_STATUSES)[number]) ||
    typeof value.maxPlayers !== "number" ||
    typeof value.minPlayers !== "number" ||
    typeof value.version !== "number" ||
    !Number.isInteger(value.version) ||
    value.version < 1 ||
    typeof value.hostUserId !== "string" ||
    typeof value.expiresAt !== "string" ||
    typeof value.canStart !== "boolean" ||
    !Array.isArray(value.members) ||
    !value.members.every(isValidMemberShape) ||
    !isObjectRecord(value.viewer) ||
    typeof value.viewer.userId !== "string" ||
    typeof value.viewer.isHost !== "boolean" ||
    typeof value.viewer.isReady !== "boolean"
  ) {
    return false;
  }
  return (
    (value.startedAt === null || typeof value.startedAt === "string") &&
    (value.closedAt === null || typeof value.closedAt === "string") &&
    (value.activeMatchId === undefined ||
      value.activeMatchId === null ||
      typeof value.activeMatchId === "string") &&
    (value.activeMatchStatus === undefined ||
      value.activeMatchStatus === null ||
      typeof value.activeMatchStatus === "string")
  );
}

export function parseRoomPollResponse(httpStatus: number, body: unknown): RoomPollOutcome {
  if (httpStatus === 401) return { kind: "unauthorized" };
  if (httpStatus === 404) return { kind: "not_found" };

  if (httpStatus === 403) {
    if (isObjectRecord(body)) {
      if (body.status === "profile_required") return { kind: "profile_required" };
      if (body.status === "kicked" || body.status === "not_member") {
        return { kind: "access_revoked", reason: body.status };
      }
    }
    return { kind: "transient_error" };
  }

  if (httpStatus === 200 && isObjectRecord(body)) {
    if (body.status === "closed") return { kind: "closed" };
    if (body.status === "ok" && isValidRoomSnapshotShape(body.snapshot)) {
      return { kind: "ok", snapshot: body.snapshot };
    }
  }

  return { kind: "transient_error" };
}

export function createHostSettingsDraft(server: RoomSettingsValues): HostSettingsDraft {
  return {
    values: { ...server },
    dirty: { name: false, mode: false, maxPlayers: false },
    base: { ...server },
    conflict: false,
  };
}

export function updateHostSettingsDraftField<K extends keyof RoomSettingsValues>(
  draft: HostSettingsDraft,
  field: K,
  value: RoomSettingsValues[K],
): HostSettingsDraft {
  const nextValues = { ...draft.values, [field]: value };
  const nextDirty = {
    ...draft.dirty,
    [field]:
      field === "name" ? String(value).trim() !== draft.base.name : value !== draft.base[field],
  };
  const anyDirty = nextDirty.name || nextDirty.mode || nextDirty.maxPlayers;
  return {
    ...draft,
    values: nextValues,
    dirty: nextDirty,
    conflict: anyDirty ? draft.conflict : false,
  };
}

export function reconcileHostSettingsDraft(
  draft: HostSettingsDraft,
  server: RoomSettingsValues,
): HostSettingsDraft {
  const serverUnchanged =
    server.name === draft.base.name &&
    server.mode === draft.base.mode &&
    server.maxPlayers === draft.base.maxPlayers;
  if (serverUnchanged) return draft;

  let conflict = draft.conflict;
  const nextValues: RoomSettingsValues = { ...draft.values };
  const nextDirty = { ...draft.dirty };

  // Name
  if (!draft.dirty.name) {
    nextValues.name = server.name;
  } else if (server.name !== draft.base.name) {
    if (draft.values.name.trim() === server.name) {
      nextValues.name = server.name;
      nextDirty.name = false;
    } else {
      conflict = true;
    }
  }

  // Mode
  if (!draft.dirty.mode) {
    nextValues.mode = server.mode;
  } else if (server.mode !== draft.base.mode) {
    if (draft.values.mode === server.mode) {
      nextDirty.mode = false;
    } else {
      conflict = true;
    }
  }

  // Max players
  if (!draft.dirty.maxPlayers) {
    nextValues.maxPlayers = server.maxPlayers;
  } else if (server.maxPlayers !== draft.base.maxPlayers) {
    if (draft.values.maxPlayers === server.maxPlayers) {
      nextDirty.maxPlayers = false;
    } else {
      conflict = true;
    }
  }

  const anyDirty = nextDirty.name || nextDirty.mode || nextDirty.maxPlayers;
  return {
    values: nextValues,
    dirty: nextDirty,
    base: { ...server },
    conflict: anyDirty ? conflict : false,
  };
}

export function validateConfirmDialog(
  confirmState: RoomConfirmDialogState,
  snapshot: RoomSnapshot,
): { valid: true } | { valid: false; reason: string } {
  if (!confirmState) return { valid: true };
  if (snapshot.status === "closed") {
    return { valid: false, reason: "This room has been closed." };
  }
  if (!snapshot.viewer.isHost) {
    return { valid: false, reason: "You are no longer the host of this room." };
  }
  if (confirmState.kind === "close") return { valid: true };

  if (snapshot.status !== "waiting") {
    return {
      valid: false,
      reason: "That action is only available while waiting in the lobby.",
    };
  }

  const target = snapshot.members.find((member) => member.userId === confirmState.member.userId);
  if (!target) {
    return {
      valid: false,
      reason: `${confirmState.member.displayName} is no longer in the room.`,
    };
  }
  if (target.isHost) {
    return {
      valid: false,
      reason: `${confirmState.member.displayName} is already the host.`,
    };
  }
  return { valid: true };
}
