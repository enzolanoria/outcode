import "server-only";
import {
  EXECUTION_LIMITS,
  type EffectiveExecutionLimits,
  type ExecutionLanguage,
  type SubmissionVerdict,
} from "../../config/execution";

export type ExecutionEngineMode = "disabled" | "mock" | "piston" | "judge0";

export type ExecutionEngineConfig = {
  mode: ExecutionEngineMode;
  publicExecutionEnabled: boolean;
  pistonUrl: string | null;
  hasPistonAuthToken: boolean;
  judge0Url: string | null;
  hasJudge0AuthToken: boolean;
};

export type ExecutionRequest = {
  language: ExecutionLanguage;
  sourceCode: string;
  stdin: string;
  limits: EffectiveExecutionLimits;
};

export type ExecutionRawResult =
  | {
      ok: true;
      verdict: SubmissionVerdict;
      stdout: string;
      stderr: string;
      compileOutput: string | null;
      runtimeMs: number | null;
      memoryKb: number | null;
    }
  | {
      ok: false;
      reason: "execution_disabled" | "engine_unavailable" | "invalid_request";
      message: string;
    };

/**
 * Minimal server-only execution engine boundary.
 * Implementations must NEVER execute user-submitted code on the host, web server,
 * realtime server, or worker process.
 */
export interface ExecutionEngine {
  readonly kind: ExecutionEngineMode;
  healthCheck(): Promise<{ ok: boolean; reason?: string }>;
  execute(request: ExecutionRequest): Promise<ExecutionRawResult>;
}

const VALID_MODES = new Set<ExecutionEngineMode>(["disabled", "mock", "piston", "judge0"]);

function parseHttpOrigin(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (["http:", "https:"].includes(parsed.protocol)) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function resolveExecutionEngineConfig(
  env: Record<string, string | undefined> = process.env,
): ExecutionEngineConfig {
  const rawMode = (env.EXECUTION_ENGINE ?? "disabled").trim().toLowerCase();
  const mode: ExecutionEngineMode = VALID_MODES.has(rawMode as ExecutionEngineMode)
    ? (rawMode as ExecutionEngineMode)
    : "disabled";

  const publicExecutionEnabled =
    (env.EXECUTION_PUBLIC_ENABLED ?? "false").trim().toLowerCase() === "true";

  const pistonUrl = parseHttpOrigin(env.PISTON_URL);
  const hasPistonAuthToken = (env.PISTON_AUTH_TOKEN?.trim().length ?? 0) >= 32;

  const judge0Url = parseHttpOrigin(env.JUDGE0_URL);
  const hasJudge0AuthToken = (env.JUDGE0_AUTH_TOKEN?.trim().length ?? 0) >= 16;

  return {
    mode,
    publicExecutionEnabled,
    pistonUrl,
    hasPistonAuthToken,
    judge0Url,
    hasJudge0AuthToken,
  };
}

export function validateExecutionRequestBounds(request: ExecutionRequest): string | null {
  if (Buffer.byteLength(request.sourceCode, "utf8") > EXECUTION_LIMITS.MAX_SOURCE_CODE_BYTES) {
    return "Source code exceeds the 64 KiB limit.";
  }
  if (Buffer.byteLength(request.stdin, "utf8") > EXECUTION_LIMITS.MAX_CUSTOM_INPUT_BYTES) {
    return "Input exceeds the 16 KiB limit.";
  }
  return null;
}

/**
 * Default engine: keeps real code execution disabled until an isolated
 * backend environment is explicitly verified and approved.
 */
export function createDisabledExecutionEngine(): ExecutionEngine {
  return {
    kind: "disabled",
    async healthCheck() {
      return {
        ok: false,
        reason: "Code execution is disabled by default until an isolated sandbox is verified.",
      };
    },
    async execute() {
      return {
        ok: false,
        reason: "execution_disabled",
        message: "Code execution is currently disabled on this instance.",
      };
    },
  };
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLoopbackUrl(rawUrl: string | null | undefined): boolean {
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

function isHttpsOriginUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" && parsed.origin === rawUrl.trim().replace(/\/$/, "");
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

/**
 * Mock execution is strictly restricted to non-public local development/test contexts.
 * In online_practice, lan_multiplayer, invalid deployment modes, or NODE_ENV=production
 * (without explicit loopback test opt-in), mock execution is rejected.
 */
export function isMockExecutionAllowed(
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
  return localTestOptIn && !hasExternalOrigins && isLoopbackUrl(env.BETTER_AUTH_URL);
}

/**
 * Local Piston execution fails closed unless:
 * - EXECUTION_PUBLIC_ENABLED is strictly false.
 * - PISTON_URL is a valid loopback URL (SSH tunnel to the isolated VM) and PISTON_AUTH_TOKEN >= 32 chars.
 * - Either:
 *   - `local_dev`: BETTER_AUTH_URL is loopback and REALTIME_ALLOWED_ORIGINS is unset; OR
 *   - `lan_multiplayer`: BETTER_AUTH_URL is an HTTPS origin (plain HTTP LAN fails closed)
 *     and every configured REALTIME_ALLOWED_ORIGINS entry (if any) is HTTPS.
 */
export function isLocalPistonExecutionAllowed(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const deploymentMode = getNormalizedDeploymentMode(env);
  if (deploymentMode !== "local_dev" && deploymentMode !== "lan_multiplayer") return false;

  const config = resolveExecutionEngineConfig(env);
  if (config.mode !== "piston") return false;
  if (config.publicExecutionEnabled) return false;
  if (!config.pistonUrl || !isLoopbackUrl(config.pistonUrl)) return false;
  if (!config.hasPistonAuthToken) return false;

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
  return isLoopbackUrl(env.BETTER_AUTH_URL);
}

export type CompetitiveExecutionAvailability =
  | { enabled: true; mode: "piston"; isSimulated: false }
  | { enabled: false; reason: "execution_unavailable"; message: string };

/**
 * Competitive matches strictly require genuine isolated code execution.
 * Fails closed when execution is disabled, public execution is enabled without a
 * production security gate, sandbox configuration is invalid, or engine mode is `mock`
 * (mock execution must never produce genuine competitive results).
 */
export function resolveCompetitiveExecutionAvailability(
  env: Record<string, string | undefined> = process.env,
): CompetitiveExecutionAvailability {
  const config = resolveExecutionEngineConfig(env);
  if (config.publicExecutionEnabled) {
    return {
      enabled: false,
      reason: "execution_unavailable",
      message: "Competitive matches are unavailable while public code execution is disabled.",
    };
  }
  if (config.mode === "mock") {
    return {
      enabled: false,
      reason: "execution_unavailable",
      message:
        "Mock execution cannot be used for competitive matches. Genuine isolated sandbox execution is required.",
    };
  }
  if (config.mode === "piston" && isLocalPistonExecutionAllowed(env)) {
    return {
      enabled: true,
      mode: "piston",
      isSimulated: false,
    };
  }
  return {
    enabled: false,
    reason: "execution_unavailable",
    message:
      config.mode === "piston"
        ? "Competitive matches require a securely configured isolated sandbox (loopback PISTON_URL, >= 32-char PISTON_AUTH_TOKEN, loopback BETTER_AUTH_URL, and EXECUTION_PUBLIC_ENABLED=false)."
        : "Competitive matches require genuine isolated code execution, which is currently disabled.",
  };
}

export type SubmissionExecutionAvailability =
  | { enabled: true; mode: "mock"; isSimulated: true }
  | { enabled: true; mode: "piston"; isSimulated: false }
  | { enabled: false; reason: "execution_disabled"; message: string };

/**
 * Resolves whether submission enqueueing is permitted in the current environment.
 * Keeps real execution disabled by default and public execution strictly disabled, ensuring
 * misconfigured or disabled modes fail closed before creating any queued jobs.
 */
export function resolveSubmissionExecutionAvailability(
  env: Record<string, string | undefined> = process.env,
): SubmissionExecutionAvailability {
  const config = resolveExecutionEngineConfig(env);
  if (config.publicExecutionEnabled) {
    return {
      enabled: false,
      reason: "execution_disabled",
      message: "Public code execution is disabled until sandbox security verification is approved.",
    };
  }
  if (config.mode === "piston" && isLocalPistonExecutionAllowed(env)) {
    return {
      enabled: true,
      mode: "piston",
      isSimulated: false,
    };
  }
  if (config.mode === "mock" && isMockExecutionAllowed(env)) {
    return {
      enabled: true,
      mode: "mock",
      isSimulated: true,
    };
  }
  return {
    enabled: false,
    reason: "execution_disabled",
    message:
      config.mode === "piston"
        ? "Local sandbox execution is not configured securely (requires loopback PISTON_URL, >= 32-char PISTON_AUTH_TOKEN, loopback BETTER_AUTH_URL, and EXECUTION_PUBLIC_ENABLED=false)."
        : config.mode === "judge0"
          ? "Live sandbox code execution is not enabled yet. Sandbox verification is required before accepting submissions."
          : "Code execution is currently disabled on this instance.",
  };
}

/**
 * DEVELOPMENT/TEST-ONLY mock adapter for automated tests and mock-first development.
 * Never executes submitted source code; delegates to an explicit deterministic stub.
 * Refuses to initialize in production or when public execution is enabled.
 */
export function createMockExecutionEngine(
  handler: (request: ExecutionRequest) => Promise<ExecutionRawResult> | ExecutionRawResult,
  env: Record<string, string | undefined> = process.env,
): ExecutionEngine {
  if (!isMockExecutionAllowed(env)) {
    throw new Error(
      "Mock execution engine is restricted to non-production development and test contexts.",
    );
  }
  return {
    kind: "mock",
    async healthCheck() {
      return { ok: true };
    },
    async execute(request) {
      const boundError = validateExecutionRequestBounds(request);
      if (boundError) {
        return { ok: false, reason: "invalid_request", message: boundError };
      }
      return handler(request);
    },
  };
}

export function getExecutionEngine(
  env: Record<string, string | undefined> = process.env,
): ExecutionEngine {
  const config = resolveExecutionEngineConfig(env);
  if (config.mode === "disabled") {
    return createDisabledExecutionEngine();
  }
  throw new Error(
    `Execution engine mode "${config.mode}" runs exclusively inside @outcode/worker, never inside @outcode/web.`,
  );
}
