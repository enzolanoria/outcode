import { setTimeout as delay } from "node:timers/promises";
import { isWorkerMockAllowed, type WorkerEngineMode } from "./config.ts";

export type WorkerLanguage = "python" | "cpp" | "javascript";
export type WorkerVerdict =
  | "accepted"
  | "wrong_answer"
  | "compilation_error"
  | "runtime_error"
  | "time_limit_exceeded"
  | "memory_limit_exceeded"
  | "internal_error";

export type WorkerEffectiveLimits = {
  language: WorkerLanguage;
  cpuTimeLimitMs: number;
  wallTimeLimitMs: number;
  memoryLimitKb: number;
  compileTimeoutMs: number | null;
};

export type WorkerCaseExecutionRequest = {
  language: WorkerLanguage;
  sourceCode: string;
  stdin: string;
  expectedOutput: string | null;
  isHidden: boolean;
  caseIndex: number;
  limits: WorkerEffectiveLimits;
};

export type WorkerCaseExecutionResult =
  | {
      ok: true;
      status:
        | "ok"
        | "compilation_error"
        | "runtime_error"
        | "time_limit_exceeded"
        | "memory_limit_exceeded";
      stdout: string;
      stderr: string;
      compileOutput: string | null;
      runtimeMs: number | null;
      memoryKb: number | null;
      oomKilled?: boolean;
    }
  | {
      ok: false;
      retryable: boolean;
      errorCode: string;
    };

/**
 * Isolated execution adapter consumed by @outcode/worker.
 * Implementations MUST NEVER execute player source code on the host, web server,
 * realtime server, or worker process.
 */
export interface WorkerExecutionEngine {
  readonly kind: WorkerEngineMode;
  readonly isSimulated: boolean;
  healthCheck?(): Promise<{ ok: boolean; reason?: string }>;
  executeCase(request: WorkerCaseExecutionRequest): Promise<WorkerCaseExecutionResult>;
}

export function createDisabledWorkerEngine(): WorkerExecutionEngine {
  return {
    kind: "disabled",
    isSimulated: false,
    async executeCase() {
      return {
        ok: false,
        retryable: false,
        errorCode: "execution_disabled",
      };
    },
  };
}

function extractFixtureDirective(sourceCode: string, prefix: string): string | null {
  for (const line of sourceCode.split(/\r?\n/)) {
    const idx = line.indexOf(prefix);
    if (idx !== -1) {
      return line.slice(idx + prefix.length).trim();
    }
  }
  return null;
}

/**
 * DEVELOPMENT/TEST-ONLY deterministic mock execution engine.
 * Never executes submitted source code — only evaluates explicit MOCK_FIXTURE directives
 * for automated tests and mock-first development.
 */
export function createDeterministicMockWorkerEngine(options?: {
  env?: Record<string, string | undefined>;
  customHandler?: (
    request: WorkerCaseExecutionRequest,
  ) => Promise<WorkerCaseExecutionResult> | WorkerCaseExecutionResult;
}): WorkerExecutionEngine {
  const env = options?.env ?? process.env;
  if (!isWorkerMockAllowed(env)) {
    throw new Error(
      "Deterministic mock worker engine is restricted to non-production development and test contexts.",
    );
  }

  return {
    kind: "mock",
    isSimulated: true,
    async executeCase(request) {
      if (options?.customHandler) {
        return options.customHandler(request);
      }

      const delayRaw = extractFixtureDirective(request.sourceCode, "MOCK_FIXTURE:DELAY_MS:");
      if (delayRaw) {
        const ms = Number.parseInt(delayRaw, 10);
        if (Number.isFinite(ms) && ms > 0) {
          await delay(Math.min(ms, 5_000));
        }
      }

      if (request.sourceCode.includes("MOCK_FIXTURE:ENGINE_ERROR")) {
        return { ok: false, retryable: true, errorCode: "mock_engine_unavailable" };
      }

      if (request.sourceCode.includes("MOCK_FIXTURE:COMPILE_ERROR")) {
        return {
          ok: true,
          status: "compilation_error",
          stdout: "",
          stderr: "",
          compileOutput:
            request.language === "cpp"
              ? "main.cpp:4:5: error: expected ';' before 'return'"
              : "SyntaxError: simulated compilation error",
          runtimeMs: 0,
          memoryKb: 0,
        };
      }

      if (request.sourceCode.includes("MOCK_FIXTURE:TLE")) {
        return {
          ok: true,
          status: "time_limit_exceeded",
          stdout: "",
          stderr: "Simulated CPU time limit exceeded",
          compileOutput: null,
          runtimeMs: request.limits.cpuTimeLimitMs,
          memoryKb: 16_384,
        };
      }

      if (request.sourceCode.includes("MOCK_FIXTURE:MLE")) {
        return {
          ok: true,
          status: "memory_limit_exceeded",
          stdout: "",
          stderr: "Simulated memory limit exceeded",
          compileOutput: null,
          runtimeMs: 42,
          memoryKb: request.limits.memoryLimitKb,
          oomKilled: true,
        };
      }

      if (request.sourceCode.includes("MOCK_FIXTURE:OOM_SIGNAL")) {
        // Simulates Isolate reporting SIGKILL/runtime_error while hitting memory limit.
        return {
          ok: true,
          status: "runtime_error",
          stdout: "",
          stderr: "Killed (SIGKILL)",
          compileOutput: null,
          runtimeMs: 55,
          memoryKb: request.limits.memoryLimitKb,
          oomKilled: true,
        };
      }

      if (request.sourceCode.includes("MOCK_FIXTURE:RUNTIME_ERROR")) {
        return {
          ok: true,
          status: "runtime_error",
          stdout: "",
          stderr: request.isHidden
            ? "SECRET_HIDDEN_STDERR_MUST_BE_REDACTED"
            : "ZeroDivisionError: simulated division by zero",
          compileOutput: null,
          runtimeMs: 11,
          memoryKb: 8_192,
        };
      }

      if (request.sourceCode.includes("MOCK_FIXTURE:FAIL_HIDDEN")) {
        if (request.isHidden) {
          return {
            ok: true,
            status: "ok",
            stdout: "SECRET_HIDDEN_STDOUT_MUST_BE_REDACTED\n",
            stderr: "SECRET_HIDDEN_STDERR_MUST_BE_REDACTED\n",
            compileOutput: null,
            runtimeMs: 19,
            memoryKb: 10_240,
          };
        }
        return {
          ok: true,
          status: "ok",
          stdout: request.expectedOutput ?? "mock-custom-ok\n",
          stderr: "",
          compileOutput: null,
          runtimeMs: 12,
          memoryKb: 8_192,
        };
      }

      const fixedOutput = extractFixtureDirective(request.sourceCode, "MOCK_FIXTURE:OUTPUT:");
      if (fixedOutput !== null) {
        return {
          ok: true,
          status: "ok",
          stdout: fixedOutput.replace(/\\n/g, "\n"),
          stderr: "",
          compileOutput: null,
          runtimeMs: 14,
          memoryKb: 8_192,
        };
      }

      if (request.sourceCode.includes("MOCK_FIXTURE:ACCEPT")) {
        return {
          ok: true,
          status: "ok",
          stdout: request.expectedOutput ?? `mock-echo:${request.stdin.trim()}\n`,
          stderr: "",
          compileOutput: null,
          runtimeMs: 15 + request.caseIndex,
          memoryKb: 10_240,
        };
      }

      if (request.sourceCode.includes("MOCK_FIXTURE:WRONG_ANSWER")) {
        return {
          ok: true,
          status: "ok",
          stdout: "simulated-wrong-answer\n",
          stderr: "",
          compileOutput: null,
          runtimeMs: 13,
          memoryKb: 8_192,
        };
      }

      // Default mock behavior: never silently mark arbitrary code as accepted.
      return {
        ok: true,
        status: "ok",
        stdout: "[mock execution: live sandbox disabled]\n",
        stderr: "",
        compileOutput: null,
        runtimeMs: 10,
        memoryKb: 4_096,
      };
    },
  };
}
