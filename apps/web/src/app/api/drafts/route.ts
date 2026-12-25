import { resolveAllowedRealtimeOrigins } from "@outcode/realtime-contracts/tickets";
import { getPrisma } from "@/lib/db";
import {
  deleteAuthorizedDraft,
  listAuthorizedDrafts,
  saveAuthorizedDraft,
} from "@/lib/execution/drafts";
import { submissionRateLimiter } from "@/lib/execution/rate-limit";
import {
  deleteDraftInputSchema,
  getDraftsQuerySchema,
  readBoundedJsonBody,
  saveDraftInputSchema,
} from "@/lib/execution/validation";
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

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return jsonResponse({ status: "unauthorized" }, 401);

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return jsonResponse({ status: "profile_required" }, 403);

  const limit = submissionRateLimiter.consume("draft_read", profile.userId);
  if (!limit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return jsonResponse({ status: "rate_limited", retryAfterSeconds }, 429, {
      "Retry-After": String(retryAfterSeconds),
    });
  }

  const url = new URL(request.url);
  const rawMatchId = url.searchParams.get("matchId");
  const parsed = getDraftsQuerySchema.safeParse({
    problemSlug: url.searchParams.get("problemSlug") ?? "",
    matchId: rawMatchId === null || rawMatchId === "" ? null : rawMatchId,
  });
  if (!parsed.success) {
    return jsonResponse(
      { status: "invalid", error: parsed.error.issues[0]?.message ?? "Invalid draft query." },
      400,
    );
  }

  const result = await listAuthorizedDrafts(getPrisma(), profile.userId, parsed.data);
  if (result.status === "forbidden_scope") {
    return jsonResponse(
      { status: "forbidden_scope", error: "You do not have access to drafts in this scope." },
      403,
    );
  }
  if (result.status === "not_found") {
    return jsonResponse({ status: "not_found", error: "Problem not found." }, 404);
  }

  return jsonResponse({ status: "ok", drafts: result.drafts }, 200);
}

export async function PUT(request: Request) {
  if (!isAllowedRequestOrigin(request)) {
    return jsonResponse({ status: "forbidden_origin" }, 403);
  }

  const session = await getSession();
  if (!session) return jsonResponse({ status: "unauthorized" }, 401);

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return jsonResponse({ status: "profile_required" }, 403);

  const bounded = await readBoundedJsonBody(request);
  if (!bounded.ok) {
    return jsonResponse({ status: "invalid", error: bounded.error }, bounded.status);
  }

  const parsed = saveDraftInputSchema.safeParse(bounded.data);
  if (!parsed.success) {
    return jsonResponse(
      { status: "invalid", error: parsed.error.issues[0]?.message ?? "Invalid draft payload." },
      400,
    );
  }

  const limit = submissionRateLimiter.consume("draft_write", profile.userId);
  if (!limit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return jsonResponse(
      {
        status: "rate_limited",
        error: "Saving too quickly. Your draft is preserved locally and will retry shortly.",
        retryAfterSeconds,
      },
      429,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }

  const result = await saveAuthorizedDraft(getPrisma(), profile.userId, parsed.data);
  switch (result.status) {
    case "forbidden_scope":
      return jsonResponse(
        {
          status: "forbidden_scope",
          error: "You do not have access to save drafts in this scope.",
        },
        403,
      );
    case "not_found":
      return jsonResponse({ status: "not_found", error: "Problem not found." }, 404);
    case "unsupported_language":
      return jsonResponse(
        {
          status: "invalid",
          error: `Selected language is not enabled for this problem. Supported: ${result.supportedLanguages.join(", ")}.`,
        },
        400,
      );
    case "conflict":
      return jsonResponse(
        {
          status: "conflict",
          error: "A newer draft exists on the server from another tab or session.",
          serverDraft: result.serverDraft,
        },
        409,
      );
    case "saved":
      return jsonResponse({ status: "ok", draft: result.draft }, 200);
  }
}

export async function DELETE(request: Request) {
  if (!isAllowedRequestOrigin(request)) {
    return jsonResponse({ status: "forbidden_origin" }, 403);
  }

  const session = await getSession();
  if (!session) return jsonResponse({ status: "unauthorized" }, 401);

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return jsonResponse({ status: "profile_required" }, 403);

  const bounded = await readBoundedJsonBody(request, 8_192);
  if (!bounded.ok) {
    return jsonResponse({ status: "invalid", error: bounded.error }, bounded.status);
  }

  const parsed = deleteDraftInputSchema.safeParse(bounded.data);
  if (!parsed.success) {
    return jsonResponse(
      {
        status: "invalid",
        error: parsed.error.issues[0]?.message ?? "Invalid draft reset payload.",
      },
      400,
    );
  }

  const limit = submissionRateLimiter.consume("draft_write", profile.userId);
  if (!limit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return jsonResponse({ status: "rate_limited", retryAfterSeconds }, 429, {
      "Retry-After": String(retryAfterSeconds),
    });
  }

  const result = await deleteAuthorizedDraft(getPrisma(), profile.userId, parsed.data);
  switch (result.status) {
    case "forbidden_scope":
      return jsonResponse(
        {
          status: "forbidden_scope",
          error: "You do not have access to reset drafts in this scope.",
        },
        403,
      );
    case "not_found":
      return jsonResponse({ status: "not_found", error: "Problem not found." }, 404);
    case "conflict":
      return jsonResponse(
        {
          status: "conflict",
          error: "A newer draft exists on the server from another tab.",
          serverDraft: result.serverDraft,
        },
        409,
      );
    case "deleted":
      return jsonResponse({ status: "ok" }, 200);
  }
}
