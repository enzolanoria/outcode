import { resolveAllowedRealtimeOrigins } from "@outcode/realtime-contracts/tickets";

export type DeploymentMode = "local_dev" | "online_practice" | "lan_multiplayer";

export const DEPLOYMENT_MODES: readonly DeploymentMode[] = [
  "local_dev",
  "online_practice",
  "lan_multiplayer",
] as const;

export const LOCAL_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const LAN_SESSION_TTL_SECONDS = 60 * 60 * 4; // 4 hours

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const ALLOWED_PROXY_IP_HEADERS = new Set([
  "x-vercel-forwarded-for",
  "x-forwarded-for",
  "x-real-ip",
]);

export type DeploymentConfig = {
  mode: DeploymentMode;
  baseOrigin: string;
  isHttps: boolean;
  useSecureCookies: boolean;
  rateLimitStorage: "memory" | "database";
  passwordAuthEnabled: boolean;
  lanHandoffCreateEnabled: boolean;
  lanHandoffRedeemEnabled: boolean;
  multiplayerEnabled: boolean;
  sessionExpiresInSeconds: number;
  trustedOrigins: string[];
  ipAddressHeaders: string[];
};

export function isLoopbackOrigin(rawUrl: string | undefined): boolean {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase()) &&
      parsed.origin === trimmed.replace(/\/$/, "")
    );
  } catch {
    return false;
  }
}

export function parseStrictOriginUrl(rawUrl: string | undefined): URL | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    if (parsed.origin !== trimmed.replace(/\/$/, "")) return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Resolves the explicit deployment mode with fail-closed behavior:
 * - Unset defaults to `local_dev` ONLY outside Vercel (`VERCEL !== "1"`).
 * - On Vercel (`VERCEL === "1"`), `OUTCODE_DEPLOYMENT_MODE` must be explicitly configured
 *   (typically `online_practice`).
 * - Any unrecognized value throws immediately.
 */
export function parseDeploymentMode(
  env: Record<string, string | undefined> = process.env,
): DeploymentMode {
  const raw = env.OUTCODE_DEPLOYMENT_MODE?.trim().toLowerCase();
  if (!raw) {
    if (env.VERCEL === "1") {
      throw new Error(
        "OUTCODE_DEPLOYMENT_MODE must be explicitly set to 'online_practice' on Vercel deployments.",
      );
    }
    return "local_dev";
  }

  if (raw === "local_dev" || raw === "online_practice" || raw === "lan_multiplayer") {
    return raw;
  }

  throw new Error(
    `Invalid OUTCODE_DEPLOYMENT_MODE "${env.OUTCODE_DEPLOYMENT_MODE}". Expected one of: local_dev, online_practice, lan_multiplayer.`,
  );
}

/**
 * Safe accessor for UI and server route gating. Returns the resolved mode or fails closed
 * by throwing on invalid configuration.
 */
export function getDeploymentMode(
  env: Record<string, string | undefined> = process.env,
): DeploymentMode {
  return parseDeploymentMode(env);
}

export function isMultiplayerEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return parseDeploymentMode(env) !== "online_practice";
}

export function isPasswordAuthEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return parseDeploymentMode(env) !== "lan_multiplayer";
}

export function isLanHandoffCreateEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return parseDeploymentMode(env) === "online_practice";
}

export function isLanHandoffRedeemEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return parseDeploymentMode(env) === "lan_multiplayer";
}

function resolveProxyIpHeaders(
  mode: DeploymentMode,
  env: Record<string, string | undefined>,
): string[] {
  if (mode === "local_dev") return [];

  const configured = env.AUTH_TRUST_PROXY_IP_HEADER?.trim().toLowerCase();
  if (configured) {
    if (!ALLOWED_PROXY_IP_HEADERS.has(configured)) {
      throw new Error(
        `Unsupported AUTH_TRUST_PROXY_IP_HEADER "${env.AUTH_TRUST_PROXY_IP_HEADER}". Allowed: x-vercel-forwarded-for, x-forwarded-for, x-real-ip.`,
      );
    }
    return [configured];
  }

  if (mode === "online_practice") {
    return ["x-vercel-forwarded-for"];
  }

  // In lan_multiplayer behind a local reverse proxy (e.g., Caddy), proxy IP extraction is
  // strictly opt-in via AUTH_TRUST_PROXY_IP_HEADER to prevent header spoofing when unset.
  return [];
}

/**
 * Validates and resolves full deployment mode configuration with fail-closed security checks:
 * - `local_dev`: requires loopback `BETTER_AUTH_URL` (`http:` or `https:`).
 * - `online_practice`: requires HTTPS `BETTER_AUTH_URL`, disables multiplayer/server execution,
 *   requires non-local avatar storage, enables HTTPS password auth + LAN handoff code creation.
 * - `lan_multiplayer`: requires HTTPS `BETTER_AUTH_URL` (rejects plain HTTP LAN so handoff
 *   codes and session cookies are never transmitted unencrypted), disables password auth,
 *   enables LAN handoff redemption + multiplayer + 4-hour sessions.
 */
export function resolveDeploymentConfig(
  env: Record<string, string | undefined> = process.env,
): DeploymentConfig {
  const mode = parseDeploymentMode(env);
  const rawBaseUrl = env.BETTER_AUTH_URL?.trim();
  const baseURL = parseStrictOriginUrl(rawBaseUrl);

  if (!baseURL) {
    throw new Error(
      "BETTER_AUTH_URL must be a valid origin (e.g. https://outcode.example.com or http://127.0.0.1:3000) without path, query, or credentials.",
    );
  }

  const isHttps = baseURL.protocol === "https:";
  const isLoopback = LOOPBACK_HOSTS.has(baseURL.hostname.toLowerCase());

  if (mode === "local_dev") {
    if (!isLoopback) {
      throw new Error(
        "OUTCODE_DEPLOYMENT_MODE=local_dev requires a loopback BETTER_AUTH_URL (localhost, 127.0.0.1, or [::1]).",
      );
    }
  }

  if (mode === "online_practice") {
    if (!isHttps) {
      throw new Error(
        "OUTCODE_DEPLOYMENT_MODE=online_practice requires an HTTPS BETTER_AUTH_URL so passwords and session cookies never cross plain HTTP.",
      );
    }
    const avatarDriver = (env.AVATAR_STORAGE_DRIVER ?? "supabase").trim().toLowerCase();
    if (avatarDriver === "local") {
      throw new Error(
        "OUTCODE_DEPLOYMENT_MODE=online_practice cannot use AVATAR_STORAGE_DRIVER=local. Configure AVATAR_STORAGE_DRIVER=supabase.",
      );
    }
    const execMode = (env.EXECUTION_ENGINE ?? "disabled").trim().toLowerCase();
    if (execMode !== "disabled") {
      throw new Error(
        `OUTCODE_DEPLOYMENT_MODE=online_practice requires EXECUTION_ENGINE=disabled (got "${execMode}").`,
      );
    }
    if ((env.EXECUTION_PUBLIC_ENABLED ?? "false").trim().toLowerCase() === "true") {
      throw new Error("EXECUTION_PUBLIC_ENABLED must be false in online_practice mode.");
    }
  }

  if (mode === "lan_multiplayer") {
    if (!isHttps) {
      throw new Error(
        "OUTCODE_DEPLOYMENT_MODE=lan_multiplayer requires an HTTPS BETTER_AUTH_URL (e.g. https://outcode-lan.duckdns.org:3443 via local Caddy TLS). Plain HTTP LAN is rejected because handoff codes and session cookies would be exposed on Wi-Fi.",
      );
    }
    if ((env.EXECUTION_PUBLIC_ENABLED ?? "false").trim().toLowerCase() === "true") {
      throw new Error("EXECUTION_PUBLIC_ENABLED must be false in lan_multiplayer mode.");
    }
    const execMode = (env.EXECUTION_ENGINE ?? "disabled").trim().toLowerCase();
    if (execMode === "mock") {
      throw new Error("EXECUTION_ENGINE=mock is forbidden in lan_multiplayer mode.");
    }
  }

  const trustedOrigins =
    mode === "local_dev"
      ? ["localhost", "127.0.0.1", "[::1]"].map((hostname) => {
          const origin = new URL(baseURL.origin);
          origin.hostname = hostname;
          return origin.origin;
        })
      : resolveAllowedRealtimeOrigins({
          baseUrl: baseURL.origin,
          configuredOrigins: env.REALTIME_ALLOWED_ORIGINS,
        }).filter((origin) => origin.startsWith("https://"));

  if (trustedOrigins.length === 0) {
    throw new Error("No valid trusted origins resolved for deployment mode.");
  }

  return {
    mode,
    baseOrigin: baseURL.origin,
    isHttps,
    useSecureCookies: isHttps,
    rateLimitStorage: mode === "local_dev" ? "memory" : "database",
    passwordAuthEnabled: mode !== "lan_multiplayer",
    lanHandoffCreateEnabled: mode === "online_practice",
    lanHandoffRedeemEnabled: mode === "lan_multiplayer",
    multiplayerEnabled: mode !== "online_practice",
    sessionExpiresInSeconds:
      mode === "lan_multiplayer" ? LAN_SESSION_TTL_SECONDS : LOCAL_SESSION_TTL_SECONDS,
    trustedOrigins,
    ipAddressHeaders: resolveProxyIpHeaders(mode, env),
  };
}

/**
 * Checks whether an incoming HTTP `Origin` header matches the allowed origins for the active
 * deployment mode. Rejects missing origins and rejects plain `http://` origins in non-local modes.
 */
export function isAllowedDeploymentOrigin(
  requestOrigin: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const origin = requestOrigin?.trim();
  if (!origin) return false;
  try {
    const config = resolveDeploymentConfig(env);
    return config.trustedOrigins.includes(origin);
  } catch {
    return false;
  }
}

/**
 * Resolves the runtime Socket.IO server URL sent to browsers by `POST /api/realtime/token`.
 * Allows LAN IP / hostname changes without rebuilding Next.js.
 * Priority:
 *   1. `REALTIME_PUBLIC_URL` (server runtime env var — preferred for LAN / dynamic hosts)
 *   2. In `lan_multiplayer`, `BETTER_AUTH_URL` (single-port Caddy HTTPS proxy forwarding `/socket.io/*`)
 *   3. `NEXT_PUBLIC_REALTIME_URL` (legacy local dev fallback)
 *   4. `http://127.0.0.1:4001` (local_dev loopback default only)
 */
export function resolveRealtimePublicUrl(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const mode = parseDeploymentMode(env);
  if (mode === "online_practice") {
    return null;
  }

  const runtimeCandidate = parseStrictOriginUrl(env.REALTIME_PUBLIC_URL);
  if (runtimeCandidate) {
    if (mode === "lan_multiplayer" && runtimeCandidate.protocol !== "https:") {
      return null;
    }
    return runtimeCandidate.origin;
  }

  if (mode === "lan_multiplayer") {
    const baseCandidate = parseStrictOriginUrl(env.BETTER_AUTH_URL);
    if (baseCandidate && baseCandidate.protocol === "https:") {
      return baseCandidate.origin;
    }
    return null;
  }

  const legacyCandidate = parseStrictOriginUrl(env.NEXT_PUBLIC_REALTIME_URL);
  if (legacyCandidate) {
    return legacyCandidate.origin;
  }

  return "http://127.0.0.1:4001";
}
