import { z } from "zod";

export const EXECUTION_LANGUAGES = ["python", "cpp", "javascript"] as const;
export type ExecutionLanguage = (typeof EXECUTION_LANGUAGES)[number];

export const PROBLEM_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type ProblemDifficulty = (typeof PROBLEM_DIFFICULTIES)[number];

export const SUBMISSION_VERDICTS = [
  "accepted",
  "wrong_answer",
  "compilation_error",
  "runtime_error",
  "time_limit_exceeded",
  "memory_limit_exceeded",
  "internal_error",
] as const;
export type SubmissionVerdict = (typeof SUBMISSION_VERDICTS)[number];

export const EXECUTION_LIMITS = {
  MAX_SOURCE_CODE_BYTES: 65_536, // 64 KiB
  MAX_CUSTOM_INPUT_BYTES: 16_384, // 16 KiB
  MAX_COMPILE_OUTPUT_BYTES: 32_768, // 32 KiB
  MAX_CASE_OUTPUT_BYTES: 16_384, // 16 KiB
  MAX_REQUEST_BODY_BYTES: 98_304, // 96 KiB
  MAX_CLIENT_REQUEST_ID_LENGTH: 64,
  MAX_PROCESSES_AND_THREADS: 64,
  MAX_SANDBOX_FILE_SIZE_KB: 1_024,
  DEFAULT_GLOBAL_QUEUE_CAPACITY: 50,
  DEFAULT_WORKER_CONCURRENCY: 1,
  DEFAULT_JOB_MAX_ATTEMPTS: 3,
  DEFAULT_JOB_LEASE_MS: 30_000,
  DEFAULT_JOB_HEARTBEAT_MS: 10_000,
} as const;

export type LanguageExecutionSpec = {
  id: ExecutionLanguage;
  label: string;
  monacoLanguage: "python" | "cpp" | "javascript";
  sourceFileName: string;
  /** Pinned Piston v2 language identifier and verified Option B version. */
  pistonLanguage: "c++" | "python" | "javascript";
  defaultPistonVersion: string;
  /** Default Judge0 CE v1.13.1 language_id (configurable per deployment). */
  defaultJudge0LanguageId: number;
  cpuTimeMultiplier: number;
  wallTimeMaxMs: number;
  minMemoryLimitKb: number;
  maxMemoryLimitKb: number;
  compileTimeoutMs: number | null;
};

export const LANGUAGE_EXECUTION_SPECS: Record<ExecutionLanguage, LanguageExecutionSpec> = {
  cpp: {
    id: "cpp",
    label: "C++ (GCC)",
    monacoLanguage: "cpp",
    sourceFileName: "main.cpp",
    pistonLanguage: "c++",
    defaultPistonVersion: "13.3.0",
    defaultJudge0LanguageId: 54,
    cpuTimeMultiplier: 1.0,
    wallTimeMaxMs: 5_000,
    minMemoryLimitKb: 262_144, // 256 MiB
    maxMemoryLimitKb: 524_288,
    compileTimeoutMs: 10_000,
  },
  python: {
    id: "python",
    label: "Python 3",
    monacoLanguage: "python",
    sourceFileName: "main.py",
    pistonLanguage: "python",
    defaultPistonVersion: "3.12.3",
    defaultJudge0LanguageId: 71,
    cpuTimeMultiplier: 2.5,
    wallTimeMaxMs: 10_000,
    minMemoryLimitKb: 262_144, // 256 MiB
    maxMemoryLimitKb: 524_288,
    compileTimeoutMs: null,
  },
  javascript: {
    id: "javascript",
    label: "JavaScript (Node.js)",
    monacoLanguage: "javascript",
    sourceFileName: "main.js",
    pistonLanguage: "javascript",
    defaultPistonVersion: "24.24.0",
    defaultJudge0LanguageId: 63,
    cpuTimeMultiplier: 2.0,
    wallTimeMaxMs: 8_000,
    minMemoryLimitKb: 393_216, // 384 MiB for V8 heap headroom
    maxMemoryLimitKb: 524_288,
    compileTimeoutMs: null,
  },
};

export const starterCodeSchema = z
  .strictObject({
    python: z.string().min(1).optional(),
    cpp: z.string().min(1).optional(),
    javascript: z.string().min(1).optional(),
  })
  .refine(
    (map) => Boolean(map.python || map.cpp || map.javascript),
    "At least one starter code template is required.",
  );
export type StarterCodeMap = z.infer<typeof starterCodeSchema>;

export const TRACK_STATUSES = ["active", "upcoming"] as const;
export type TrackStatus = (typeof TRACK_STATUSES)[number];

export type EffectiveExecutionLimits = {
  language: ExecutionLanguage;
  judge0LanguageId: number;
  cpuTimeLimitMs: number;
  wallTimeLimitMs: number;
  memoryLimitKb: number;
  compileTimeoutMs: number | null;
};

export function computeEffectiveExecutionLimits(
  language: ExecutionLanguage,
  baseTimeLimitMs: number,
  baseMemoryLimitKb: number,
): EffectiveExecutionLimits {
  const spec = LANGUAGE_EXECUTION_SPECS[language];
  const cpuTimeLimitMs = Math.min(
    spec.wallTimeMaxMs,
    Math.max(500, Math.round(baseTimeLimitMs * spec.cpuTimeMultiplier)),
  );
  const wallTimeLimitMs = Math.min(spec.wallTimeMaxMs, Math.max(cpuTimeLimitMs + 1_000, 3_000));
  const memoryLimitKb = Math.min(
    spec.maxMemoryLimitKb,
    Math.max(spec.minMemoryLimitKb, baseMemoryLimitKb),
  );

  return {
    language,
    judge0LanguageId: spec.defaultJudge0LanguageId,
    cpuTimeLimitMs,
    wallTimeLimitMs,
    memoryLimitKb,
    compileTimeoutMs: spec.compileTimeoutMs,
  };
}

/**
 * Deterministic stdout comparison normalization:
 * - Normalizes CRLF/CR to LF.
 * - Strips trailing horizontal spaces/tabs on each line while preserving leading/internal spacing.
 * - Trims trailing blank lines at EOF.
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

export function buildDraftScopeKey(matchId: string | null): string {
  if (matchId === null) return "practice";
  const trimmed = matchId.trim();
  if (!trimmed) {
    throw new Error("matchId cannot be empty when building a match draft scopeKey.");
  }
  return `match:${trimmed}`;
}

export type SubmissionKind = "run" | "submit";
export type SubmissionStatus = "queued" | "running" | "completed" | "failed";

/**
 * Monotonic sequence number for submission lifecycle notifications and snapshots.
 * Strictly increases across initial enqueue, worker claims, bounded retries, and terminal states
 * so clients can safely discard out-of-order or stale status updates.
 */
export function computeSubmissionStatusSeq(
  status: SubmissionStatus,
  attemptCount: number = 0,
): number {
  const safeAttempt = Math.max(0, Math.floor(attemptCount));
  switch (status) {
    case "queued":
      return safeAttempt * 2 + 1;
    case "running":
      return Math.max(1, safeAttempt) * 2;
    case "completed":
    case "failed":
      return 1_000 + safeAttempt;
  }
}

export type SubmissionPublicCaseResult = {
  orderIndex: number;
  status: SubmissionVerdict;
  runtimeMs: number | null;
  memoryKb: number | null;
  input: string | null;
  expectedOutput: string | null;
  stdout: string | null;
  stderr: string | null;
};

export type SubmissionHiddenSummary = {
  total: number;
  passed: number;
};

export type SubmissionSnapshot = {
  id: string;
  problemId: string;
  problemSlug: string;
  problemTitle: string;
  problemVersion: number;
  kind: SubmissionKind;
  language: ExecutionLanguage;
  sourceCode: string;
  status: SubmissionStatus;
  verdict: SubmissionVerdict | null;
  statusSeq: number;
  executionMode: "mock" | "piston" | "judge0" | "disabled";
  isSimulated: boolean;
  passedCount: number;
  totalCount: number;
  hiddenSummary: SubmissionHiddenSummary;
  runtimeMs: number | null;
  memoryKb: number | null;
  compileOutput: string | null;
  customInput: string | null;
  publicCaseResults: SubmissionPublicCaseResult[];
  createdAt: string;
  completedAt: string | null;
};

export type CodeDraftSnapshot = {
  id: string;
  problemId: string;
  problemSlug: string;
  matchId: string | null;
  scopeKey: string;
  language: ExecutionLanguage;
  sourceCode: string;
  revision: number;
  updatedAt: string;
};

export type SubmissionListItem = {
  id: string;
  problemId: string;
  problemSlug: string;
  problemTitle: string;
  problemVersion: number;
  kind: SubmissionKind;
  language: ExecutionLanguage;
  status: SubmissionStatus;
  verdict: SubmissionVerdict | null;
  statusSeq: number;
  executionMode: "mock" | "piston" | "judge0" | "disabled";
  isSimulated: boolean;
  passedCount: number;
  totalCount: number;
  hiddenSummary: SubmissionHiddenSummary;
  runtimeMs: number | null;
  memoryKb: number | null;
  createdAt: string;
  completedAt: string | null;
};

export const BROWSER_LABELS = {
  cpp: "C++17 (Clang)",
  python: "Python 3",
  javascript: "JavaScript",
};
export const BROWSER_NOTE =
  "Run a sample or custom input on this device. Check saves your public test count only. Browser memory limits vary. C++17 uses -fno-exceptions and may need over 500 MB.";
export type PracticeCompletionStatus =
  "unstarted" | "attempted" | "simulated_accepted" | "browser_checked" | "solved";

export type ExecutionAvailabilityInfo = {
  enabled: boolean;
  mode: "disabled" | "mock" | "piston" | "browser";
  isSimulated: boolean;
  message: string;
};

export type ProblemTopicRef = {
  slug: string;
  name: string;
};

export type ProblemTrackPlacementRef = {
  trackSlug: string;
  trackCode: string;
  trackTitle: string;
  moduleSlug: string;
  moduleTitle: string;
  orderIndex: number;
  isPrimary: boolean;
};

export type ProblemPrerequisiteRef = {
  slug: string;
  title: string;
  difficulty: ProblemDifficulty;
};

export type ProblemPublicSummary = {
  id: string;
  slug: string;
  title: string;
  difficulty: ProblemDifficulty;
  concepts: string[];
  topics: ProblemTopicRef[];
  supportedLanguages: ExecutionLanguage[];
  learningObjectives: string[];
  conceptPracticeNote: string | null;
  placements: ProblemTrackPlacementRef[];
  prerequisites: ProblemPrerequisiteRef[];
  activeVersion: number;
  publicTestCount: number;
  hiddenTestCount: number;
};

export type PracticeProblemLibraryItem = ProblemPublicSummary & {
  completionStatus: PracticeCompletionStatus;
  submissionCount: number;
  browserChecked?: boolean;
};

export type PracticeCurriculumModule = {
  id: string;
  slug: string;
  title: string;
  description: string;
  orderIndex: number;
  problemSlugs: string[];
  totalProblems: number;
  solvedCount: number;
  simulatedCount: number;
  attemptedCount: number;
};

export type PracticeLearningTrack = {
  id: string;
  slug: string;
  code: string;
  title: string;
  subtitle: string;
  description: string;
  orderIndex: number;
  status: TrackStatus;
  targetProblemCount: number;
  curriculumNote: string | null;
  modules: PracticeCurriculumModule[];
  totalProblems: number;
  solvedCount: number;
  simulatedCount: number;
  attemptedCount: number;
};

export type PracticeLibraryPayload = {
  tracks: PracticeLearningTrack[];
  topics: ProblemTopicRef[];
  problems: PracticeProblemLibraryItem[];
  recommendedSlugs: string[];
};

export type ProblemPublicTestCase = {
  id: string;
  orderIndex: number;
  input: string;
  expectedOutput: string;
};

export type ProblemPublicDetail = ProblemPublicSummary & {
  activeRevisionId: string;
  statementMd: string;
  constraintsMd: string;
  starterCode: StarterCodeMap;
  baseTimeLimitMs: number;
  baseMemoryLimitKb: number;
  publicTestCases: ProblemPublicTestCase[];
};
