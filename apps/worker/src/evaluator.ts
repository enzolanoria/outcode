import type {
  WorkerCaseExecutionResult,
  WorkerEffectiveLimits,
  WorkerExecutionEngine,
  WorkerLanguage,
  WorkerVerdict,
} from "./execution-engine.ts";

export const MAX_CASE_OUTPUT_BYTES = 16_384; // 16 KiB
export const MAX_COMPILE_OUTPUT_BYTES = 32_768; // 32 KiB

export type EvaluationTestCase = {
  id: string | null;
  orderIndex: number;
  input: string;
  expectedOutput: string | null;
  isHidden: boolean;
};

export type EvaluatedCaseRow = {
  testCaseId: string | null;
  orderIndex: number;
  isHidden: boolean;
  status: WorkerVerdict;
  runtimeMs: number | null;
  memoryKb: number | null;
  stdout: string | null;
  stderr: string | null;
};

export type SubmissionEvaluationOutcome =
  | {
      ok: true;
      verdict: WorkerVerdict;
      passedCount: number;
      totalCount: number;
      hiddenPassedCount: number;
      hiddenTotalCount: number;
      runtimeMs: number | null;
      memoryKb: number | null;
      compileOutput: string | null;
      caseResults: EvaluatedCaseRow[];
    }
  | {
      ok: false;
      retryable: boolean;
      errorCode: string;
    };

/**
 * Deterministic stdout normalization matching apps/web/src/config/execution.ts:
 * - Normalizes CRLF/CR to LF.
 * - Strips trailing spaces/tabs per line (preserving leading/internal spaces).
 * - Strips trailing blank lines at EOF.
 */
export function normalizeExecutionOutput(raw: string): string {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const trimmedLines = lines.map((line) => line.replace(/[ \t]+$/g, ""));
  while (trimmedLines.length > 0 && trimmedLines[trimmedLines.length - 1] === "") {
    trimmedLines.pop();
  }
  return trimmedLines.join("\n");
}

export function outputsMatchDeterministically(actual: string, expected: string): boolean {
  return normalizeExecutionOutput(actual) === normalizeExecutionOutput(expected);
}

/**
 * Safely truncates a string to at most `maxBytes` UTF-8 bytes without splitting multi-byte chars.
 */
export function truncateUtf8Bytes(input: string, maxBytes: number): string {
  if (Buffer.byteLength(input, "utf8") <= maxBytes) return input;
  const suffix = "\n...[truncated]";
  const suffixBytes = Buffer.byteLength(suffix, "utf8");
  const budget = Math.max(0, maxBytes - suffixBytes);

  let low = 0;
  let high = input.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (Buffer.byteLength(input.slice(0, mid), "utf8") <= budget) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return input.slice(0, low) + suffix;
}

export function classifyRawCaseResult(
  raw: Extract<WorkerCaseExecutionResult, { ok: true }>,
  expectedOutput: string | null,
  limits: WorkerEffectiveLimits,
): WorkerVerdict {
  if (raw.status === "compilation_error") return "compilation_error";
  if (raw.status === "time_limit_exceeded") return "time_limit_exceeded";
  if (raw.status === "memory_limit_exceeded") return "memory_limit_exceeded";
  if (
    raw.status === "runtime_error" &&
    (raw.oomKilled === true ||
      (raw.oomKilled === undefined &&
        raw.memoryKb !== null &&
        raw.memoryKb >= limits.memoryLimitKb))
  ) {
    return "memory_limit_exceeded";
  }
  if (raw.status === "runtime_error") return "runtime_error";

  // Custom-input runs have no expectedOutput and succeed when execution finishes without errors.
  if (expectedOutput === null) return "accepted";
  return outputsMatchDeterministically(raw.stdout, expectedOutput) ? "accepted" : "wrong_answer";
}

export async function evaluateSubmissionWithEngine(params: {
  engine: WorkerExecutionEngine;
  kind: "run" | "submit";
  language: WorkerLanguage;
  sourceCode: string;
  customInput: string | null;
  testCases: readonly EvaluationTestCase[];
  limits: WorkerEffectiveLimits;
}): Promise<SubmissionEvaluationOutcome> {
  const casesToRun: EvaluationTestCase[] =
    params.kind === "run" && params.customInput !== null
      ? [
          {
            id: null,
            orderIndex: 0,
            input: params.customInput,
            expectedOutput: null,
            isHidden: false,
          },
        ]
      : params.kind === "run"
        ? params.testCases.filter((tc) => !tc.isHidden)
        : [...params.testCases];

  if (casesToRun.length === 0) {
    return {
      ok: false,
      retryable: false,
      errorCode: "no_test_cases",
    };
  }

  const caseResults: EvaluatedCaseRow[] = [];
  let passedCount = 0;
  let hiddenPassedCount = 0;
  let hiddenTotalCount = 0;
  let maxRuntimeMs: number | null = null;
  let maxMemoryKb: number | null = null;
  let firstFailureVerdict: WorkerVerdict | null = null;

  for (let i = 0; i < casesToRun.length; i++) {
    const tc = casesToRun[i];
    if (tc.isHidden) hiddenTotalCount += 1;

    const raw = await params.engine.executeCase({
      language: params.language,
      sourceCode: params.sourceCode,
      stdin: tc.input,
      expectedOutput: tc.expectedOutput,
      isHidden: tc.isHidden,
      caseIndex: i,
      limits: params.limits,
    });

    if (!raw.ok) {
      return {
        ok: false,
        retryable: raw.retryable,
        errorCode: raw.errorCode,
      };
    }

    if (raw.status === "compilation_error") {
      // Compilation fails once before executing any cases.
      const hiddenCount = casesToRun.filter((item) => item.isHidden).length;
      const hasHidden = params.kind === "submit" && hiddenCount > 0;
      return {
        ok: true,
        verdict: "compilation_error",
        passedCount: 0,
        totalCount: casesToRun.length,
        hiddenPassedCount: 0,
        hiddenTotalCount: hiddenCount,
        runtimeMs: hasHidden ? null : 0,
        memoryKb: hasHidden ? null : 0,
        compileOutput: truncateUtf8Bytes(
          tc.isHidden
            ? (raw.compileOutput ?? "Compilation failed.")
            : (raw.compileOutput ?? raw.stderr ?? "Compilation failed."),
          MAX_COMPILE_OUTPUT_BYTES,
        ),
        caseResults: [],
      };
    }

    const caseVerdict = classifyRawCaseResult(raw, tc.expectedOutput, params.limits);
    if (caseVerdict === "accepted") {
      passedCount += 1;
      if (tc.isHidden) hiddenPassedCount += 1;
    } else if (firstFailureVerdict === null) {
      firstFailureVerdict = caseVerdict;
    }

    if (raw.runtimeMs !== null) {
      maxRuntimeMs = maxRuntimeMs === null ? raw.runtimeMs : Math.max(maxRuntimeMs, raw.runtimeMs);
    }
    if (raw.memoryKb !== null) {
      maxMemoryKb = maxMemoryKb === null ? raw.memoryKb : Math.max(maxMemoryKb, raw.memoryKb);
    }

    // Strict hidden-test confidentiality: NEVER store stdout, stderr, or per-case runtime/memory
    // for hidden test cases so hidden case properties cannot leak through stored case rows.
    caseResults.push({
      testCaseId: tc.id,
      orderIndex: i,
      isHidden: tc.isHidden,
      status: caseVerdict,
      runtimeMs: tc.isHidden ? null : raw.runtimeMs,
      memoryKb: tc.isHidden ? null : raw.memoryKb,
      stdout: tc.isHidden ? null : truncateUtf8Bytes(raw.stdout, MAX_CASE_OUTPUT_BYTES),
      stderr: tc.isHidden ? null : truncateUtf8Bytes(raw.stderr, MAX_CASE_OUTPUT_BYTES),
    });
  }

  const finalVerdict: WorkerVerdict =
    passedCount === casesToRun.length && casesToRun.length > 0
      ? "accepted"
      : (firstFailureVerdict ?? "wrong_answer");

  // Strict hidden-test confidentiality: suppress all hidden-derived aggregate runtime/memory
  // metrics (including accepted submissions) so hidden test characteristics cannot leak via timing
  // or memory side-channels. Public-only `run` executions retain exact metrics.
  const hasHiddenCases = params.kind === "submit" && hiddenTotalCount > 0;
  const reportedRuntimeMs = hasHiddenCases ? null : maxRuntimeMs;
  const reportedMemoryKb = hasHiddenCases ? null : maxMemoryKb;

  return {
    ok: true,
    verdict: finalVerdict,
    passedCount,
    totalCount: casesToRun.length,
    hiddenPassedCount,
    hiddenTotalCount,
    runtimeMs: reportedRuntimeMs,
    memoryKb: reportedMemoryKb,
    compileOutput: null,
    caseResults,
  };
}
