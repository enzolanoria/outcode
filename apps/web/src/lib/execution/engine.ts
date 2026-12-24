import "server-only";
import {
  EXECUTION_LIMITS,
  type EffectiveExecutionLimits,
  type ExecutionLanguage,
  type SubmissionVerdict,
} from "@/config/execution";

export type ExecutionEngineMode = "disabled" | "mock" | "judge0";

export type ExecutionEngineConfig = {
  mode: ExecutionEngineMode;
  publicExecutionEnabled: boolean;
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

const VALID_MODES = new Set<ExecutionEngineMode>(["disabled", "mock", "judge0"]);

export function resolveExecutionEngineConfig(
  env: Record<string, string | undefined> = process.env,
): ExecutionEngineConfig {
  const rawMode = (env.EXECUTION_ENGINE ?? "disabled").trim().toLowerCase();
  const mode: ExecutionEngineMode = VALID_MODES.has(rawMode as ExecutionEngineMode)
    ? (rawMode as ExecutionEngineMode)
    : "disabled";

  const publicExecutionEnabled =
    (env.EXECUTION_PUBLIC_ENABLED ?? "false").trim().toLowerCase() === "true";

  const rawUrl = env.JUDGE0_URL?.trim() || null;
  let judge0Url: string | null = null;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (["http:", "https:"].includes(parsed.protocol)) {
        judge0Url = parsed.origin;
      }
    } catch {
      judge0Url = null;
    }
  }

  const hasJudge0AuthToken = (env.JUDGE0_AUTH_TOKEN?.trim().length ?? 0) >= 16;

  return {
    mode,
    publicExecutionEnabled,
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
 * Default Phase 06A engine: keeps real code execution disabled until an isolated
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

/**
 * DEVELOPMENT/TEST-ONLY mock adapter for automated tests and mock-first development.
 * Never executes submitted source code; delegates to an explicit deterministic stub.
 * Refuses to initialize in production or when public execution is enabled.
 */
export function createMockExecutionEngine(
  handler: (request: ExecutionRequest) => Promise<ExecutionRawResult> | ExecutionRawResult,
  env: Record<string, string | undefined> = process.env,
): ExecutionEngine {
  const nodeEnv = (env.NODE_ENV ?? "").trim().toLowerCase();
  const publicEnabled = (env.EXECUTION_PUBLIC_ENABLED ?? "false").trim().toLowerCase() === "true";
  if (nodeEnv === "production" || publicEnabled) {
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
    `Execution engine mode "${config.mode}" is not enabled in Subphase 06A. Complete sandbox approval and Subphase 06B before enabling live execution.`,
  );
}
