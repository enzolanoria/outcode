// Canonical room-code alphabet shared by code generation, validation, and the DB CHECK constraint.
// Omits 0/O and 1/I/L to reduce transcription mistakes when sharing codes aloud.
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

export const ROOM_MODES = ["rush", "hunt", "relay", "blind", "oracle", "pixel"] as const;
export type RoomMode = (typeof ROOM_MODES)[number];

export const ROOM_STATUSES = ["waiting", "in_progress", "closed"] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];

export const ROOM_MEMBER_STATUSES = ["active", "left", "kicked"] as const;
export type RoomMemberStatus = (typeof ROOM_MEMBER_STATUSES)[number];

export const ROOM_MIN_PLAYERS = 2;
export const ROOM_MAX_PLAYERS = 8;
export const ROOM_DEFAULT_MAX_PLAYERS = 4;
export const ROOM_NAME_MAX_LENGTH = 40;

// Waiting rooms expire after 2 hours of inactivity; Phase 04 staged rooms expire after 1 hour
// so abandoned sessions never permanently trap players under the one-active-room constraint.
export const WAITING_ROOM_TTL_MS = 2 * 60 * 60 * 1000;
export const STAGED_ROOM_TTL_MS = 60 * 60 * 1000;

export const ROOM_MODE_LIMITS: Record<RoomMode, { minPlayers: number; maxPlayers: number }> = {
  rush: { minPlayers: ROOM_MIN_PLAYERS, maxPlayers: ROOM_MAX_PLAYERS },
  hunt: { minPlayers: ROOM_MIN_PLAYERS, maxPlayers: ROOM_MAX_PLAYERS },
  relay: { minPlayers: ROOM_MIN_PLAYERS, maxPlayers: ROOM_MAX_PLAYERS },
  blind: { minPlayers: ROOM_MIN_PLAYERS, maxPlayers: ROOM_MAX_PLAYERS },
  oracle: { minPlayers: ROOM_MIN_PLAYERS, maxPlayers: ROOM_MAX_PLAYERS },
  pixel: { minPlayers: ROOM_MIN_PLAYERS, maxPlayers: ROOM_MAX_PLAYERS },
};

export type RoomStartBlocker = "room_not_waiting" | "not_enough_players" | "players_not_ready";

export type RoomMemberSnapshot = {
  userId: string;
  username: string;
  displayName: string;
  avatar: "robot" | "fox" | "initials" | "custom";
  hasCustomAvatar: boolean;
  language: "cpp" | "python" | "javascript" | "typescript" | "java" | "csharp" | "other";
  skillClassification: "unranked" | "beginner" | "intermediate" | "advanced" | "expert";
  isHost: boolean;
  isReady: boolean;
  joinedAt: string;
};

export type RoomActiveMatchStatus =
  "countdown" | "active" | "finalizing" | "completed" | "cancelled" | "failed";

export type RoomSnapshot = {
  id: string;
  code: string;
  formattedCode: string;
  name: string;
  mode: RoomMode;
  status: RoomStatus;
  maxPlayers: number;
  minPlayers: number;
  version: number;
  hostUserId: string;
  startedAt: string | null;
  closedAt: string | null;
  expiresAt: string;
  activeMatchId?: string | null;
  activeMatchStatus?: RoomActiveMatchStatus | null;
  members: RoomMemberSnapshot[];
  viewer: {
    userId: string;
    isHost: boolean;
    isReady: boolean;
  };
  canStart: boolean;
  startBlocker: RoomStartBlocker | null;
};

export type RoomJoinPreview = {
  code: string;
  formattedCode: string;
  name: string;
  mode: RoomMode;
  status: RoomStatus;
  activeCount: number;
  maxPlayers: number;
  viewerActiveRoomCode: string | null;
};

export function normalizeRoomCode(raw: string): string {
  return raw.replace(/[\s-]+/g, "").toUpperCase();
}

export function isValidRoomCode(raw: string): boolean {
  return ROOM_CODE_PATTERN.test(normalizeRoomCode(raw));
}

export function formatRoomCode(code: string): string {
  const normalized = normalizeRoomCode(code);
  if (normalized.length <= 3) return normalized;
  return `${normalized.slice(0, 3)}-${normalized.slice(3, ROOM_CODE_LENGTH)}`;
}

export function defaultRoomName(displayName: string): string {
  const cleaned = displayName.trim();
  if (!cleaned) return "Outcode room";
  const suffix = "'s room";
  const maxPrefix = ROOM_NAME_MAX_LENGTH - suffix.length;
  const prefix = Array.from(cleaned).slice(0, maxPrefix).join("").trim();
  return prefix ? `${prefix}${suffix}` : "Outcode room";
}

export function isRoomExpired(
  room: { status: RoomStatus; expiresAt: Date },
  now: Date = new Date(),
): boolean {
  return room.status !== "closed" && room.expiresAt.getTime() <= now.getTime();
}

export function evaluateRoomStart(
  room: { status: RoomStatus; mode: RoomMode; hostUserId: string },
  activeMembers: readonly { userId: string; isReady: boolean }[],
): { canStart: boolean; startBlocker: RoomStartBlocker | null; minPlayers: number } {
  const { minPlayers } = ROOM_MODE_LIMITS[room.mode];
  if (room.status !== "waiting") {
    return { canStart: false, startBlocker: "room_not_waiting", minPlayers };
  }
  if (activeMembers.length < minPlayers) {
    return { canStart: false, startBlocker: "not_enough_players", minPlayers };
  }
  const unreadyMember = activeMembers.some(
    (member) => member.userId !== room.hostUserId && !member.isReady,
  );
  if (unreadyMember) {
    return { canStart: false, startBlocker: "players_not_ready", minPlayers };
  }
  return { canStart: true, startBlocker: null, minPlayers };
}
