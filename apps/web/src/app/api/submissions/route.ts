import { isAllowedDeploymentOrigin, isMultiplayerEnabled } from "@/config/deployment";
import { getPrisma } from "@/lib/db";
import { submissionRateLimiter } from "@/lib/execution/rate-limit";
import { createSubmissionAndEnqueueJob, listAuthorizedSubmissions } from "@/lib/execution/service";
import {
  createSubmissionInputSchema,
  listSubmissionsQuerySchema,
  readBoundedJsonBody,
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
  return isAllowedDeploymentOrigin(request.headers.get("origin"));
}

export async function POST(request: Request) {
  if (!isMultiplayerEnabled()) {
    return jsonResponse(
      {
        status: "execution_disabled",
        error: "Server-side code execution is disabled on Outcode Online Practice.",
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

  const bounded = await readBoundedJsonBody(request);
  if (!bounded.ok) {
    return jsonResponse({ status: "invalid", error: bounded.error }, bounded.status);
  }

  const parsed = createSubmissionInputSchema.safeParse(bounded.data);
  if (!parsed.success) {
    return jsonResponse(
      { status: "invalid", error: parsed.error.issues[0]?.message ?? "Invalid submission input." },
      400,
    );
  }

  const limit = submissionRateLimiter.consume(parsed.data.kind, profile.userId);
  if (!limit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return jsonResponse(
      {
        status: "rate_limited",
        error: "Too many execution requests. Please wait a moment and try again.",
        retryAfterSeconds,
      },
      429,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }

  const result = await createSubmissionAndEnqueueJob(getPrisma(), profile.userId, parsed.data);

  switch (result.status) {
    case "execution_disabled":
      return jsonResponse({ status: "execution_disabled", error: result.message }, 503);
    case "not_found":
      return jsonResponse({ status: "not_found", error: "Problem not found." }, 404);
    case "match_not_found":
      return jsonResponse({ status: "match_not_found", error: result.message }, 404);
    case "match_forbidden":
      return jsonResponse({ status: "match_forbidden", error: result.message }, 403);
    case "match_not_active":
    case "match_deadline_passed":
    case "match_ended":
      return jsonResponse({ status: result.status, error: result.message }, 409);
    case "problem_not_in_match":
      return jsonResponse({ status: "problem_not_in_match", error: result.message }, 400);
    case "unsupported_language":
      return jsonResponse(
        {
          status: "invalid",
          error: `Selected language is not enabled for this problem. Supported: ${result.supportedLanguages.join(", ")}.`,
        },
        400,
      );
    case "idempotency_conflict":
      return jsonResponse(
        {
          status: "idempotency_conflict",
          error: "This request ID was already used with a different submission payload.",
        },
        409,
      );
    case "concurrency_limit":
      return jsonResponse(
        {
          status: "concurrency_limit",
          error:
            result.kind === "submit"
              ? "Wait for your active submission to finish before submitting again."
              : "Wait for your active code run to finish before running again.",
        },
        429,
        { "Retry-After": "3" },
      );
    case "queue_full":
      return jsonResponse(
        {
          status: "queue_full",
          error: "The execution queue is currently full. Please retry shortly.",
        },
        503,
        { "Retry-After": "5" },
      );
    case "idempotent_replay":
      return jsonResponse({ status: "ok", replayed: true, submission: result.submission }, 200);
    case "created":
      return jsonResponse({ status: "ok", replayed: false, submission: result.submission }, 201);
  }
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return jsonResponse({ status: "unauthorized" }, 401);

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return jsonResponse({ status: "profile_required" }, 403);

  const limit = submissionRateLimiter.consume("read", profile.userId);
  if (!limit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return jsonResponse({ status: "rate_limited", retryAfterSeconds }, 429, {
      "Retry-After": String(retryAfterSeconds),
    });
  }

  const url = new URL(request.url);
  const parsed = listSubmissionsQuerySchema.safeParse({
    problemSlug: url.searchParams.get("problemSlug") ?? undefined,
    matchId: url.searchParams.get("matchId") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
  });
  if (!parsed.success) {
    return jsonResponse(
      { status: "invalid", error: parsed.error.issues[0]?.message ?? "Invalid query parameters." },
      400,
    );
  }

  const submissions = await listAuthorizedSubmissions(getPrisma(), profile.userId, parsed.data);
  return jsonResponse({ status: "ok", submissions }, 200);
}
