import { getPrisma } from "@/lib/db";
import { submissionRateLimiter } from "@/lib/execution/rate-limit";
import { getAuthorizedSubmissionById } from "@/lib/execution/service";
import { submissionIdParamSchema } from "@/lib/execution/validation";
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

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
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

  const { id } = await context.params;
  const parsedId = submissionIdParamSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonResponse({ status: "not_found" }, 404);
  }

  const submission = await getAuthorizedSubmissionById(getPrisma(), profile.userId, parsedId.data);
  if (!submission) {
    return jsonResponse({ status: "not_found" }, 404);
  }

  return jsonResponse({ status: "ok", submission }, 200);
}
