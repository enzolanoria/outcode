import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

export type WorkerEngineMode = "disabled" | "mock" | "judge0";

export type RetentionPolicyConfig = {
  practiceRunHours: number;
  completedJobDays: number;
  inactivePracticeDraftDays: number;
  matchArtifactDays: number;
  batchLimit: number;
};

export type WorkerConfig = {
  databaseUrl: string;
  workerId: string;
  engineMode: WorkerEngineMode;
  publicExecutionEnabled: boolean;
  mockAllowed: boolean;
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
const VALID_ENGINE_MODES = new Set<WorkerEngineMode>(["disabled", "mock", "judge0"]);

function isLoopbackAuthUrl(rawUrl: string | undefined): boolean {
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

export function isWorkerMockAllowed(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const publicEnabled = (env.EXECUTION_PUBLIC_ENABLED ?? "false").trim().toLowerCase() === "true";
  if (publicEnabled) return false;

  const nodeEnv = (env.NODE_ENV ?? "").trim().toLowerCase();
  if (nodeEnv !== "production") return true;

  const localTestOptIn =
    (env.OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST ?? "false").trim().toLowerCase() === "true";
  const hasExternalOrigins = Boolean(env.REALTIME_ALLOWED_ORIGINS?.trim());
  return localTestOptIn && !hasExternalOrigins && isLoopbackAuthUrl(env.BETTER_AUTH_URL);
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

  return {
    databaseUrl,
    workerId: env.WORKER_ID?.trim() || `worker-${randomUUID().slice(0, 8)}`,
    engineMode,
    publicExecutionEnabled,
    mockAllowed,
    maxConcurrency: parseIntBounded(env.WORKER_MAX_CONCURRENCY, 2, 1, 8),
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
