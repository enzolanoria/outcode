"use server";

import { revalidatePath } from "next/cache";
import { isMultiplayerEnabled } from "@/config/deployment";
import { getPrisma } from "@/lib/db";
import { roomRateLimiter } from "@/lib/rooms/rate-limit";
import {
  closeRoom,
  createRoom,
  getRoomJoinPreview,
  joinRoom,
  kickMember,
  leaveRoom,
  returnToLobby,
  startRoom,
  toggleReady,
  transferHost,
  updateRoomSettings,
} from "@/lib/rooms/service";
import { roomCodeInputSchema } from "@/lib/rooms/validation";
import { requireProfile } from "@/lib/session";

function rateLimited(retryAfterMs: number) {
  return {
    status: "rate_limited" as const,
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
  };
}

function revalidateRoomPaths(code?: string) {
  revalidatePath("/dashboard");
  revalidatePath("/rooms");
  if (code) revalidatePath(`/rooms/${code}`);
}

function lanOnlyError() {
  return {
    status: "invalid" as const,
    error: "Multiplayer rooms are only available on the local LAN host.",
  };
}

export async function createRoomAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const limit = roomRateLimiter.consume("create", profile.userId);
  if (!limit.allowed) return rateLimited(limit.retryAfterMs);

  const result = await createRoom(getPrisma(), profile.userId, input);
  if (result.status === "created") revalidateRoomPaths();
  return result;
}

export async function lookupRoomAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const parsed = roomCodeInputSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }

  const limit = roomRateLimiter.consume("lookup", profile.userId);
  if (!limit.allowed) return rateLimited(limit.retryAfterMs);

  return getRoomJoinPreview(getPrisma(), profile.userId, parsed.data.code);
}

export async function joinRoomAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const limit = roomRateLimiter.consume("join", profile.userId);
  if (!limit.allowed) return rateLimited(limit.retryAfterMs);

  const result = await joinRoom(getPrisma(), profile.userId, input);
  if (result.status === "joined") revalidateRoomPaths(result.snapshot.code);
  return result;
}

export async function leaveRoomAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const parsed = roomCodeInputSchema.safeParse(input);
  const result = await leaveRoom(getPrisma(), profile.userId, input);
  if (result.status === "left") revalidateRoomPaths(parsed.success ? parsed.data.code : undefined);
  return result;
}

export async function toggleReadyAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const result = await toggleReady(getPrisma(), profile.userId, input);
  if (result.status === "updated") revalidateRoomPaths(result.snapshot.code);
  return result;
}

export async function updateRoomSettingsAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const result = await updateRoomSettings(getPrisma(), profile.userId, input);
  if (result.status === "updated") revalidateRoomPaths(result.snapshot.code);
  return result;
}

export async function kickMemberAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const result = await kickMember(getPrisma(), profile.userId, input);
  if (result.status === "kicked" && result.snapshot) revalidateRoomPaths(result.snapshot.code);
  return result;
}

export async function transferHostAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const result = await transferHost(getPrisma(), profile.userId, input);
  if (result.status === "transferred") revalidateRoomPaths(result.snapshot.code);
  return result;
}

export async function startRoomAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const result = await startRoom(getPrisma(), profile.userId, input);
  if (result.status === "started") revalidateRoomPaths(result.snapshot.code);
  return result;
}

export async function returnToLobbyAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const result = await returnToLobby(getPrisma(), profile.userId, input);
  if (result.status === "returned") revalidateRoomPaths(result.snapshot.code);
  return result;
}

export async function closeRoomAction(input: unknown) {
  if (!isMultiplayerEnabled()) return lanOnlyError();
  const profile = await requireProfile();
  const parsed = roomCodeInputSchema.safeParse(input);
  const result = await closeRoom(getPrisma(), profile.userId, input);
  if (result.status === "closed")
    revalidateRoomPaths(parsed.success ? parsed.data.code : undefined);
  return result;
}
