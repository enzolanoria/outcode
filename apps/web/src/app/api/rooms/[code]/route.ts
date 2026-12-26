import { isMultiplayerEnabled } from "@/config/deployment";
import { isValidRoomCode, normalizeRoomCode } from "@/config/rooms";
import { getPrisma } from "@/lib/db";
import { roomRateLimiter } from "@/lib/rooms/rate-limit";
import { getRoomSnapshot } from "@/lib/rooms/service";
import { getPlayerProfile, getSession } from "@/lib/session";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>) {
  return Response.json(body, {
    status,
    headers: extraHeaders ? { ...PRIVATE_HEADERS, ...extraHeaders } : PRIVATE_HEADERS,
  });
}

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!isMultiplayerEnabled()) {
    return jsonResponse(
      { status: "lan_only", error: "Multiplayer rooms are only available on the local LAN host." },
      503,
    );
  }
  const session = await getSession();
  if (!session) return jsonResponse({ status: "unauthorized" }, 401);

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return jsonResponse({ status: "profile_required" }, 403);

  const { code: rawCode } = await params;
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(code)) {
    return jsonResponse({ status: "invalid", error: "Enter a valid 6-character room code." }, 400);
  }

  const prisma = getPrisma();
  const existingMembership = await prisma.roomMember.findFirst({
    where: { userId: profile.userId, room: { code } },
    select: { status: true },
  });

  if (!existingMembership) {
    const limit = roomRateLimiter.consume("lookup", profile.userId);
    if (!limit.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
      return jsonResponse({ status: "rate_limited", retryAfterSeconds }, 429, {
        "Retry-After": String(retryAfterSeconds),
      });
    }
  }

  const result = await getRoomSnapshot(prisma, profile.userId, code);
  switch (result.status) {
    case "ok":
    case "closed":
      return jsonResponse(result, 200);
    case "not_found":
      return jsonResponse(result, 404);
    case "not_member":
    case "kicked":
      return jsonResponse(result, 403);
  }
}
