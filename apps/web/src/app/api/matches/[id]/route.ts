import { isMultiplayerEnabled } from "@/config/deployment";
import { getPrisma } from "@/lib/db";
import { matchRateLimiter } from "@/lib/matches/rate-limit";
import { getAuthorizedMatchSnapshot } from "@/lib/matches/service";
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

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isMultiplayerEnabled()) {
    return jsonResponse(
      {
        status: "lan_only",
        error: "Competitive matches are only available on the local LAN multiplayer host.",
      },
      503,
    );
  }
  const session = await getSession();
  if (!session) return jsonResponse({ status: "unauthorized" }, 401);

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return jsonResponse({ status: "profile_required" }, 403);

  const limit = matchRateLimiter.consume("read", profile.userId);
  if (!limit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return jsonResponse({ status: "rate_limited", retryAfterSeconds }, 429, {
      "Retry-After": String(retryAfterSeconds),
    });
  }

  const { id } = await params;
  const result = await getAuthorizedMatchSnapshot(getPrisma(), profile.userId, id);

  switch (result.status) {
    case "ok":
      return jsonResponse({ status: "ok", match: result.match }, 200);
    case "invalid":
      return jsonResponse({ status: "invalid", error: result.error }, 400);
    case "not_found":
      return jsonResponse({ status: "not_found", error: "Match not found." }, 404);
    case "forbidden":
      return jsonResponse(
        { status: "forbidden", error: "You do not have access to this match." },
        403,
      );
  }
}
