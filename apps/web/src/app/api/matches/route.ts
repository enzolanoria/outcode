import { isAllowedDeploymentOrigin, isMultiplayerEnabled } from "@/config/deployment";
import { getPrisma } from "@/lib/db";
import { readBoundedJsonBody } from "@/lib/execution/validation";
import { matchRateLimiter } from "@/lib/matches/rate-limit";
import { startCompetitiveMatch } from "@/lib/matches/service";
import { getPlayerProfile, getSession } from "@/lib/session";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

const MAX_MATCH_START_BODY_BYTES = 4_096;

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>) {
  return Response.json(body, {
    status,
    headers: extraHeaders ? { ...PRIVATE_HEADERS, ...extraHeaders } : PRIVATE_HEADERS,
  });
}

function isAllowedRequestOrigin(request: Request): boolean {
  return isAllowedDeploymentOrigin(request.headers.get("origin"));
}

export async function POST(request: Request) {
  if (!isMultiplayerEnabled()) {
    return jsonResponse(
      {
        status: "lan_only",
        error: "Competitive matches are only available on the local LAN multiplayer host.",
      },
      503,
    );
  }
  if (!isAllowedRequestOrigin(request)) {
    return jsonResponse({ status: "forbidden_origin" }, 403);
  }

  const session = await getSession();
  if (!session) return jsonResponse({ status: "unauthorized" }, 401);

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return jsonResponse({ status: "profile_required" }, 403);

  const limit = matchRateLimiter.consume("start", profile.userId);
  if (!limit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return jsonResponse(
      {
        status: "rate_limited",
        error: "Too many match start requests. Please wait a moment and try again.",
        retryAfterSeconds,
      },
      429,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }

  const bounded = await readBoundedJsonBody(request, MAX_MATCH_START_BODY_BYTES);
  if (!bounded.ok) {
    return jsonResponse({ status: "invalid", error: bounded.error }, bounded.status);
  }

  const result = await startCompetitiveMatch(getPrisma(), profile.userId, bounded.data);

  switch (result.status) {
    case "started":
      return jsonResponse({ status: "ok", match: result.match }, 201);
    case "invalid":
      return jsonResponse({ status: "invalid", error: result.error }, 400);
    case "execution_unavailable":
      return jsonResponse({ status: "execution_unavailable", error: result.message }, 503);
    case "not_found":
      return jsonResponse({ status: "not_found", error: "Room not found." }, 404);
    case "not_member":
    case "kicked":
    case "forbidden":
      return jsonResponse(
        {
          status: result.status,
          error: "Only the active room host can start a competitive match.",
        },
        403,
      );
    case "closed":
      return jsonResponse({ status: "closed", error: "This room is closed." }, 409);
    case "not_waiting":
      return jsonResponse(
        { status: "not_waiting", error: "The room is already in progress." },
        409,
      );
    case "mode_not_supported":
      return jsonResponse(
        {
          status: "mode_not_supported",
          error: `Competitive mode "${result.mode}" is not supported yet.`,
        },
        400,
      );
    case "not_enough_players":
      return jsonResponse(
        {
          status: "not_enough_players",
          error: `At least ${result.minPlayers} players are required to start.`,
        },
        409,
      );
    case "too_many_players":
      return jsonResponse(
        {
          status: "too_many_players",
          error: `At most ${result.maxPlayers} players can join this match.`,
        },
        409,
      );
    case "players_not_ready":
      return jsonResponse(
        {
          status: "players_not_ready",
          error: "All non-host players must be ready before starting.",
        },
        409,
      );
    case "match_already_active":
      return jsonResponse(
        {
          status: "match_already_active",
          activeMatchId: result.activeMatchId,
          error: "A competitive match is already active for this room.",
        },
        409,
      );
    case "insufficient_problems":
      return jsonResponse(
        {
          status: "insufficient_problems",
          missingDifficulty: result.missingDifficulty,
          error: `Not enough eligible ${result.missingDifficulty} problems are available to initialize this match.`,
        },
        503,
      );
  }
}
