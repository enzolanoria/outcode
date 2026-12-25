import { z } from "zod";

export const SCORING_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type ScoringDifficulty = (typeof SCORING_DIFFICULTIES)[number];

export const SCORED_FAILED_VERDICTS = [
  "wrong_answer",
  "compilation_error",
  "runtime_error",
  "time_limit_exceeded",
  "memory_limit_exceeded",
] as const;
export type ScoredFailedVerdict = (typeof SCORED_FAILED_VERDICTS)[number];

export const CODE_RUSH_SCORING_DEFAULTS = {
  pointsByDifficulty: {
    easy: 100,
    medium: 200,
    hard: 300,
  },
  wrongSubmissionPenaltySeconds: 60,
} as const;

export type MatchScoringRules = {
  pointsByDifficulty: Record<ScoringDifficulty, number>;
  wrongSubmissionPenaltySeconds: number;
};

export const matchScoringRulesSchema = z.strictObject({
  pointsByDifficulty: z.strictObject({
    easy: z.number().int().min(1).max(10_000),
    medium: z.number().int().min(1).max(10_000),
    hard: z.number().int().min(1).max(10_000),
  }),
  wrongSubmissionPenaltySeconds: z.number().int().min(0).max(3_600),
});

export const matchProblemProgressSchema = z.strictObject({
  slotIndex: z.number().int().nonnegative(),
  label: z.string().min(1).max(8),
  difficulty: z.enum(SCORING_DIFFICULTIES),
  pointsPossible: z.number().int().nonnegative(),
  solved: z.boolean(),
  pointsAwarded: z.number().int().nonnegative(),
  failedAttempts: z.number().int().nonnegative(),
  penaltySeconds: z.number().int().nonnegative(),
  solvedAt: z.string().nullable(),
  elapsedSeconds: z.number().int().nonnegative().nullable(),
});
export type MatchProblemProgress = z.infer<typeof matchProblemProgressSchema>;

export const matchStandingEntrySchema = z.strictObject({
  rank: z.number().int().positive(),
  userId: z.string().min(1).max(128),
  username: z.string().min(1).max(128),
  displayName: z.string().min(1).max(128),
  avatar: z.enum(["robot", "fox", "initials", "custom"]),
  hasCustomAvatar: z.boolean(),
  isHost: z.boolean(),
  joinedOrder: z.number().int().nonnegative(),
  status: z.enum(["active", "forfeited"]),
  totalScore: z.number().int().nonnegative(),
  maxPossibleScore: z.number().int().nonnegative(),
  solvedCount: z.number().int().nonnegative(),
  totalProblems: z.number().int().nonnegative(),
  totalPenaltySeconds: z.number().int().nonnegative(),
  solvedSlots: z.array(z.string().min(1).max(8)),
  problemProgress: z.array(matchProblemProgressSchema),
});
export type MatchStandingEntry = z.infer<typeof matchStandingEntrySchema>;

export const persistedFinalStandingsSchema = z.strictObject({
  version: z.literal(1),
  computedAt: z.string(),
  maxPossibleScore: z.number().int().nonnegative(),
  entries: z.array(matchStandingEntrySchema),
});
export type PersistedFinalStandings = z.infer<typeof persistedFinalStandingsSchema>;

export type ScoringParticipantInput = {
  userId: string;
  username: string;
  displayName: string;
  avatar: "robot" | "fox" | "initials" | "custom";
  hasCustomAvatar: boolean;
  isHost: boolean;
  joinedOrder: number;
  status: "active" | "forfeited";
};

export type ScoringProblemInput = {
  slotIndex: number;
  label: string;
  difficulty: ScoringDifficulty;
  problemId: string;
  problemRevisionId: string;
};

export type ScoringSubmissionInput = {
  id: string;
  userId: string;
  matchId: string | null;
  problemId: string;
  problemRevisionId: string;
  kind: string;
  status: string;
  verdict: string | null;
  createdAt: Date;
  evaluationConfig: unknown;
};

export function resolveMatchScoringRules(rawRulesSnapshot: unknown): MatchScoringRules {
  if (
    rawRulesSnapshot &&
    typeof rawRulesSnapshot === "object" &&
    !Array.isArray(rawRulesSnapshot)
  ) {
    const scoring = (rawRulesSnapshot as Record<string, unknown>).scoring;
    const parsed = matchScoringRulesSchema.safeParse(scoring);
    if (parsed.success) {
      return {
        pointsByDifficulty: { ...parsed.data.pointsByDifficulty },
        wrongSubmissionPenaltySeconds: parsed.data.wrongSubmissionPenaltySeconds,
      };
    }
  }
  return {
    pointsByDifficulty: { ...CODE_RUSH_SCORING_DEFAULTS.pointsByDifficulty },
    wrongSubmissionPenaltySeconds: CODE_RUSH_SCORING_DEFAULTS.wrongSubmissionPenaltySeconds,
  };
}

/**
 * Verifies a submission row represents a genuine (non-simulated, non-mock, non-disabled)
 * execution evaluation. Rejects mock or malformed evaluation configs defensively.
 */
export function isGenuineCompetitiveEvaluationConfig(evaluationConfig: unknown): boolean {
  if (
    !evaluationConfig ||
    typeof evaluationConfig !== "object" ||
    Array.isArray(evaluationConfig)
  ) {
    return false;
  }
  const obj = evaluationConfig as Record<string, unknown>;
  if (obj.isSimulated === true) return false;
  const mode = obj.engineMode;
  if (mode === "mock" || mode === "disabled" || typeof mode !== "string") {
    return false;
  }
  return mode === "piston" || mode === "judge0";
}

function isScoredFailedVerdict(verdict: string | null): verdict is ScoredFailedVerdict {
  return verdict !== null && (SCORED_FAILED_VERDICTS as readonly string[]).includes(verdict);
}

/**
 * Pure, deterministic Code Rush standings calculation.
 *
 * Guarantees:
 * - Independent of worker evaluation completion order (always sorts by authoritative
 *   submission `createdAt ASC, id ASC`).
 * - Awards points only for the first genuine accepted competitive `submit` per `(userId, problemId)`.
 * - Wrong submissions never deduct points; unsolved problems incur 0 penalty time.
 * - Penalty time = sum(elapsedSeconds from `countdownEndsAt` to first accepted `createdAt`)
 *   + `wrongSubmissionPenaltySeconds` * (failed graded attempts strictly preceding first accept).
 * - Excludes Run Code (`kind !== "submit"`), `internal_error`, non-completed/cancelled/failed jobs,
 *   simulated/mock evaluations, mismatched problem revisions, and out-of-window timestamps.
 * - Ranks non-forfeited participants ahead of forfeited participants; within each group sorts by
 *   `totalScore DESC`, then `totalPenaltySeconds ASC`; identical competitive results share a rank.
 */
export function computeCodeRushStandings(params: {
  matchId: string;
  countdownEndsAt: Date;
  endsAt: Date;
  scoringRules: MatchScoringRules;
  participants: readonly ScoringParticipantInput[];
  problems: readonly ScoringProblemInput[];
  submissions: readonly ScoringSubmissionInput[];
  computedAt: Date;
}): {
  maxPossibleScore: number;
  entries: MatchStandingEntry[];
  allRemainingParticipantsSolvedAll: boolean;
  persisted: PersistedFinalStandings;
} {
  const orderedProblems = [...params.problems].sort((a, b) => a.slotIndex - b.slotIndex);
  const problemById = new Map(orderedProblems.map((p) => [p.problemId, p]));
  const participantIds = new Set(params.participants.map((p) => p.userId));

  const maxPossibleScore = orderedProblems.reduce(
    (sum, problem) => sum + params.scoringRules.pointsByDifficulty[problem.difficulty],
    0,
  );

  const countdownEndMs = params.countdownEndsAt.getTime();
  const matchEndMs = params.endsAt.getTime();

  // Filter strictly to genuine, completed, in-window, revision-pinned competitive `submit` rows,
  // then sort deterministically by authoritative submission timestamp (`createdAt ASC, id ASC`).
  const eligibleSubmissions = params.submissions
    .filter((sub) => {
      if (sub.matchId !== params.matchId) return false;
      if (sub.kind !== "submit") return false;
      if (sub.status !== "completed") return false;
      if (sub.verdict === null || sub.verdict === "internal_error") return false;
      if (!participantIds.has(sub.userId)) return false;

      const assignedProblem = problemById.get(sub.problemId);
      if (!assignedProblem) return false;
      if (sub.problemRevisionId !== assignedProblem.problemRevisionId) return false;

      const createdMs = sub.createdAt.getTime();
      if (createdMs < countdownEndMs || createdMs >= matchEndMs) return false;

      return isGenuineCompetitiveEvaluationConfig(sub.evaluationConfig);
    })
    .sort((a, b) => {
      const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  // Group eligible submissions by `${userId}::${problemId}`.
  const subsByUserProblem = new Map<string, ScoringSubmissionInput[]>();
  for (const sub of eligibleSubmissions) {
    const key = `${sub.userId}::${sub.problemId}`;
    let list = subsByUserProblem.get(key);
    if (!list) {
      list = [];
      subsByUserProblem.set(key, list);
    }
    list.push(sub);
  }

  const unrankedEntries: Omit<MatchStandingEntry, "rank">[] = params.participants.map((p) => {
    let totalScore = 0;
    let totalPenaltySeconds = 0;
    let solvedCount = 0;
    const solvedSlots: string[] = [];

    const problemProgress: MatchProblemProgress[] = orderedProblems.map((prob) => {
      const pointsPossible = params.scoringRules.pointsByDifficulty[prob.difficulty];
      const slotSubs = subsByUserProblem.get(`${p.userId}::${prob.problemId}`) ?? [];

      let failedAttemptsBeforeSolve = 0;
      let firstAccepted: ScoringSubmissionInput | null = null;

      for (const sub of slotSubs) {
        if (sub.verdict === "accepted") {
          firstAccepted = sub;
          break;
        }
        if (isScoredFailedVerdict(sub.verdict)) {
          failedAttemptsBeforeSolve++;
        }
      }

      if (firstAccepted) {
        const elapsedSeconds = Math.max(
          0,
          Math.floor((firstAccepted.createdAt.getTime() - countdownEndMs) / 1_000),
        );
        const penaltySeconds =
          elapsedSeconds +
          failedAttemptsBeforeSolve * params.scoringRules.wrongSubmissionPenaltySeconds;

        totalScore += pointsPossible;
        totalPenaltySeconds += penaltySeconds;
        solvedCount++;
        solvedSlots.push(prob.label);

        return {
          slotIndex: prob.slotIndex,
          label: prob.label,
          difficulty: prob.difficulty,
          pointsPossible,
          solved: true,
          pointsAwarded: pointsPossible,
          failedAttempts: failedAttemptsBeforeSolve,
          penaltySeconds,
          solvedAt: firstAccepted.createdAt.toISOString(),
          elapsedSeconds,
        };
      }

      return {
        slotIndex: prob.slotIndex,
        label: prob.label,
        difficulty: prob.difficulty,
        pointsPossible,
        solved: false,
        pointsAwarded: 0,
        failedAttempts: failedAttemptsBeforeSolve,
        penaltySeconds: 0,
        solvedAt: null,
        elapsedSeconds: null,
      };
    });

    return {
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatar: p.avatar,
      hasCustomAvatar: p.hasCustomAvatar,
      isHost: p.isHost,
      joinedOrder: p.joinedOrder,
      status: p.status,
      totalScore,
      maxPossibleScore,
      solvedCount,
      totalProblems: orderedProblems.length,
      totalPenaltySeconds,
      solvedSlots,
      problemProgress,
    };
  });

  // Sort: active before forfeited -> totalScore DESC -> totalPenaltySeconds ASC -> joinedOrder ASC.
  unrankedEntries.sort((a, b) => {
    const forfeitDiff = Number(a.status === "forfeited") - Number(b.status === "forfeited");
    if (forfeitDiff !== 0) return forfeitDiff;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (a.totalPenaltySeconds !== b.totalPenaltySeconds) {
      return a.totalPenaltySeconds - b.totalPenaltySeconds;
    }
    return a.joinedOrder - b.joinedOrder;
  });

  // Assign standard competition ranks (1, 1, 3) for identical competitive results.
  const entries: MatchStandingEntry[] = [];
  for (let i = 0; i < unrankedEntries.length; i++) {
    const current = unrankedEntries[i];
    const prev = i > 0 ? entries[i - 1] : null;
    const isTiedWithPrev =
      prev !== null &&
      prev.status === current.status &&
      prev.totalScore === current.totalScore &&
      prev.totalPenaltySeconds === current.totalPenaltySeconds;

    entries.push({
      rank: isTiedWithPrev && prev ? prev.rank : i + 1,
      ...current,
    });
  }

  const activeEntries = entries.filter((e) => e.status === "active");
  const allRemainingParticipantsSolvedAll =
    orderedProblems.length > 0 &&
    activeEntries.length > 0 &&
    activeEntries.every((e) => e.solvedCount === orderedProblems.length);

  const computedAtIso = params.computedAt.toISOString();

  return {
    maxPossibleScore,
    entries,
    allRemainingParticipantsSolvedAll,
    persisted: {
      version: 1,
      computedAt: computedAtIso,
      maxPossibleScore,
      entries,
    },
  };
}
