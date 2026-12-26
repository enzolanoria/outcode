import { isAllowedDeploymentOrigin, resolveDeploymentConfig } from "@/config/deployment";
import {
  consumeDbRateLimit,
  isValidLanHandoffPepper,
  redeemLanHandoffCode,
} from "@/lib/auth-lan-handoff";
import { getPrisma } from "@/lib/db";
import { readBoundedJsonBody } from "@/lib/execution/validation";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

const MAX_REDEEM_BODY_BYTES = 1_024;

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>) {
  return Response.json(body, {
    status,
    headers: extraHeaders ? { ...PRIVATE_HEADERS, ...extraHeaders } : PRIVATE_HEADERS,
  });
}

function extractClientIp(request: Request, trustedHeaders: readonly string[]): string {
  for (const headerName of trustedHeaders) {
    const raw = request.headers.get(headerName);
    if (!raw) continue;
    const parts = raw
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    // Use rightmost entry appended by the immediate trusted proxy (e.g. local Caddy).
    const candidate = parts[parts.length - 1];
    if (candidate) return candidate.slice(0, 64);
  }
  return "lan-direct";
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

  if (!deployment.lanHandoffRedeemEnabled || !deployment.useSecureCookies) {
    return jsonResponse(
      {
        status: "mode_not_supported",
        error: "LAN handoff redemption is only available on an HTTPS LAN multiplayer host.",
      },
      403,
    );
  }

  if (!isAllowedDeploymentOrigin(request.headers.get("origin"))) {
    return jsonResponse({ status: "forbidden_origin" }, 403);
  }

  const pepper = process.env.LAN_HANDOFF_PEPPER;
  const authSecret = process.env.BETTER_AUTH_SECRET?.trim();
  if (!isValidLanHandoffPepper(pepper) || !authSecret || authSecret.length < 32) {
    return jsonResponse(
      {
        status: "handoff_unavailable",
        error: "LAN handoff authentication is not configured securely on this host.",
      },
      503,
    );
  }

  const prisma = getPrisma();
  const clientIp = extractClientIp(request, deployment.ipAddressHeaders);
  const limit = await consumeDbRateLimit(prisma, {
    key: `lan-handoff:redeem:${clientIp}`,
    windowSeconds: 60,
    maxAttempts: 5,
  });

  if (!limit.allowed) {
    return jsonResponse(
      {
        status: "rate_limited",
        error: "Too many sign-in attempts. Wait a minute and try again.",
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      429,
      { "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  const bounded = await readBoundedJsonBody(request, MAX_REDEEM_BODY_BYTES);
  if (!bounded.ok) {
    return jsonResponse({ status: "invalid", error: bounded.error }, bounded.status);
  }

  const rawCode =
    bounded.data && typeof bounded.data === "object" && !Array.isArray(bounded.data)
      ? (bounded.data as { code?: unknown }).code
      : undefined;

  const result = await redeemLanHandoffCode(prisma, {
    rawCode,
    pepper,
    authSecret,
    secureCookie: true,
    ipAddress: clientIp === "lan-direct" ? null : clientIp,
    userAgent: request.headers.get("user-agent"),
  });

  if (!result.ok) {
    return jsonResponse(
      {
        status: "invalid_or_expired",
        error:
          "Code is invalid, expired, or already used. Generate a new code on Outcode Online Practice.",
      },
      401,
    );
  }

  return jsonResponse(
    {
      status: "ok",
      expiresAt: result.expiresAt,
    },
    200,
    {
      "Set-Cookie": result.setCookieHeader,
    },
  );
}
