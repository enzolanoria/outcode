import { isAllowedDeploymentOrigin, resolveDeploymentConfig } from "@/config/deployment";
import {
  consumeDbRateLimit,
  createLanHandoffCode,
  isValidLanHandoffPepper,
} from "@/lib/auth-lan-handoff";
import { getPrisma } from "@/lib/db";
import { getSession } from "@/lib/session";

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

export async function POST(request: Request) {
  let deployment;
  try {
    deployment = resolveDeploymentConfig();
  } catch {
    return jsonResponse(
      { status: "misconfigured", error: "Deployment configuration is invalid." },
      503,
    );
  }

  if (!deployment.lanHandoffCreateEnabled || !deployment.useSecureCookies) {
    return jsonResponse(
      {
        status: "mode_not_supported",
        error: "LAN handoff codes can only be generated on Outcode Online Practice over HTTPS.",
      },
      403,
    );
  }

  if (!isAllowedDeploymentOrigin(request.headers.get("origin"))) {
    return jsonResponse({ status: "forbidden_origin" }, 403);
  }

  const pepper = process.env.LAN_HANDOFF_PEPPER;
  if (!isValidLanHandoffPepper(pepper)) {
    return jsonResponse(
      {
        status: "handoff_unavailable",
        error: "LAN handoff is not configured on this instance.",
      },
      503,
    );
  }

  const session = await getSession();
  if (!session) {
    return jsonResponse({ status: "unauthorized" }, 401);
  }

  const prisma = getPrisma();
  const limit = await consumeDbRateLimit(prisma, {
    key: `lan-handoff:create:${session.user.id}`,
    windowSeconds: 60,
    maxAttempts: 5,
  });

  if (!limit.allowed) {
    return jsonResponse(
      {
        status: "rate_limited",
        error: "Too many LAN handoff codes requested. Wait a moment and try again.",
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      429,
      { "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  const handoff = await createLanHandoffCode(prisma, {
    userId: session.user.id,
    pepper,
  });

  return jsonResponse(
    {
      status: "ok",
      code: handoff.code,
      expiresAt: handoff.expiresAt,
      ttlSeconds: handoff.ttlSeconds,
    },
    201,
  );
}
