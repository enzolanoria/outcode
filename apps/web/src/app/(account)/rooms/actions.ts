"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/db";
import { roomRateLimiter } from "@/lib/rooms/rate-limit";
import { createRoom, getRoomJoinPreview, joinRoom, leaveRoom } from "@/lib/rooms/service";
import { roomCodeInputSchema } from "@/lib/rooms/validation";
import { requireProfile } from "@/lib/session";

function rateLimited(retryAfterMs: number) {
  return {
    status: "rate_limited" as const,
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
  };
}

export async function createRoomAction(input: unknown) {
  const profile = await requireProfile();
  const limit = roomRateLimiter.consume("create", profile.userId);
  if (!limit.allowed) return rateLimited(limit.retryAfterMs);

  const result = await createRoom(getPrisma(), profile.userId, input);
  if (result.status === "created") {
    revalidatePath("/dashboard");
    revalidatePath("/rooms");
  }
  return result;
}

export async function lookupRoomAction(input: unknown) {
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
  const profile = await requireProfile();
  const limit = roomRateLimiter.consume("join", profile.userId);
  if (!limit.allowed) return rateLimited(limit.retryAfterMs);

  const result = await joinRoom(getPrisma(), profile.userId, input);
  if (result.status === "joined") {
    revalidatePath("/dashboard");
    revalidatePath("/rooms");
    revalidatePath(`/rooms/${result.snapshot.code}`);
  }
  return result;
}

export async function leaveRoomAction(input: unknown) {
  const profile = await requireProfile();
  const parsed = roomCodeInputSchema.safeParse(input);
  const result = await leaveRoom(getPrisma(), profile.userId, input);
  if (result.status === "left") {
    revalidatePath("/dashboard");
    revalidatePath("/rooms");
    if (parsed.success) revalidatePath(`/rooms/${parsed.data.code}`);
  }
  return result;
}
