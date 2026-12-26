import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

type OwnerSessionLike = {
  user?: {
    id?: string | null;
  } | null;
} | null;

/**
 * Valid immutable Better Auth / UUID database user IDs are 12–128 ASCII
 * identifier characters (`[A-Za-z0-9_-]`), never emails, whitespace, or placeholders.
 */
const VALID_OWNER_USER_ID_RE = /^[A-Za-z0-9_-]{12,128}$/;
const PLACEHOLDER_RE = /replace|placeholder|example|your[_-]?user[_-]?id|changeme/i;

function constantTimeEqual(a: string, b: string): boolean {
  const hashA = createHash("sha256").update(a).digest();
  const hashB = createHash("sha256").update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

export function isValidConfiguredOwnerUserId(value: string | undefined): value is string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return false;
  if (!VALID_OWNER_USER_ID_RE.test(trimmed)) return false;
  if (PLACEHOLDER_RE.test(trimmed)) return false;
  return true;
}

/**
 * Server-only fail-closed owner authorization for private analytics.
 * Matches the authenticated user's immutable database ID (`session.user.id`)
 * strictly against the server-only `OUTCODE_OWNER_USER_ID` environment variable.
 * Denies access by default when the variable is missing or invalid.
 * Never relies on usernames, emails, editable profile fields, or client checks.
 */
export function isAnalyticsOwnerSession(
  session: OwnerSessionLike,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const userId = session?.user?.id?.trim();
  if (!userId) return false;

  const configuredOwnerId = env.OUTCODE_OWNER_USER_ID;
  if (!isValidConfiguredOwnerUserId(configuredOwnerId)) {
    return false;
  }

  return constantTimeEqual(userId, configuredOwnerId.trim());
}
