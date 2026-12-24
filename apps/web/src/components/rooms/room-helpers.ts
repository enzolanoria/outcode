import { modes, type Mode } from "@/config/content";
import {
  ROOM_CODE_LENGTH,
  type RoomMemberSnapshot,
  type RoomMode,
  type RoomStartBlocker,
  type RoomStatus,
} from "@/config/rooms";

export function getRoomModeMeta(mode: RoomMode): Mode {
  return modes.find((item) => item.id === mode) ?? modes[0];
}

export const ROOM_STATUS_LABELS: Record<RoomStatus, string> = {
  waiting: "Waiting for players",
  in_progress: "Match staged",
  closed: "Closed",
};

export function formatRoomCodeInput(raw: string): string {
  const clean = raw
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, ROOM_CODE_LENGTH);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}

export function formatRetryMessage(retryAfterSeconds: number): string {
  const unit = retryAfterSeconds === 1 ? "second" : "seconds";
  return `Too many requests. Try again in ${retryAfterSeconds} ${unit}.`;
}

export function roomMemberAvatarSrc(
  code: string,
  member: Pick<RoomMemberSnapshot, "userId" | "hasCustomAvatar">,
): string | null {
  if (!member.hasCustomAvatar) return null;
  return `/api/rooms/${encodeURIComponent(code)}/members/${encodeURIComponent(member.userId)}/avatar`;
}

export function startBlockerMessage(
  blocker: RoomStartBlocker | null,
  minPlayers: number,
): string | null {
  switch (blocker) {
    case "not_enough_players":
      return `Need at least ${minPlayers} players in the room to start.`;
    case "players_not_ready":
      return "Waiting for all non-host players to mark ready.";
    case "room_not_waiting":
      return "Room is no longer in the waiting lobby.";
    default:
      return null;
  }
}
