import { resolveAllowedRealtimeOrigins } from "@outcode/realtime-contracts/tickets";
import { getPrisma } from "@/lib/db";
import { matchRateLimiter } from "@/lib/matches/rate-limit";
import { cancelCompetitiveMatch } from "@/lib/matches/service";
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

function isAllowedRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const allowed = resolveAllowedRealtimeOrigins({
    baseUrl: process.env.BETTER_AUTH_URL,
    configuredOrigins: process.env.REALTIME_ALLOWED_ORIGINS,
  });
  return allowed.includes(origin);
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isAllowedRequestOrigin(request)) {
    return jsonResponse({ status: "forbidden_origin" }, 403);
  }

  const session = await getSession();
  if (!session) return jsonResponse({ status: "unauthorized" }, 401);

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return jsonResponse({ status: "profile_required" }, 403);

  const limit = matchRateLimiter.consume("cancel", profile.userId);
  if (!limit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return jsonResponse({ status: "rate_limited", retryAfterSeconds }, 429, {
      "Retry-After": String(retryAfterSeconds),
    });
  }

  const { id } = await params;
  const result = await cancelCompetitiveMatch(getPrisma(), profile.userId, id);

  switch (result.status) {
    case "cancelled":
      return jsonResponse({ status: "ok", match: result.match }, 200);
    case "invalid":
      return jsonResponse({ status: "invalid", error: result.error }, 400);
    case "not_found":
      return jsonResponse({ status: "not_found", error: "Match not found." }, 404);
    case "forbidden":
      return jsonResponse(
        { status: "forbidden", error: "Only the match host can cancel this match." },
        403,
      );
    case "cannot_cancel_after_start":
      return jsonResponse(
        {
          status: "cannot_cancel_after_start",
          currentStatus: result.currentStatus,
          error: "Matches can only be cancelled by the host during the pre-match countdown.",
        },
        409,
      );
    case "already_ended":
      return jsonResponse(
        {
          status: "already_ended",
          currentStatus: result.currentStatus,
          error: "This match has already ended.",
        },
        409,
      );
  }
}
