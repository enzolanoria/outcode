import { getPrisma } from "@/lib/db";
import { readBoundedJsonBody } from "@/lib/execution/validation";
import {
  classifyAutomatedRequest,
  extractTransientClientKey,
  isAllowedAnalyticsOrigin,
  isAnalyticsRecordingEnabled,
  resolveAnalyticsEnvironment,
  resolveAnalyticsTimeZone,
} from "@/lib/analytics/config";
import {
  consumeServerlessRateLimit,
  getLandingVisitCount,
  recordLandingVisit,
  visitorSessionPayloadSchema,
} from "@/lib/analytics/visitors";

const PUBLIC_NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

const MAX_VISIT_BODY_BYTES = 1_024;

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>) {
  return Response.json(body, {
    status,
    headers: extraHeaders
      ? { ...PUBLIC_NO_STORE_HEADERS, ...extraHeaders }
      : PUBLIC_NO_STORE_HEADERS,
  });
}

export async function GET(request: Request) {
  const environment = resolveAnalyticsEnvironment();
  const clientKey = extractTransientClientKey(request.headers);

  try {
    const prisma = getPrisma();
    const limit = await consumeServerlessRateLimit(prisma, {
      scope: "visit_read",
      environment,
      clientKey,
    });
    if (!limit.allowed) {
      return jsonResponse(
        { status: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds },
        429,
        { "Retry-After": String(limit.retryAfterSeconds) },
      );
    }

    const totalVisits = await getLandingVisitCount(prisma, environment);
    return jsonResponse({ status: "ok", totalVisits }, 200);
  } catch {
    return jsonResponse({ status: "unavailable", totalVisits: null }, 503);
  }
}

export async function POST(request: Request) {
  if (!isAllowedAnalyticsOrigin(request)) {
    return jsonResponse({ status: "forbidden_origin" }, 403);
  }

  const environment = resolveAnalyticsEnvironment();
  const timeZone = resolveAnalyticsTimeZone();

  const automatedReason = classifyAutomatedRequest(request.headers);
  if (automatedReason) {
    try {
      const totalVisits = await getLandingVisitCount(getPrisma(), environment);
      return jsonResponse(
        { status: "ok", counted: false, ignored: automatedReason, totalVisits },
        200,
      );
    } catch {
      return jsonResponse({ status: "unavailable", counted: false, totalVisits: null }, 503);
    }
  }

  if (!isAnalyticsRecordingEnabled()) {
    try {
      const totalVisits = await getLandingVisitCount(getPrisma(), environment);
      return jsonResponse(
        { status: "ok", counted: false, ignored: "recording_disabled", totalVisits },
        200,
      );
    } catch {
      return jsonResponse({ status: "unavailable", counted: false, totalVisits: null }, 503);
    }
  }

  const bounded = await readBoundedJsonBody(request, MAX_VISIT_BODY_BYTES);
  if (!bounded.ok) {
    return jsonResponse({ status: "invalid", error: bounded.error }, bounded.status);
  }

  const parsed = visitorSessionPayloadSchema.safeParse(bounded.data);
  if (!parsed.success) {
    return jsonResponse(
      {
        status: "invalid",
        error: parsed.error.issues[0]?.message ?? "Invalid visitor tracking payload.",
      },
      400,
    );
  }

  const clientKey = extractTransientClientKey(request.headers);

  try {
    const result = await recordLandingVisit(getPrisma(), {
      sessionId: parsed.data.sessionId,
      environment,
      timeZone,
      clientKey,
    });

    if (result.status === "rate_limited") {
      return jsonResponse(
        { status: "rate_limited", retryAfterSeconds: result.retryAfterSeconds },
        429,
        { "Retry-After": String(result.retryAfterSeconds) },
      );
    }

    return jsonResponse(
      { status: "ok", counted: result.counted, totalVisits: result.totalVisits },
      200,
    );
  } catch {
    return jsonResponse({ status: "unavailable", counted: false, totalVisits: null }, 503);
  }
}
