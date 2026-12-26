import { consumeDbRateLimit } from "@/lib/auth-lan-handoff";
import { getDeploymentMode, isAllowedDeploymentOrigin } from "@/config/deployment";
import { getPrisma } from "@/lib/db";
import {
  browserPracticeCheckInputSchema,
  upsertBrowserPracticeCheck,
} from "@/lib/execution/browser-practice";
import { readBoundedJsonBody } from "@/lib/execution/validation";
import { getPlayerProfile, getSession } from "@/lib/session";

function respond(body: unknown, status: number, retryAfter?: number) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
    },
  });
}

export async function POST(request: Request) {
  if (getDeploymentMode() !== "online_practice") return respond({ status: "disabled" }, 503);
  if (!isAllowedDeploymentOrigin(request.headers.get("origin")))
    return respond({ status: "forbidden_origin" }, 403);
  const session = await getSession();
  if (!session) return respond({ status: "unauthorized" }, 401);
  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return respond({ status: "profile_required" }, 403);

  // One fixed window per authenticated account, atomic across serverless instances.
  const db = getPrisma();
  const key = "browser-check:" + profile.userId;
  const limit = await consumeDbRateLimit(db, { key, maxAttempts: 20, windowSeconds: 60 });
  if (!limit.allowed) return respond({ status: "rate_limited" }, 429, limit.retryAfterSeconds);

  const body = await readBoundedJsonBody(request, 1024);
  if (!body.ok) return respond({ status: "invalid" }, body.status);
  const input = browserPracticeCheckInputSchema.safeParse(body.data);
  if (!input.success) return respond({ status: "invalid" }, 400);
  const result = await upsertBrowserPracticeCheck(db, profile.userId, input.data);
  return respond(
    result,
    result.status === "saved" ? 200 : result.status === "not_found" ? 404 : 400,
  );
}
