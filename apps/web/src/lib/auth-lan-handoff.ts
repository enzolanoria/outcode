import { createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { LAN_SESSION_TTL_SECONDS } from "@/config/deployment";

export const LAN_HANDOFF_TTL_SECONDS = 60;
export const LAN_HANDOFF_MIN_PEPPER_LENGTH = 32;
export const LAN_HANDOFF_CODE_LENGTH = 10;

// Unambiguous Crockford-like 32-character alphabet (no 0/O/1/I/L): 32^10 = 2^50 (~1.12e15) combinations.
const LAN_HANDOFF_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const LAN_HANDOFF_ALPHABET_SET = new Set(LAN_HANDOFF_ALPHABET.split(""));
const HMAC_DOMAIN_PREFIX = "outcode:lan-handoff:v1:";

export const AUTH_COOKIE_PREFIX = "outcode";

export function isValidLanHandoffPepper(pepper: string | undefined): pepper is string {
  return typeof pepper === "string" && pepper.trim().length >= LAN_HANDOFF_MIN_PEPPER_LENGTH;
}

export function normalizeLanHandoffCode(rawCode: unknown): string | null {
  if (typeof rawCode !== "string") return null;
  const cleaned = rawCode.replace(/[\s-]+/g, "").toUpperCase();
  if (cleaned.length !== LAN_HANDOFF_CODE_LENGTH) return null;
  for (const ch of cleaned) {
    if (!LAN_HANDOFF_ALPHABET_SET.has(ch)) return null;
  }
  return cleaned;
}

export function formatLanHandoffCode(normalizedCode: string): string {
  return `${normalizedCode.slice(0, 5)}-${normalizedCode.slice(5)}`;
}

export function generateLanHandoffCode(): { normalized: string; formatted: string } {
  let normalized = "";
  for (let i = 0; i < LAN_HANDOFF_CODE_LENGTH; i += 1) {
    normalized += LAN_HANDOFF_ALPHABET[randomInt(0, LAN_HANDOFF_ALPHABET.length)];
  }
  return {
    normalized,
    formatted: formatLanHandoffCode(normalized),
  };
}

export function hashLanHandoffCode(normalizedCode: string, pepper: string): string {
  if (!isValidLanHandoffPepper(pepper)) {
    throw new Error(
      `LAN_HANDOFF_PEPPER must be at least ${LAN_HANDOFF_MIN_PEPPER_LENGTH} characters.`,
    );
  }
  return createHmac("sha256", pepper.trim())
    .update(`${HMAC_DOMAIN_PREFIX}${normalizedCode}`)
    .digest("hex");
}

/**
 * Produces a native Better Auth / `better-call` signed session `Set-Cookie` header.
 * Matches `better-call`'s `serializeSignedCookie`:
 *   value = encodeURIComponent(`${token}.${HMAC_SHA256_BASE64(token, secret)}`)
 * When `secure` is true, prefixes cookie name with `__Secure-` and enforces `Secure`.
 */
export function signBetterAuthSessionCookie({
  token,
  secret,
  maxAgeSeconds,
  secure,
  cookiePrefix = AUTH_COOKIE_PREFIX,
}: {
  token: string;
  secret: string;
  maxAgeSeconds: number;
  secure: boolean;
  cookiePrefix?: string;
}): { cookieName: string; signedValue: string; setCookieHeader: string } {
  if (!secret || secret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be at least 32 characters.");
  }
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  const signedValue = encodeURIComponent(`${token}.${signature}`);
  const baseName = `${cookiePrefix}.session_token`;
  const cookieName = secure ? `__Secure-${baseName}` : baseName;
  const maxAge = Math.max(0, Math.floor(maxAgeSeconds));
  const attributes = [
    `Max-Age=${maxAge}`,
    "Path=/",
    "HttpOnly",
    ...(secure ? ["Secure"] : []),
    "SameSite=Lax",
  ];
  return {
    cookieName,
    signedValue,
    setCookieHeader: `${cookieName}=${signedValue}; ${attributes.join("; ")}`,
  };
}

export type DbRateLimitResult =
  { allowed: true; remaining: number } | { allowed: false; retryAfterSeconds: number };

/**
 * Database-backed fixed-window rate limiter using the shared `rate_limit` table.
 * Atomic single-statement upsert so concurrent requests and serverless cold starts
 * cannot bypass rate limits.
 */
export async function consumeDbRateLimit(
  prisma: PrismaClient,
  {
    key,
    windowSeconds,
    maxAttempts,
    nowMs = Date.now(),
  }: {
    key: string;
    windowSeconds: number;
    maxAttempts: number;
    nowMs?: number;
  },
): Promise<DbRateLimitResult> {
  const windowMs = BigInt(windowSeconds * 1000);
  const nowBigInt = BigInt(Math.floor(nowMs));
  const rowId = randomUUID();

  const rows = await prisma.$queryRaw<Array<{ count: number; lastRequest: bigint }>>`
    INSERT INTO "rate_limit" ("id", "key", "count", "lastRequest")
    VALUES (${rowId}, ${key}, 1, ${nowBigInt})
    ON CONFLICT ("key") DO UPDATE
    SET
      "count" = CASE
        WHEN (${nowBigInt} - "rate_limit"."lastRequest") >= ${windowMs} THEN 1
        ELSE "rate_limit"."count" + 1
      END,
      "lastRequest" = CASE
        WHEN (${nowBigInt} - "rate_limit"."lastRequest") >= ${windowMs} THEN ${nowBigInt}
        ELSE "rate_limit"."lastRequest"
      END
    RETURNING "count", "lastRequest"
  `;

  const row = rows[0];
  if (!row) {
    return { allowed: false, retryAfterSeconds: windowSeconds };
  }

  if (row.count > maxAttempts) {
    const elapsedMs = Number(nowBigInt - BigInt(row.lastRequest));
    const remainingMs = Math.max(1000, windowSeconds * 1000 - elapsedMs);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - row.count),
  };
}

export type CreateLanHandoffResult = {
  code: string;
  expiresAt: string;
  ttlSeconds: number;
};

/**
 * Issues a single-use, short-lived (60 s default) LAN authentication handoff code.
 * Stores only the HMAC-SHA256 hash in `lan_auth_handoff`; plaintext is returned once to the user.
 */
export async function createLanHandoffCode(
  prisma: PrismaClient,
  {
    userId,
    pepper,
    ttlSeconds = LAN_HANDOFF_TTL_SECONDS,
    now = new Date(),
  }: {
    userId: string;
    pepper: string;
    ttlSeconds?: number;
    now?: Date;
  },
): Promise<CreateLanHandoffResult> {
  if (!isValidLanHandoffPepper(pepper)) {
    throw new Error(
      `LAN_HANDOFF_PEPPER must be at least ${LAN_HANDOFF_MIN_PEPPER_LENGTH} characters.`,
    );
  }

  // Prune expired or already-consumed handoff codes belonging to this user.
  await prisma.lanAuthHandoff.deleteMany({
    where: {
      userId,
      OR: [{ expiresAt: { lte: now } }, { consumedAt: { not: null } }],
    },
  });

  const { normalized, formatted } = generateLanHandoffCode();
  const codeHash = hashLanHandoffCode(normalized, pepper);
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

  await prisma.lanAuthHandoff.create({
    data: {
      codeHash,
      userId,
      createdAt: now,
      expiresAt,
    },
  });

  return {
    code: formatted,
    expiresAt: expiresAt.toISOString(),
    ttlSeconds,
  };
}

export type RedeemLanHandoffResult =
  | {
      ok: true;
      userId: string;
      sessionId: string;
      expiresAt: string;
      cookieName: string;
      setCookieHeader: string;
    }
  | {
      ok: false;
      reason: "invalid_or_expired";
    };

/**
 * Atomically redeems a single-use LAN authentication handoff code:
 * - Uses `UPDATE ... WHERE "codeHash" = $1 AND "consumedAt" IS NULL AND "expiresAt" > UTC NOW`
 *   so concurrent replay attempts are serialized by PostgreSQL row locking and only one succeeds.
 * - Creates a dedicated 4-hour `session` row in PostgreSQL and signs a native Better Auth
 *   `__Secure-outcode.session_token` cookie using the LAN host's own `BETTER_AUTH_SECRET`.
 */
export async function redeemLanHandoffCode(
  prisma: PrismaClient,
  {
    rawCode,
    pepper,
    authSecret,
    secureCookie = true,
    ipAddress = null,
    userAgent = null,
    sessionTtlSeconds = LAN_SESSION_TTL_SECONDS,
  }: {
    rawCode: unknown;
    pepper: string;
    authSecret: string;
    secureCookie?: boolean;
    ipAddress?: string | null;
    userAgent?: string | null;
    sessionTtlSeconds?: number;
  },
): Promise<RedeemLanHandoffResult> {
  if (!isValidLanHandoffPepper(pepper)) {
    throw new Error(
      `LAN_HANDOFF_PEPPER must be at least ${LAN_HANDOFF_MIN_PEPPER_LENGTH} characters.`,
    );
  }
  if (!authSecret || authSecret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be at least 32 characters.");
  }

  const normalized = normalizeLanHandoffCode(rawCode);
  if (!normalized) {
    return { ok: false, reason: "invalid_or_expired" };
  }

  const codeHash = hashLanHandoffCode(normalized, pepper);

  const consumed = await prisma.$queryRaw<Array<{ id: string; userId: string }>>`
    UPDATE "lan_auth_handoff"
    SET "consumedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
    WHERE "codeHash" = ${codeHash}
      AND "consumedAt" IS NULL
      AND "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
    RETURNING "id", "userId"
  `;

  const matched = consumed[0];
  if (!matched) {
    return { ok: false, reason: "invalid_or_expired" };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + sessionTtlSeconds * 1000);
  const sessionId = randomBytes(16).toString("hex");
  const sessionToken = randomBytes(32).toString("base64url");

  await prisma.session.create({
    data: {
      id: sessionId,
      token: sessionToken,
      userId: matched.userId,
      expiresAt,
      createdAt: now,
      updatedAt: now,
      ipAddress: ipAddress?.slice(0, 128) ?? null,
      userAgent: userAgent?.slice(0, 512) ?? null,
    },
  });

  const signed = signBetterAuthSessionCookie({
    token: sessionToken,
    secret: authSecret,
    maxAgeSeconds: sessionTtlSeconds,
    secure: secureCookie,
  });

  return {
    ok: true,
    userId: matched.userId,
    sessionId,
    expiresAt: expiresAt.toISOString(),
    cookieName: signed.cookieName,
    setCookieHeader: signed.setCookieHeader,
  };
}
