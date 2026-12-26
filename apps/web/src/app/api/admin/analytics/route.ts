import { getPrisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { resolveAnalyticsEnvironment, resolveAnalyticsTimeZone } from "@/lib/analytics/config";
import { isAnalyticsOwnerSession } from "@/lib/analytics/owner";
import { consumeServerlessRateLimit, getOwnerAnalyticsReport } from "@/lib/analytics/visitors";

const PRIVATE_ADMIN_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  Vary: "Cookie",
};

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>) {
  return Response.json(body, {
    status,
    headers: extraHeaders ? { ...PRIVATE_ADMIN_HEADERS, ...extraHeaders } : PRIVATE_ADMIN_HEADERS,
  });
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return jsonResponse({ status: "unauthorized", error: "Authentication required." }, 401);
  }

  if (!isAnalyticsOwnerSession(session)) {
    return jsonResponse({ status: "forbidden", error: "Owner authorization required." }, 403);
  }

  const environment = resolveAnalyticsEnvironment();
  const timeZone = resolveAnalyticsTimeZone();
  const url = new URL(request.url);
  const range = url.searchParams.get("range");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  try {
    const prisma = getPrisma();
    const limit = await consumeServerlessRateLimit(prisma, {
      scope: "admin_read",
      environment,
      clientKey: session.user.id,
    });
    if (!limit.allowed) {
      return jsonResponse(
        { status: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds },
        429,
        { "Retry-After": String(limit.retryAfterSeconds) },
      );
    }

    const result = await getOwnerAnalyticsReport(prisma, {
      environment,
      timeZone,
      range,
      from,
      to,
    });

    if (result.status === "invalid") {
      return jsonResponse({ status: "invalid", error: result.error }, 400);
    }

    return jsonResponse({ status: "ok", report: result.report }, 200);
  } catch {
    return jsonResponse(
      { status: "unavailable", error: "Visitor analytics are temporarily unavailable." },
      503,
    );
  }
}
