import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { DEFAULT_PISTON_RUNTIME_VERSIONS } from "./engines/piston.ts";

export type WorkerEngineMode = "disabled" | "mock" | "piston" | "judge0";

export type RetentionPolicyConfig = {
  practiceRunHours: number;
  completedJobDays: number;
  inactivePracticeDraftDays: number;
  matchArtifactDays: number;
  batchLimit: number;
};

export type PistonWorkerConfig = {
  url: string;
  authToken: string;
  runtimeVersions: {
    cpp: string;
    python: string;
    javascript: string;
  };
};

export type WorkerConfig = {
  databaseUrl: string;
  workerId: string;
  engineMode: WorkerEngineMode;
  publicExecutionEnabled: boolean;
  mockAllowed: boolean;
  pistonAllowed: boolean;
  piston: PistonWorkerConfig | null;
  maxConcurrency: number;
  leaseDurationMs: number;
  heartbeatIntervalMs: number;
  sweepIntervalMs: number;
  cleanupIntervalMs: number;
  retryBackoffMs: readonly number[];
  shutdownTimeoutMs: number;
  retention: RetentionPolicyConfig;
};

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const VALID_ENGINE_MODES = new Set<WorkerEngineMode>(["disabled", "mock", "piston", "judge0"]);

function isLoopbackHttpUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function parseHttpOrigin(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function isHttpsOriginUrl(rawUrl: string | undefined): boolean {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && parsed.origin === trimmed.replace(/\/$/, "");
  } catch {
    return false;
  }
}

function getNormalizedDeploymentMode(
  env: Record<string, string | undefined>,
): "local_dev" | "online_practice" | "lan_multiplayer" | "invalid" {
  const raw = env.OUTCODE_DEPLOYMENT_MODE?.trim().toLowerCase();
  if (!raw) {
    return env.VERCEL === "1" ? "invalid" : "local_dev";
  }
  if (raw === "local_dev" || raw === "online_practice" || raw === "lan_multiplayer") {
    return raw;
  }
  return "invalid";
}

export function isWorkerMockAllowed(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const deploymentMode = getNormalizedDeploymentMode(env);
  if (deploymentMode !== "local_dev") return false;

  const publicEnabled = (env.EXECUTION_PUBLIC_ENABLED ?? "false").trim().toLowerCase() === "true";
  if (publicEnabled) return false;

  const nodeEnv = (env.NODE_ENV ?? "").trim().toLowerCase();
  if (nodeEnv !== "production") return true;

  const localTestOptIn =
    (env.OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST ?? "false").trim().toLowerCase() === "true";
  const hasExternalOrigins = Boolean(env.REALTIME_ALLOWED_ORIGINS?.trim());
  return localTestOptIn && !hasExternalOrigins && isLoopbackHttpUrl(env.BETTER_AUTH_URL);
}

/**
 * Local Piston execution fails closed unless:
 * - EXECUTION_PUBLIC_ENABLED is strictly false.
 * - PISTON_URL is a valid loopback endpoint (SSH tunnel to the isolated local VM) and
 *   PISTON_AUTH_TOKEN is at least 32 characters.
 * - Either:
 *   - `local_dev`: BETTER_AUTH_URL is loopback (or unset in pure unit tests) and
 *     REALTIME_ALLOWED_ORIGINS is unset; OR
 *   - `lan_multiplayer`: BETTER_AUTH_URL is an HTTPS origin (plain HTTP LAN fails closed)
 *     and any REALTIME_ALLOWED_ORIGINS entries are HTTPS.
 */
export function isWorkerLocalPistonAllowed(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const deploymentMode = getNormalizedDeploymentMode(env);
  if (deploymentMode !== "local_dev" && deploymentMode !== "lan_multiplayer") return false;

  const publicEnabled = (env.EXECUTION_PUBLIC_ENABLED ?? "false").trim().toLowerCase() === "true";
  if (publicEnabled) return false;

  const pistonOrigin = parseHttpOrigin(env.PISTON_URL);
  if (!pistonOrigin || !isLoopbackHttpUrl(pistonOrigin)) return false;

  const token = (env.PISTON_AUTH_TOKEN ?? "").trim();
  if (token.length < 32) return false;

  if (deploymentMode === "lan_multiplayer") {
    if (!isHttpsOriginUrl(env.BETTER_AUTH_URL)) return false;
    const extra = env.REALTIME_ALLOWED_ORIGINS?.trim();
    if (extra) {
      const entries = extra
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (entries.some((entry) => !isHttpsOriginUrl(entry))) return false;
    }
    return true;
  }

  if (env.REALTIME_ALLOWED_ORIGINS?.trim()) return false;
  if (env.BETTER_AUTH_URL?.trim() && !isLoopbackHttpUrl(env.BETTER_AUTH_URL)) return false;

  return true;
}

function parseIntBounded(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function loadWorkerEnv() {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, "../../web/.env"),
    path.resolve(currentDir, "../.env"),
    path.resolve(process.cwd(), "apps/web/.env"),
    path.resolve(process.cwd(), ".env"),
  ];
  for (const filePath of candidates) {
    if (existsSync(filePath)) {
      dotenv.config({ path: filePath, quiet: true });
      break;
    }
  }
}

export function resolveWorkerConfig(
  env: Record<string, string | undefined> = process.env,
): WorkerConfig {
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to start @outcode/worker.");
  }

  const rawMode = (env.EXECUTION_ENGINE ?? "disabled").trim().toLowerCase();
  const engineMode: WorkerEngineMode = VALID_ENGINE_MODES.has(rawMode as WorkerEngineMode)
    ? (rawMode as WorkerEngineMode)
    : "disabled";
  const publicExecutionEnabled =
    (env.EXECUTION_PUBLIC_ENABLED ?? "false").trim().toLowerCase() === "true";
  const mockAllowed = isWorkerMockAllowed(env);
  const pistonAllowed = isWorkerLocalPistonAllowed(env);

  const pistonOrigin = parseHttpOrigin(env.PISTON_URL);
  const pistonToken = (env.PISTON_AUTH_TOKEN ?? "").trim();
  const piston: PistonWorkerConfig | null =
    pistonOrigin && pistonToken.length >= 32
      ? {
          url: pistonOrigin,
          authToken: pistonToken,
          runtimeVersions: {
            cpp: env.PISTON_CPP_VERSION?.trim() || DEFAULT_PISTON_RUNTIME_VERSIONS.cpp,
            python: env.PISTON_PYTHON_VERSION?.trim() || DEFAULT_PISTON_RUNTIME_VERSIONS.python,
            javascript: env.PISTON_JS_VERSION?.trim() || DEFAULT_PISTON_RUNTIME_VERSIONS.javascript,
          },
        }
      : null;

  // Keep sandbox concurrency strictly capped to 1 in Phase 06E piston mode.
  const requestedConcurrency = parseIntBounded(env.WORKER_MAX_CONCURRENCY, 1, 1, 8);
  const maxConcurrency = engineMode === "piston" ? 1 : requestedConcurrency;

  return {
    databaseUrl,
    workerId: env.WORKER_ID?.trim() || `worker-${randomUUID().slice(0, 8)}`,
    engineMode,
    publicExecutionEnabled,
    mockAllowed,
    pistonAllowed,
    piston,
    maxConcurrency,
    leaseDurationMs: parseIntBounded(env.WORKER_LEASE_MS, 30_000, 1_000, 300_000),
    heartbeatIntervalMs: parseIntBounded(env.WORKER_HEARTBEAT_MS, 10_000, 250, 60_000),
    sweepIntervalMs: parseIntBounded(env.WORKER_SWEEP_MS, 5_000, 100, 60_000),
    cleanupIntervalMs: parseIntBounded(env.WORKER_CLEANUP_MS, 600_000, 10_000, 86_400_000),
    retryBackoffMs: [2_000, 6_000, 15_000],
    shutdownTimeoutMs: parseIntBounded(env.WORKER_SHUTDOWN_TIMEOUT_MS, 15_000, 500, 60_000),
    retention: {
      practiceRunHours: 24,
      completedJobDays: 7,
      inactivePracticeDraftDays: 90,
      matchArtifactDays: 30,
      batchLimit: 200,
    },
  };
}
