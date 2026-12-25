import { z } from "zod";
import {
  MAX_CASE_OUTPUT_BYTES,
  MAX_COMPILE_OUTPUT_BYTES,
  truncateUtf8Bytes,
} from "../evaluator.ts";
import type {
  WorkerCaseExecutionRequest,
  WorkerCaseExecutionResult,
  WorkerExecutionEngine,
  WorkerLanguage,
} from "../execution-engine.ts";

export const DEFAULT_PISTON_RUNTIME_VERSIONS: Record<WorkerLanguage, string> = {
  cpp: "13.3.0",
  python: "3.12.3",
  javascript: "24.24.0",
};

const PISTON_LANGUAGE_NAMES: Record<WorkerLanguage, string> = {
  cpp: "c++",
  python: "python",
  javascript: "javascript",
};

const PISTON_SOURCE_FILES: Record<WorkerLanguage, string> = {
  cpp: "main.cpp",
  python: "main.py",
  javascript: "main.js",
};

const COMPILE_MEMORY_LIMIT_BYTES = 536_870_912; // 512 MiB
const DEFAULT_COMPILE_TIMEOUT_MS = 10_000;
const HEALTH_CHECK_TIMEOUT_MS = 5_000;

export const pistonRuntimeEntrySchema = z.object({
  language: z.string().min(1),
  version: z.string().min(1),
  aliases: z.array(z.string()).optional(),
  runtime: z.string().optional(),
});

export const pistonRuntimesResponseSchema = z.array(pistonRuntimeEntrySchema);

/**
 * Strict Piston execution stage contract.
 * `oom_killed` is REQUIRED as a boolean so Outcode fails closed if pointed at an unpatched
 * Piston image lacking kernel-authoritative `cg-oom-killed:1` metadata forwarding.
 */
export const pistonStageSchema = z.object({
  stdout: z.string(),
  stderr: z.string(),
  output: z.string().optional(),
  code: z.number().int().nullable(),
  signal: z.string().nullable(),
  message: z.string().nullable().optional(),
  status: z.enum(["RE", "SG", "TO", "OL", "EL", "XX"]).nullable(),
  cpu_time: z.number().finite().nonnegative().nullable().optional(),
  wall_time: z.number().finite().nonnegative().nullable().optional(),
  memory: z.number().finite().nonnegative().nullable().optional(),
  oom_killed: z.boolean(),
});

export const pistonExecuteResponseSchema = z.object({
  language: z.string().min(1),
  version: z.string().min(1),
  compile: pistonStageSchema.optional(),
  run: pistonStageSchema.optional(),
});

export type PistonStageResult = z.infer<typeof pistonStageSchema>;
export type PistonExecuteResponse = z.infer<typeof pistonExecuteResponseSchema>;

export type PistonEngineOptions = {
  baseUrl: string;
  authToken: string;
  runtimeVersions?: Partial<Record<WorkerLanguage, string>>;
  fetchImpl?: typeof globalThis.fetch;
  healthCheckTimeoutMs?: number;
};

function toRuntimeMs(stage: PistonStageResult): number | null {
  if (typeof stage.cpu_time === "number" && Number.isFinite(stage.cpu_time)) {
    return Math.max(0, Math.round(stage.cpu_time));
  }
  if (typeof stage.wall_time === "number" && Number.isFinite(stage.wall_time)) {
    return Math.max(0, Math.round(stage.wall_time));
  }
  return null;
}

function toMemoryKb(stage: PistonStageResult): number | null {
  // Upstream Piston converts isolate `cg-mem` (KiB) via `parse_int(value) * 1000`.
  if (typeof stage.memory === "number" && Number.isFinite(stage.memory)) {
    return Math.max(0, Math.round(stage.memory / 1_000));
  }
  return null;
}

/**
 * Compile-first, kernel-authoritative verdict classification for verified Piston v2 responses.
 *
 * Guarantees:
 * - Inspects `compile` before `run` (Piston copies failed `compile` into `run` on C++ errors).
 * - Never classifies infrastructure failures (`status === "XX"`, compile kernel OOM, empty-stderr
 *   compiler signal kills, or missing `run` stage) as player errors.
 * - Classifies `memory_limit_exceeded` ONLY on kernel-authoritative `run.oom_killed === true`
 *   (from `ioi/isolate` `cg-oom-killed:1`), never from memory proximity or user-controlled stderr.
 * - Explicitly separates `OL`/`EL` output-limit kills from OOM even when Piston attaches `SIGKILL`.
 */
export function classifyPistonExecuteResponse(
  response: PistonExecuteResponse,
): WorkerCaseExecutionResult {
  if (response.compile) {
    const compile = response.compile;
    if (compile.status === "XX") {
      return { ok: false, retryable: true, errorCode: "piston_compile_internal_error" };
    }
    if (compile.oom_killed) {
      return { ok: false, retryable: true, errorCode: "piston_compile_oom" };
    }
    if (compile.status === "TO") {
      return {
        ok: true,
        status: "compilation_error",
        stdout: "",
        stderr: "",
        compileOutput: "Compilation timed out.",
        runtimeMs: 0,
        memoryKb: 0,
        oomKilled: false,
      };
    }

    const rawCompileDiag = (compile.stderr || compile.stdout || "").trim();
    if (compile.status === "SG" && rawCompileDiag.length === 0) {
      return { ok: false, retryable: true, errorCode: "piston_compile_signal_failure" };
    }

    if (compile.code !== 0 || compile.status !== null || compile.signal !== null) {
      const diag =
        compile.status === "OL" || compile.status === "EL"
          ? "Compiler output exceeded limit."
          : rawCompileDiag || "Compilation failed.";
      return {
        ok: true,
        status: "compilation_error",
        stdout: "",
        stderr: "",
        compileOutput: truncateUtf8Bytes(diag, MAX_COMPILE_OUTPUT_BYTES),
        runtimeMs: 0,
        memoryKb: 0,
        oomKilled: false,
      };
    }
  }

  if (!response.run) {
    return { ok: false, retryable: true, errorCode: "piston_missing_run_stage" };
  }

  const run = response.run;
  const runtimeMs = toRuntimeMs(run);
  const memoryKb = toMemoryKb(run);

  if (run.status === "XX") {
    return { ok: false, retryable: true, errorCode: "piston_run_internal_error" };
  }

  if (run.oom_killed) {
    return {
      ok: true,
      status: "memory_limit_exceeded",
      stdout: "",
      stderr: "Memory limit exceeded.",
      compileOutput: null,
      runtimeMs,
      memoryKb,
      oomKilled: true,
    };
  }

  if (run.status === "TO") {
    return {
      ok: true,
      status: "time_limit_exceeded",
      stdout: "",
      stderr: "Time limit exceeded.",
      compileOutput: null,
      runtimeMs,
      memoryKb,
      oomKilled: false,
    };
  }

  if (run.status === "OL" || run.status === "EL") {
    return {
      ok: true,
      status: "runtime_error",
      stdout: "",
      stderr: "Output limit exceeded.",
      compileOutput: null,
      runtimeMs,
      memoryKb,
      oomKilled: false,
    };
  }

  if (run.code !== 0 || run.status !== null || run.signal !== null) {
    return {
      ok: true,
      status: "runtime_error",
      stdout: truncateUtf8Bytes(run.stdout, MAX_CASE_OUTPUT_BYTES),
      stderr: truncateUtf8Bytes(
        run.stderr || (run.signal ? `Terminated by signal ${run.signal}.` : "Runtime error."),
        MAX_CASE_OUTPUT_BYTES,
      ),
      compileOutput: null,
      runtimeMs,
      memoryKb,
      oomKilled: false,
    };
  }

  return {
    ok: true,
    status: "ok",
    stdout: truncateUtf8Bytes(run.stdout, MAX_CASE_OUTPUT_BYTES),
    stderr: truncateUtf8Bytes(run.stderr, MAX_CASE_OUTPUT_BYTES),
    compileOutput: null,
    runtimeMs,
    memoryKb,
    oomKilled: false,
  };
}

export function createPistonWorkerEngine(options: PistonEngineOptions): WorkerExecutionEngine {
  const parsedUrl = new URL(options.baseUrl);
  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new Error("Piston sandbox URL must use http: or https:.");
  }
  const baseOrigin = parsedUrl.origin;

  const authToken = options.authToken.trim();
  if (authToken.length < 32) {
    throw new Error("PISTON_AUTH_TOKEN must be at least 32 characters.");
  }

  const runtimeVersions: Record<WorkerLanguage, string> = {
    cpp: options.runtimeVersions?.cpp?.trim() || DEFAULT_PISTON_RUNTIME_VERSIONS.cpp,
    python: options.runtimeVersions?.python?.trim() || DEFAULT_PISTON_RUNTIME_VERSIONS.python,
    javascript:
      options.runtimeVersions?.javascript?.trim() || DEFAULT_PISTON_RUNTIME_VERSIONS.javascript,
  };

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const healthTimeoutMs = options.healthCheckTimeoutMs ?? HEALTH_CHECK_TIMEOUT_MS;

  return {
    kind: "piston",
    isSimulated: false,

    async healthCheck(): Promise<{ ok: boolean; reason?: string }> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), healthTimeoutMs);
      timer.unref();
      try {
        const res = await fetchFn(`${baseOrigin}/api/v2/runtimes`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${authToken}`,
            Accept: "application/json",
          },
          signal: controller.signal,
        });

        if (res.status === 401 || res.status === 403) {
          return { ok: false, reason: "Sandbox authentication rejected (HTTP 401/403)." };
        }
        if (!res.ok) {
          return { ok: false, reason: `Sandbox health endpoint returned HTTP ${res.status}.` };
        }

        const raw = await res.json().catch(() => null);
        const parsed = pistonRuntimesResponseSchema.safeParse(raw);
        if (!parsed.success) {
          return { ok: false, reason: "Sandbox /api/v2/runtimes returned an invalid contract." };
        }

        const missing: string[] = [];
        for (const lang of ["cpp", "python", "javascript"] as const) {
          const expectedLang = PISTON_LANGUAGE_NAMES[lang];
          const expectedVer = runtimeVersions[lang];
          const found = parsed.data.some(
            (entry) => entry.language === expectedLang && entry.version === expectedVer,
          );
          if (!found) {
            missing.push(`${expectedLang}@${expectedVer}`);
          }
        }

        if (missing.length > 0) {
          return {
            ok: false,
            reason: `Sandbox is missing pinned runtimes: ${missing.join(", ")}.`,
          };
        }

        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error && err.name === "AbortError" ? "timed out" : "unreachable";
        return { ok: false, reason: `Sandbox health check ${msg}.` };
      } finally {
        clearTimeout(timer);
      }
    },

    async executeCase(request: WorkerCaseExecutionRequest): Promise<WorkerCaseExecutionResult> {
      const pistonLanguage = PISTON_LANGUAGE_NAMES[request.language];
      const version = runtimeVersions[request.language];
      const fileName = PISTON_SOURCE_FILES[request.language];

      const compileTimeoutMs = request.limits.compileTimeoutMs ?? DEFAULT_COMPILE_TIMEOUT_MS;
      const requestTimeoutMs = Math.max(
        10_000,
        (request.limits.compileTimeoutMs ?? 0) + request.limits.wallTimeLimitMs + 5_000,
      );

      const payload = {
        language: pistonLanguage,
        version,
        files: [{ name: fileName, content: request.sourceCode }],
        stdin: request.stdin,
        compile_timeout: compileTimeoutMs,
        compile_cpu_time: compileTimeoutMs,
        compile_memory_limit: COMPILE_MEMORY_LIMIT_BYTES,
        run_timeout: request.limits.wallTimeLimitMs,
        run_cpu_time: request.limits.cpuTimeLimitMs,
        // Piston converts run_memory_limit to isolate `--cg-mem=Math.floor(bytes / 1000)` (KiB).
        run_memory_limit: request.limits.memoryLimitKb * 1_000,
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
      timer.unref();

      try {
        const res = await fetchFn(`${baseOrigin}/api/v2/execute`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${authToken}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (res.status === 401 || res.status === 403) {
          return { ok: false, retryable: false, errorCode: "piston_auth_failed" };
        }
        if (res.status === 400 || res.status === 404 || res.status === 413) {
          return { ok: false, retryable: false, errorCode: `piston_http_${res.status}` };
        }
        if (res.status === 429 || res.status >= 500) {
          return { ok: false, retryable: true, errorCode: `piston_http_${res.status}` };
        }
        if (!res.ok) {
          return { ok: false, retryable: false, errorCode: `piston_http_${res.status}` };
        }

        const raw = await res.json().catch(() => null);
        const parsed = pistonExecuteResponseSchema.safeParse(raw);
        if (!parsed.success) {
          return { ok: false, retryable: true, errorCode: "piston_invalid_response" };
        }

        return classifyPistonExecuteResponse(parsed.data);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return { ok: false, retryable: true, errorCode: "piston_request_timeout" };
        }
        return { ok: false, retryable: true, errorCode: "piston_network_error" };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
