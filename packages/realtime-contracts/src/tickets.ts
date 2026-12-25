import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  REALTIME_TICKET_MIN_SECRET_LENGTH,
  REALTIME_TICKET_TTL_MS,
  REALTIME_TICKET_VERSION,
  realtimeTicketPayloadSchema,
  roomRealtimeTicketPayloadSchema,
  userRealtimeTicketPayloadSchema,
  type RealtimeTicketPayload,
  type RoomRealtimeTicketPayload,
  type UserRealtimeTicketPayload,
} from "./index.js";

const TOKEN_SEPARATOR = ".";
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"] as const;

function signSegment(encodedPayload: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(encodedPayload).digest();
}

export function isValidRealtimeSecret(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.trim().length >= REALTIME_TICKET_MIN_SECRET_LENGTH;
}

export function mintRealtimeTicket({
  userId,
  sessionId,
  roomCode,
  secret,
  nowMs = Date.now(),
  ttlMs = REALTIME_TICKET_TTL_MS,
}: {
  userId: string;
  sessionId: string;
  roomCode: string;
  secret: string;
  nowMs?: number;
  ttlMs?: number;
}): { token: string; payload: RoomRealtimeTicketPayload; expiresAt: string } {
  if (!isValidRealtimeSecret(secret)) {
    throw new Error(
      `REALTIME_TOKEN_SECRET must be at least ${REALTIME_TICKET_MIN_SECRET_LENGTH} characters.`,
    );
  }
  const exp = nowMs + ttlMs;
  const payload = roomRealtimeTicketPayloadSchema.parse({
    v: REALTIME_TICKET_VERSION,
    scope: "room",
    jti: randomUUID(),
    sub: userId,
    sid: sessionId,
    roomCode,
    iat: nowMs,
    exp,
  });

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signSegment(encodedPayload, secret).toString("base64url");

  return {
    token: `${encodedPayload}${TOKEN_SEPARATOR}${signature}`,
    payload,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function mintUserRealtimeTicket({
  userId,
  sessionId,
  secret,
  nowMs = Date.now(),
  ttlMs = REALTIME_TICKET_TTL_MS,
}: {
  userId: string;
  sessionId: string;
  secret: string;
  nowMs?: number;
  ttlMs?: number;
}): { token: string; payload: UserRealtimeTicketPayload; expiresAt: string } {
  if (!isValidRealtimeSecret(secret)) {
    throw new Error(
      `REALTIME_TOKEN_SECRET must be at least ${REALTIME_TICKET_MIN_SECRET_LENGTH} characters.`,
    );
  }
  const exp = nowMs + ttlMs;
  const payload = userRealtimeTicketPayloadSchema.parse({
    v: REALTIME_TICKET_VERSION,
    scope: "user",
    jti: randomUUID(),
    sub: userId,
    sid: sessionId,
    iat: nowMs,
    exp,
  });

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signSegment(encodedPayload, secret).toString("base64url");

  return {
    token: `${encodedPayload}${TOKEN_SEPARATOR}${signature}`,
    payload,
    expiresAt: new Date(exp).toISOString(),
  };
}

export type VerifyRealtimeTicketResult =
  | { ok: true; payload: RealtimeTicketPayload }
  | { ok: false; reason: "malformed" | "invalid_signature" | "invalid_payload" | "expired" };

export function verifyRealtimeTicket(
  token: unknown,
  secret: string,
  nowMs: number = Date.now(),
): VerifyRealtimeTicketResult {
  if (typeof token !== "string" || !isValidRealtimeSecret(secret)) {
    return { ok: false, reason: "malformed" };
  }

  const parts = token.split(TOKEN_SEPARATOR);
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: "malformed" };
  }

  const [encodedPayload, encodedSig] = parts;
  const expectedEncodedSig = signSegment(encodedPayload, secret).toString("base64url");
  const actualSigBuf = Buffer.from(encodedSig, "utf8");
  const expectedSigBuf = Buffer.from(expectedEncodedSig, "utf8");

  if (
    actualSigBuf.length !== expectedSigBuf.length ||
    !timingSafeEqual(actualSigBuf, expectedSigBuf)
  ) {
    return { ok: false, reason: "invalid_signature" };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "invalid_payload" };
  }

  const parsed = realtimeTicketPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) return { ok: false, reason: "invalid_payload" };
  if (parsed.data.exp <= nowMs || parsed.data.iat > nowMs + 5_000) {
    return { ok: false, reason: "expired" };
  }

  return { ok: true, payload: parsed.data };
}

/**
 * Bounded in-memory replay guard tracking consumed single-use ticket JTIs until their expiry.
 * Fails closed when capacity is full of unexpired JTIs instead of evicting active entries.
 * Reconnections must always mint a fresh ticket from POST /api/realtime/token.
 */
export function createTicketReplayGuard(maxEntries: number = 10_000) {
  const consumed = new Map<string, number>();

  function pruneExpired(nowMs: number) {
    for (const [jti, exp] of consumed) {
      if (exp <= nowMs) consumed.delete(jti);
    }
  }

  return {
    consume(jti: string, expMs: number, nowMs: number = Date.now()): boolean {
      if (maxEntries <= 0 || expMs <= nowMs) {
        return false;
      }
      const existingExp = consumed.get(jti);
      if (existingExp !== undefined && existingExp > nowMs) {
        return false;
      }
      if (existingExp !== undefined) {
        consumed.delete(jti);
      }
      if (consumed.size >= maxEntries) {
        pruneExpired(nowMs);
        if (consumed.size >= maxEntries) {
          return false;
        }
      }
      consumed.set(jti, expMs);
      return true;
    },
    size(): number {
      return consumed.size;
    },
    clear() {
      consumed.clear();
    },
  };
}

/**
 * Resolves allowed realtime origins using secure loopback defaults derived from baseUrl
 * plus optional comma-separated deployment origins from REALTIME_ALLOWED_ORIGINS.
 */
export function resolveAllowedRealtimeOrigins({
  baseUrl,
  configuredOrigins,
}: {
  baseUrl?: string;
  configuredOrigins?: string;
}): string[] {
  const allowed = new Set<string>();

  if (baseUrl) {
    try {
      const parsed = new URL(baseUrl);
      if (["http:", "https:"].includes(parsed.protocol)) {
        if (LOOPBACK_HOSTS.includes(parsed.hostname as (typeof LOOPBACK_HOSTS)[number])) {
          for (const hostname of LOOPBACK_HOSTS) {
            const equivalent = new URL(parsed.origin);
            equivalent.hostname = hostname;
            allowed.add(equivalent.origin);
          }
        } else {
          allowed.add(parsed.origin);
        }
      }
    } catch {
      // Ignore malformed baseUrl; caller enforces non-empty allowlist.
    }
  }

  if (configuredOrigins) {
    for (const raw of configuredOrigins.split(",")) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      try {
        const parsed = new URL(trimmed);
        if (
          ["http:", "https:"].includes(parsed.protocol) &&
          parsed.origin === trimmed.replace(/\/$/, "")
        ) {
          allowed.add(parsed.origin);
        }
      } catch {
        // Ignore malformed configured origin entries rather than crashing.
      }
    }
  }

  return [...allowed];
}
