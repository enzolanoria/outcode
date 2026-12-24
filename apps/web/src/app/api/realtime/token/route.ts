import { z } from "zod";
import {
  isValidRealtimeSecret,
  mintRealtimeTicket,
  mintUserRealtimeTicket,
  resolveAllowedRealtimeOrigins,
} from "@outcode/realtime-contracts/tickets";
import { getPrisma } from "@/lib/db";
import { roomRateLimiter } from "@/lib/rooms/rate-limit";
import { authorizeRealtimeConnection } from "@/lib/rooms/service";
import { roomCodeInputSchema } from "@/lib/rooms/validation";
import { getPlayerProfile, getSession } from "@/lib/session";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

const DEFAULT_REALTIME_URL = "http://127.0.0.1:4001";

const userTicketRequestSchema = z.strictObject({
  scope: z.literal("user"),
});

const roomTicketRequestSchema = z.union([
  roomCodeInputSchema,
  roomCodeInputSchema.extend({ scope: z.literal("room") }),
]);

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>) {
  return Response.json(body, {
    status,
    headers: extraHeaders ? { ...PRIVATE_HEADERS, ...extraHeaders } : PRIVATE_HEADERS,
  });
}

function isAllowedRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const allowed = resolveAllowedRealtimeOrigins({
    baseUrl: process.env.BETTER_AUTH_URL,
    configuredOrigins: process.env.REALTIME_ALLOWED_ORIGINS,
  });
  return allowed.includes(origin);
}

function resolveRealtimeUrl(): string {
  const configured = process.env.NEXT_PUBLIC_REALTIME_URL?.trim();
  if (!configured) return DEFAULT_REALTIME_URL;
  try {
    const parsed = new URL(configured);
    if (["http:", "https:"].includes(parsed.protocol)) {
      return parsed.origin;
    }
  } catch {
    // Fall back to secure loopback default if malformed.
  }
  return DEFAULT_REALTIME_URL;
}

export async function POST(request: Request) {
  if (!isAllowedRequestOrigin(request)) {
    return jsonResponse({ status: "forbidden_origin" }, 403);
  }

  const session = await getSession();
  if (!session) return jsonResponse({ status: "unauthorized" }, 401);

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return jsonResponse({ status: "profile_required" }, 403);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonResponse({ status: "invalid", error: "Invalid realtime ticket request." }, 400);
  }

  const userReq = userTicketRequestSchema.safeParse(rawBody);
  const roomReq = userReq.success ? null : roomTicketRequestSchema.safeParse(rawBody);
  if (!userReq.success && !roomReq?.success) {
    return jsonResponse(
      {
        status: "invalid",
        error: roomReq?.error.issues[0]?.message ?? "Enter a valid 6-character room code.",
      },
      400,
    );
  }

  const limit = roomRateLimiter.consume("realtime_token", profile.userId);
  if (!limit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return jsonResponse({ status: "rate_limited", retryAfterSeconds }, 429, {
      "Retry-After": String(retryAfterSeconds),
    });
  }

  const secret = process.env.REALTIME_TOKEN_SECRET;
  if (!isValidRealtimeSecret(secret)) {
    return jsonResponse({ status: "realtime_unavailable" }, 503);
  }

  if (userReq.success) {
    const ticket = mintUserRealtimeTicket({
      userId: profile.userId,
      sessionId: session.session.id,
      secret,
    });
    return jsonResponse(
      {
        status: "ok",
        scope: "user",
        token: ticket.token,
        expiresAt: ticket.expiresAt,
        url: resolveRealtimeUrl(),
        userId: profile.userId,
      },
      200,
    );
  }

  if (!roomReq || !roomReq.success) {
    return jsonResponse({ status: "invalid", error: "Enter a valid 6-character room code." }, 400);
  }

  const authz = await authorizeRealtimeConnection(getPrisma(), profile.userId, roomReq.data.code);
  switch (authz.status) {
    case "not_found":
      return jsonResponse({ status: "not_found" }, 404);
    case "closed":
      return jsonResponse({ status: "closed" }, 409);
    case "kicked":
    case "not_member":
      return jsonResponse({ status: authz.status }, 403);
    case "ok": {
      const ticket = mintRealtimeTicket({
        userId: profile.userId,
        sessionId: session.session.id,
        roomCode: authz.roomCode,
        secret,
      });
      return jsonResponse(
        {
          status: "ok",
          scope: "room",
          token: ticket.token,
          expiresAt: ticket.expiresAt,
          url: resolveRealtimeUrl(),
          roomCode: authz.roomCode,
          version: authz.version,
        },
        200,
      );
    }
  }
}
