import { modes, type Mode } from "@/config/content";
import { ROOM_CODE_LENGTH, type RoomMode, type RoomStatus } from "@/config/rooms";

export function getRoomModeMeta(mode: RoomMode): Mode {
  return modes.find((item) => item.id === mode) ?? modes[0];
}

export const ROOM_STATUS_LABELS: Record<RoomStatus, string> = {
  waiting: "Waiting for players",
  in_progress: "In progress",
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
