import type { ExecutionLanguage, ProblemDifficulty, StarterCodeMap } from "./execution";
import type { RoomMode } from "./rooms";

export const MATCH_STATUSES = [
  "countdown",
  "active",
  "finalizing",
  "completed",
  "cancelled",
  "failed",
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const TERMINAL_MATCH_STATUSES = ["completed", "cancelled", "failed"] as const;
export type TerminalMatchStatus = (typeof TERMINAL_MATCH_STATUSES)[number];

export const NON_TERMINAL_MATCH_STATUSES = ["countdown", "active", "finalizing"] as const;
export type NonTerminalMatchStatus = (typeof NON_TERMINAL_MATCH_STATUSES)[number];

export const MATCH_PARTICIPANT_STATUSES = ["active", "forfeited"] as const;
export type MatchParticipantStatus = (typeof MATCH_PARTICIPANT_STATUSES)[number];

export const COMPETITIVE_SUPPORTED_MODES = ["rush"] as const;
export type CompetitiveGameMode = (typeof COMPETITIVE_SUPPORTED_MODES)[number];

export const MATCH_PROBLEM_LABELS = ["A", "B", "C", "D", "E", "F"] as const;

export const MATCH_RULE_BOUNDS = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 8,
  MIN_DURATION_SECONDS: 60,
  MAX_DURATION_SECONDS: 3_600,
  MIN_COUNTDOWN_SECONDS: 1,
  MAX_COUNTDOWN_SECONDS: 30,
  MIN_FINALIZATION_GRACE_SECONDS: 5,
  MAX_FINALIZATION_GRACE_SECONDS: 300,
  MIN_PROBLEM_COUNT: 1,
  MAX_PROBLEM_COUNT: 6,
} as const;

export type MatchRulesConfig = {
  mode: CompetitiveGameMode;
  minPlayers: number;
  maxPlayers: number;
  durationSeconds: number;
  countdownSeconds: number;
  finalizationGraceSeconds: number;
  problemSlots: readonly ProblemDifficulty[];
  allowedLanguages: readonly ExecutionLanguage[];
  /**
   * Languages every selected problem must support so all participants compete on
   * equal footing regardless of preferred language.
   */
  requiredProblemLanguages: readonly ExecutionLanguage[];
  allProblemsAccessibleOnStart: boolean;
};

/**
 * Configurable server-owned default rules for Code Rush (Phase 07A).
 * Client requests may never override durations, countdowns, or problem assignments.
 */
export const CODE_RUSH_DEFAULT_RULES: MatchRulesConfig = {
  mode: "rush",
  minPlayers: 2,
  maxPlayers: 8,
  durationSeconds: 15 * 60, // 15 minutes
  countdownSeconds: 5, // 5-second synchronized countdown
  finalizationGraceSeconds: 60, // bounded grace window for in-flight pre-deadline submissions
  problemSlots: ["easy", "medium", "hard"],
  allowedLanguages: ["cpp", "python", "javascript"],
  requiredProblemLanguages: ["cpp", "python", "javascript"],
  allProblemsAccessibleOnStart: true,
};

export const COMPETITIVE_MODE_DEFAULT_RULES: Record<CompetitiveGameMode, MatchRulesConfig> = {
  rush: CODE_RUSH_DEFAULT_RULES,
};

export function isCompetitiveModeSupported(mode: RoomMode): mode is CompetitiveGameMode {
  return (COMPETITIVE_SUPPORTED_MODES as readonly string[]).includes(mode);
}

export function resolveMatchRules(
  mode: CompetitiveGameMode,
  overrides?: Partial<Omit<MatchRulesConfig, "mode">>,
): MatchRulesConfig {
  const base = COMPETITIVE_MODE_DEFAULT_RULES[mode];
  if (!overrides) return { ...base };

  const minPlayers = Math.max(
    MATCH_RULE_BOUNDS.MIN_PLAYERS,
    Math.min(MATCH_RULE_BOUNDS.MAX_PLAYERS, Math.trunc(overrides.minPlayers ?? base.minPlayers)),
  );
  const maxPlayers = Math.max(
    minPlayers,
    Math.min(MATCH_RULE_BOUNDS.MAX_PLAYERS, Math.trunc(overrides.maxPlayers ?? base.maxPlayers)),
  );
  const durationSeconds = Math.max(
    MATCH_RULE_BOUNDS.MIN_DURATION_SECONDS,
    Math.min(
      MATCH_RULE_BOUNDS.MAX_DURATION_SECONDS,
      Math.trunc(overrides.durationSeconds ?? base.durationSeconds),
    ),
  );
  const countdownSeconds = Math.max(
    MATCH_RULE_BOUNDS.MIN_COUNTDOWN_SECONDS,
    Math.min(
      MATCH_RULE_BOUNDS.MAX_COUNTDOWN_SECONDS,
      Math.trunc(overrides.countdownSeconds ?? base.countdownSeconds),
    ),
  );
  const finalizationGraceSeconds = Math.max(
    MATCH_RULE_BOUNDS.MIN_FINALIZATION_GRACE_SECONDS,
    Math.min(
      MATCH_RULE_BOUNDS.MAX_FINALIZATION_GRACE_SECONDS,
      Math.trunc(overrides.finalizationGraceSeconds ?? base.finalizationGraceSeconds),
    ),
  );
  const problemSlots =
    overrides.problemSlots &&
    overrides.problemSlots.length >= MATCH_RULE_BOUNDS.MIN_PROBLEM_COUNT &&
    overrides.problemSlots.length <= MATCH_RULE_BOUNDS.MAX_PROBLEM_COUNT
      ? [...overrides.problemSlots]
      : [...base.problemSlots];
  const allowedLanguages =
    overrides.allowedLanguages && overrides.allowedLanguages.length > 0
      ? [...new Set(overrides.allowedLanguages)]
      : [...base.allowedLanguages];
  const requiredProblemLanguages =
    overrides.requiredProblemLanguages && overrides.requiredProblemLanguages.length > 0
      ? overrides.requiredProblemLanguages.filter((lang) => allowedLanguages.includes(lang))
      : [...allowedLanguages];

  return {
    mode,
    minPlayers,
    maxPlayers,
    durationSeconds,
    countdownSeconds,
    finalizationGraceSeconds,
    problemSlots,
    allowedLanguages,
    requiredProblemLanguages,
    allProblemsAccessibleOnStart:
      overrides.allProblemsAccessibleOnStart ?? base.allProblemsAccessibleOnStart,
  };
}

/**
 * Validated competitive match lifecycle state machine.
 * Terminal states (`completed`, `cancelled`, `failed`) have no outbound transitions.
 */
export const ALLOWED_MATCH_TRANSITIONS: Record<MatchStatus, readonly MatchStatus[]> = {
  countdown: ["active", "cancelled", "failed"],
  active: ["finalizing", "completed", "cancelled", "failed"],
  finalizing: ["completed", "failed"],
  completed: [],
  cancelled: [],
  failed: [],
};

export function isTerminalMatchStatus(status: MatchStatus): status is TerminalMatchStatus {
  return status === "completed" || status === "cancelled" || status === "failed";
}

export function canTransitionMatchStatus(from: MatchStatus, to: MatchStatus): boolean {
  return ALLOWED_MATCH_TRANSITIONS[from].includes(to);
}

export type MatchTimeline = {
  startedAt: Date;
  countdownEndsAt: Date;
  endsAt: Date;
  finalizationGraceEndsAt: Date;
};

export function computeMatchTimeline(startedAt: Date, rules: MatchRulesConfig): MatchTimeline {
  const startMs = startedAt.getTime();
  const countdownEndsAt = new Date(startMs + rules.countdownSeconds * 1_000);
  const endsAt = new Date(countdownEndsAt.getTime() + rules.durationSeconds * 1_000);
  const finalizationGraceEndsAt = new Date(
    endsAt.getTime() + rules.finalizationGraceSeconds * 1_000,
  );
  return {
    startedAt: new Date(startMs),
    countdownEndsAt,
    endsAt,
    finalizationGraceEndsAt,
  };
}

/**
 * Pure server-timestamp lifecycle reconciliation.
 * Supports deterministic recovery after refreshes, disconnects, and process restarts
 * without relying on in-memory timers.
 */
export function deriveReconciledMatchStatus(
  match: {
    status: MatchStatus;
    countdownEndsAt: Date;
    endsAt: Date;
    finalizationGraceEndsAt: Date;
  },
  pendingPreDeadlineSubmissions: number,
  now: Date,
): {
  nextStatus: MatchStatus;
  endReason: string | null;
} {
  if (isTerminalMatchStatus(match.status)) {
    return { nextStatus: match.status, endReason: null };
  }

  const nowMs = now.getTime();
  const countdownEndMs = match.countdownEndsAt.getTime();
  const endMs = match.endsAt.getTime();
  const graceEndMs = match.finalizationGraceEndsAt.getTime();

  // If the match entered `finalizing` early (e.g., opponent forfeited while pre-deadline
  // submissions were still grading), complete it as soon as pending submissions clear
  // or the bounded grace window expires.
  if (match.status === "finalizing") {
    if (pendingPreDeadlineSubmissions === 0) {
      return { nextStatus: "completed", endReason: null };
    }
    if (nowMs >= graceEndMs) {
      return { nextStatus: "completed", endReason: "finalization_grace_expired" };
    }
    return { nextStatus: "finalizing", endReason: null };
  }

  if (nowMs < countdownEndMs) {
    return { nextStatus: match.status, endReason: null };
  }

  if (nowMs < endMs) {
    return {
      nextStatus: match.status === "countdown" ? "active" : match.status,
      endReason: null,
    };
  }

  // Deadline reached (now >= endsAt):
  // Keep match in `finalizing` while eligible pre-deadline submissions finish grading,
  // up to the bounded `finalizationGraceEndsAt` safety cap.
  if (pendingPreDeadlineSubmissions > 0 && nowMs < graceEndMs) {
    return { nextStatus: "finalizing", endReason: null };
  }

  return {
    nextStatus: "completed",
    endReason: pendingPreDeadlineSubmissions > 0 ? "finalization_grace_expired" : "time_expired",
  };
}

export function matchSlotLabel(slotIndex: number): string {
  return MATCH_PROBLEM_LABELS[slotIndex] ?? `P${slotIndex + 1}`;
}

export type MatchParticipantSnapshot = {
  userId: string;
  username: string;
  displayName: string;
  avatar: "robot" | "fox" | "initials" | "custom";
  hasCustomAvatar: boolean;
  language: "cpp" | "python" | "javascript" | "typescript" | "java" | "csharp" | "other";
  skillClassification: "unranked" | "beginner" | "intermediate" | "advanced" | "expert";
  isHost: boolean;
  joinedOrder: number;
  status: MatchParticipantStatus;
  joinedAt: string;
  leftAt: string | null;
};

export type MatchProblemPublicTestCase = {
  orderIndex: number;
  input: string;
  expectedOutput: string;
};

export type MatchProblemSnapshot =
  | {
      slotIndex: number;
      label: string;
      difficulty: ProblemDifficulty;
      locked: true;
    }
  | {
      slotIndex: number;
      label: string;
      difficulty: ProblemDifficulty;
      locked: false;
      problemId: string;
      problemRevisionId: string;
      problemVersion: number;
      slug: string;
      title: string;
      supportedLanguages: ExecutionLanguage[];
      baseTimeLimitMs: number;
      baseMemoryLimitKb: number;
      statementMd: string;
      constraintsMd: string;
      starterCode: StarterCodeMap;
      publicTestCases: MatchProblemPublicTestCase[];
      hiddenTestCount: number;
    };

export type MatchSnapshot = {
  id: string;
  roomId: string;
  roomCode: string;
  mode: CompetitiveGameMode;
  status: MatchStatus;
  version: number;
  rules: MatchRulesConfig;
  serverNow: string;
  startedAt: string;
  countdownEndsAt: string;
  endsAt: string;
  finalizationGraceEndsAt: string;
  finalizingAt: string | null;
  endedAt: string | null;
  endReason: string | null;
  remainingCountdownMs: number;
  remainingActiveMs: number;
  pendingGradingCount: number;
  participants: MatchParticipantSnapshot[];
  problems: MatchProblemSnapshot[];
  viewer: {
    userId: string;
    isHost: boolean;
    status: MatchParticipantStatus;
    canSubmit: boolean;
  };
};
