import "server-only";
import {
  pgMatchNotificationSchema,
  pgRoomNotificationSchema,
  REALTIME_MATCH_PG_CHANNEL,
  REALTIME_PG_CHANNEL,
  type MatchEventType,
  type PgMatchNotification,
  type PgRoomNotification,
} from "@outcode/realtime-contracts";
import {
  computeCodeRushStandings,
  persistedFinalStandingsSchema,
  resolveMatchScoringRules,
  type PersistedFinalStandings,
  type ScoringDifficulty,
} from "@outcode/realtime-contracts/scoring";
import type { Match, Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  EXECUTION_LANGUAGES,
  starterCodeSchema,
  type ExecutionLanguage,
  type ProblemDifficulty,
} from "../../config/execution";
import {
  canTransitionMatchStatus,
  computeMatchTimeline,
  deriveReconciledMatchStatus,
  isCompetitiveModeSupported,
  isTerminalMatchStatus,
  NON_TERMINAL_MATCH_STATUSES,
  resolveMatchRules,
  type CompetitiveGameMode,
  type MatchParticipantSnapshot,
  type MatchParticipantStatus,
  type MatchProblemSnapshot,
  type MatchRulesConfig,
  type MatchSnapshot,
  type MatchStandingsSnapshot,
  type MatchStatus,
} from "../../config/matches";
import {
  evaluateRoomStart,
  isRoomExpired,
  STAGED_ROOM_TTL_MS,
  WAITING_ROOM_TTL_MS,
} from "../../config/rooms";
import { resolveCompetitiveExecutionAvailability } from "../execution/engine";
import {
  isProblemLanguageCompatible,
  selectProblemsForMatch,
  type RandomIndexFn,
} from "./selection";
import { matchIdSchema, startMatchSchema } from "./validation";

export type MatchTxClient = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export type MatchServiceOptions = {
  now?: () => Date;
  env?: Record<string, string | undefined>;
  rulesOverrides?: Partial<Omit<MatchRulesConfig, "mode">>;
  randomIndex?: RandomIndexFn;
};

export const POST_MATCH_ROOM_TTL_BUFFER_MS = 15 * 60 * 1_000;

function resolveNow(options?: { now?: () => Date }): Date {
  return (options?.now ?? (() => new Date()))();
}

/**
 * Resolves the authoritative UTC server clock inside an open transaction AFTER
 * row locks have been acquired. Uses PostgreSQL `clock_timestamp()` (actual
 * statement-execution wall clock, NOT `NOW()` which freezes at transaction start)
 * so lock-delayed transactions cannot backdate timestamps past deadlines.
 */
export async function resolveAuthoritativeTxNow(
  tx: MatchTxClient,
  options?: { now?: () => Date },
): Promise<Date> {
  if (options?.now) {
    return options.now();
  }
  const rows = await tx.$queryRaw<
    Array<{ nowMs: number }>
  >`SELECT (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::double precision AS "nowMs"`;
  const nowMs = rows[0]?.nowMs;
  return typeof nowMs === "number" && Number.isFinite(nowMs)
    ? new Date(Math.trunc(nowMs))
    : new Date();
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function lockRoomRow(tx: MatchTxClient, roomId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "room" WHERE id = ${roomId} FOR NO KEY UPDATE`;
}

async function lockMatchRow(tx: MatchTxClient, matchId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "match" WHERE id = ${matchId} FOR NO KEY UPDATE`;
}

async function emitMatchNotification(
  tx: MatchTxClient,
  event: Omit<PgMatchNotification, "emittedAtMs">,
  now: Date,
): Promise<void> {
  const parsed = pgMatchNotificationSchema.parse({
    ...event,
    emittedAtMs: now.getTime(),
  });
  const payload = JSON.stringify(parsed);
  await tx.$executeRaw`SELECT pg_notify(${REALTIME_MATCH_PG_CHANNEL}, ${payload})`;
}

async function emitRoomNotification(
  tx: MatchTxClient,
  event: Omit<PgRoomNotification, "emittedAtMs">,
  now: Date,
): Promise<void> {
  const parsed = pgRoomNotificationSchema.parse({
    ...event,
    emittedAtMs: now.getTime(),
  });
  const payload = JSON.stringify(parsed);
  await tx.$executeRaw`SELECT pg_notify(${REALTIME_PG_CHANNEL}, ${payload})`;
}

function parseRulesSnapshot(
  raw: Prisma.JsonValue,
  fallbackMode: CompetitiveGameMode,
): MatchRulesConfig {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    return resolveMatchRules(fallbackMode, {
      minPlayers: typeof obj.minPlayers === "number" ? obj.minPlayers : undefined,
      maxPlayers: typeof obj.maxPlayers === "number" ? obj.maxPlayers : undefined,
      durationSeconds: typeof obj.durationSeconds === "number" ? obj.durationSeconds : undefined,
      countdownSeconds: typeof obj.countdownSeconds === "number" ? obj.countdownSeconds : undefined,
      finalizationGraceSeconds:
        typeof obj.finalizationGraceSeconds === "number" ? obj.finalizationGraceSeconds : undefined,
      problemSlots: Array.isArray(obj.problemSlots)
        ? (obj.problemSlots as ProblemDifficulty[])
        : undefined,
      allowedLanguages: Array.isArray(obj.allowedLanguages)
        ? (obj.allowedLanguages as ExecutionLanguage[])
        : undefined,
      requiredProblemLanguages: Array.isArray(obj.requiredProblemLanguages)
        ? (obj.requiredProblemLanguages as ExecutionLanguage[])
        : undefined,
      allProblemsAccessibleOnStart:
        typeof obj.allProblemsAccessibleOnStart === "boolean"
          ? obj.allProblemsAccessibleOnStart
          : undefined,
      scoring: resolveMatchScoringRules(raw),
    });
  }
  return resolveMatchRules(fallbackMode);
}

/**
 * Computes deterministic live standings from persisted match rows, or returns
 * the persisted immutable `finalStandings` verbatim once the match is `completed`.
 */
async function resolveMatchStandings(
  db: MatchTxClient | PrismaClient,
  match: Match,
  now: Date,
): Promise<{
  snapshot: MatchStandingsSnapshot;
  allRemainingParticipantsSolvedAll: boolean;
  persisted: PersistedFinalStandings;
}> {
  const status = match.status as MatchStatus;
  if (status === "completed" && match.finalStandings !== null) {
    const parsed = persistedFinalStandingsSchema.safeParse(match.finalStandings);
    if (!parsed.success) {
      throw new Error(
        `Corrupted persisted finalStandings on completed match ${match.id}; refusing mutable recomputation.`,
      );
    }
    return {
      snapshot: {
        matchId: match.id,
        version: match.version,
        status,
        isFinal: true,
        computedAt: parsed.data.computedAt,
        maxPossibleScore: parsed.data.maxPossibleScore,
        entries: parsed.data.entries,
      },
      allRemainingParticipantsSolvedAll: false,
      persisted: parsed.data,
    };
  }

  const scoringRules = resolveMatchScoringRules(match.rulesSnapshot);

  const [participantRows, problemRows, submissionRows] = await Promise.all([
    db.matchParticipant.findMany({
      where: { matchId: match.id },
      orderBy: [{ joinedOrder: "asc" }],
      include: {
        player: {
          select: {
            username: true,
            displayName: true,
            avatar: true,
            avatarFile: true,
          },
        },
      },
    }),
    db.matchProblem.findMany({
      where: { matchId: match.id },
      orderBy: [{ slotIndex: "asc" }],
      select: {
        slotIndex: true,
        label: true,
        difficulty: true,
        problemId: true,
        problemRevisionId: true,
      },
    }),
    db.submission.findMany({
      where: {
        matchId: match.id,
        kind: "submit",
        status: "completed",
        createdAt: { gte: match.countdownEndsAt, lt: match.endsAt },
        // For legacy pre-07B completed matches lacking persisted finalStandings,
        // still exclude any late submission that completed after match.endedAt.
        ...(status === "completed" && match.endedAt ? { completedAt: { lte: match.endedAt } } : {}),
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        userId: true,
        matchId: true,
        problemId: true,
        problemRevisionId: true,
        kind: true,
        status: true,
        verdict: true,
        createdAt: true,
        evaluationConfig: true,
      },
    }),
  ]);

  const computed = computeCodeRushStandings({
    matchId: match.id,
    countdownEndsAt: match.countdownEndsAt,
    endsAt: match.endsAt,
    scoringRules,
    participants: participantRows.map((p) => ({
      userId: p.userId,
      username: p.player.username,
      displayName: p.player.displayName,
      avatar: p.player.avatar,
      hasCustomAvatar: p.player.avatar === "custom" && Boolean(p.player.avatarFile),
      isHost: p.isHost,
      joinedOrder: p.joinedOrder,
      status: p.status as MatchParticipantStatus,
    })),
    problems: problemRows.map((prob) => ({
      slotIndex: prob.slotIndex,
      label: prob.label,
      difficulty: prob.difficulty as ScoringDifficulty,
      problemId: prob.problemId,
      problemRevisionId: prob.problemRevisionId,
    })),
    submissions: submissionRows,
    computedAt: now,
  });

  return {
    snapshot: {
      matchId: match.id,
      version: match.version,
      status,
      isFinal: status === "completed",
      computedAt: computed.persisted.computedAt,
      maxPossibleScore: computed.maxPossibleScore,
      entries: computed.entries,
    },
    allRemainingParticipantsSolvedAll: computed.allRemainingParticipantsSolvedAll,
    persisted: computed.persisted,
  };
}

async function countPendingPreDeadlineSubmissions(
  tx: MatchTxClient | PrismaClient,
  matchId: string,
  endsAt: Date,
): Promise<number> {
  return tx.submission.count({
    where: {
      matchId,
      kind: "submit",
      createdAt: { lt: endsAt },
      status: { in: ["queued", "running"] },
    },
  });
}

function eventTypeForTransition(nextStatus: MatchStatus): MatchEventType {
  switch (nextStatus) {
    case "active":
      return "match_activated";
    case "finalizing":
      return "match_finalizing";
    case "completed":
      return "match_completed";
    case "cancelled":
      return "match_cancelled";
    case "failed":
      return "match_failed";
    case "countdown":
      return "match_created";
  }
}

/**
 * Reconciles a match's persisted status against server `now` inside an open transaction.
 * Locks the match row `FOR NO KEY UPDATE`, validates every transition against the
 * explicit state machine, increments `match.version`, and emits transactional `pg_notify`.
 */
export async function reconcileMatchLifecycleInTx(
  tx: MatchTxClient,
  matchId: string,
  now: Date,
): Promise<{ match: Match; roomCode: string; pendingGradingCount: number } | null> {
  await lockMatchRow(tx, matchId);

  const row = await tx.match.findUnique({
    where: { id: matchId },
    include: { room: { select: { code: true } } },
  });
  if (!row) return null;

  const currentStatus = row.status as MatchStatus;
  const pendingGradingCount =
    currentStatus === "active" || currentStatus === "finalizing"
      ? await countPendingPreDeadlineSubmissions(tx, row.id, row.endsAt)
      : 0;

  const mode = (isCompetitiveModeSupported(row.mode) ? row.mode : "rush") as CompetitiveGameMode;
  const rules = parseRulesSnapshot(row.rulesSnapshot, mode);

  const { nextStatus, endReason } = deriveReconciledMatchStatus(
    {
      status: currentStatus,
      countdownEndsAt: row.countdownEndsAt,
      endsAt: row.endsAt,
      finalizationGraceEndsAt: row.finalizationGraceEndsAt,
      finalizingAt: row.finalizingAt,
      finalizationGraceSeconds: rules.finalizationGraceSeconds,
    },
    pendingGradingCount,
    now,
  );

  if (nextStatus === currentStatus) {
    return { match: row, roomCode: row.room.code, pendingGradingCount };
  }

  if (!canTransitionMatchStatus(currentStatus, nextStatus)) {
    return { match: row, roomCode: row.room.code, pendingGradingCount };
  }

  const finalizingAt =
    row.finalizingAt ??
    (nextStatus === "finalizing" || nextStatus === "completed" ? row.endsAt : null);
  const endedAt = isTerminalMatchStatus(nextStatus) ? now : null;
  const resolvedEndReason =
    endReason ?? (nextStatus === "completed" ? (row.endReason ?? "time_expired") : undefined);

  let finalStandingsPayload: Prisma.InputJsonValue | undefined;
  if (nextStatus === "completed" && !row.finalStandings) {
    const computed = await resolveMatchStandings(tx, row, now);
    finalStandingsPayload = computed.persisted as unknown as Prisma.InputJsonValue;
  }

  const updated = await tx.match.update({
    where: { id: row.id },
    data: {
      status: nextStatus,
      version: { increment: 1 },
      finalizingAt,
      endedAt,
      ...(resolvedEndReason ? { endReason: resolvedEndReason } : {}),
      ...(finalStandingsPayload ? { finalStandings: finalStandingsPayload } : {}),
    },
  });

  await emitMatchNotification(
    tx,
    {
      matchId: updated.id,
      roomCode: row.room.code,
      version: updated.version,
      status: nextStatus,
      type: eventTypeForTransition(nextStatus),
    },
    now,
  );

  return {
    match: updated,
    roomCode: row.room.code,
    pendingGradingCount: nextStatus === "completed" ? 0 : pendingGradingCount,
  };
}

async function buildMatchSnapshot(
  db: MatchTxClient | PrismaClient,
  match: Match,
  roomCode: string,
  viewerUserId: string,
  pendingGradingCount: number,
  now: Date,
): Promise<MatchSnapshot> {
  const mode = (
    isCompetitiveModeSupported(match.mode) ? match.mode : "rush"
  ) as CompetitiveGameMode;
  const rules = parseRulesSnapshot(match.rulesSnapshot, mode);
  const status = match.status as MatchStatus;

  const participantRows = await db.matchParticipant.findMany({
    where: { matchId: match.id },
    orderBy: [{ joinedOrder: "asc" }],
    include: {
      player: {
        select: {
          username: true,
          displayName: true,
          avatar: true,
          avatarFile: true,
          language: true,
          skillClassification: true,
        },
      },
    },
  });

  const participants: MatchParticipantSnapshot[] = participantRows.map((row) => ({
    userId: row.userId,
    username: row.player.username,
    displayName: row.player.displayName,
    avatar: row.player.avatar,
    hasCustomAvatar: row.player.avatar === "custom" && Boolean(row.player.avatarFile),
    language: row.player.language,
    skillClassification: row.player.skillClassification,
    isHost: row.isHost,
    joinedOrder: row.joinedOrder,
    status: row.status as MatchParticipantStatus,
    joinedAt: row.joinedAt.toISOString(),
    leftAt: row.leftAt ? row.leftAt.toISOString() : null,
  }));

  const viewerParticipant = participants.find((p) => p.userId === viewerUserId);

  const problemRows = await db.matchProblem.findMany({
    where: { matchId: match.id },
    orderBy: [{ slotIndex: "asc" }],
    include: {
      problem: {
        select: {
          slug: true,
          title: true,
          supportedLanguages: true,
        },
      },
      problemRevision: {
        select: {
          id: true,
          version: true,
          statementMd: true,
          constraintsMd: true,
          starterCode: true,
          baseTimeLimitMs: true,
          baseMemoryLimitKb: true,
          // Strictly filter hidden test cases out at SQL level.
          testCases: {
            where: { isHidden: false },
            orderBy: { orderIndex: "asc" },
            select: {
              orderIndex: true,
              input: true,
              expectedOutput: true,
            },
          },
        },
      },
    },
  });

  // Never leak problem content, titles, or starter code before countdown completes.
  const problemsLocked = status === "countdown";

  let hiddenCountByRevision = new Map<string, number>();
  if (!problemsLocked && problemRows.length > 0) {
    const revIds = problemRows.map((p) => p.problemRevisionId);
    const grouped = await db.problemTestCase.groupBy({
      by: ["problemRevisionId"],
      where: { problemRevisionId: { in: revIds }, isHidden: true },
      _count: { _all: true },
    });
    hiddenCountByRevision = new Map(grouped.map((g) => [g.problemRevisionId, g._count._all]));
  }

  const problems: MatchProblemSnapshot[] = problemRows.map((row) => {
    const difficulty = row.difficulty as ProblemDifficulty;
    const pointsPossible = rules.scoring.pointsByDifficulty[difficulty];
    if (problemsLocked) {
      return {
        slotIndex: row.slotIndex,
        label: row.label,
        difficulty,
        pointsPossible,
        locked: true,
      };
    }

    const supportedLanguages = row.problem.supportedLanguages.filter(
      (lang): lang is ExecutionLanguage =>
        (EXECUTION_LANGUAGES as readonly string[]).includes(lang) &&
        rules.allowedLanguages.includes(lang as ExecutionLanguage),
    );
    const parsedStarter = starterCodeSchema.safeParse(row.problemRevision.starterCode);

    return {
      slotIndex: row.slotIndex,
      label: row.label,
      difficulty,
      pointsPossible,
      locked: false,
      problemId: row.problemId,
      problemRevisionId: row.problemRevisionId,
      problemVersion: row.problemRevision.version,
      slug: row.problem.slug,
      title: row.problem.title,
      supportedLanguages,
      baseTimeLimitMs: row.problemRevision.baseTimeLimitMs,
      baseMemoryLimitKb: row.problemRevision.baseMemoryLimitKb,
      statementMd: row.problemRevision.statementMd,
      constraintsMd: row.problemRevision.constraintsMd,
      starterCode: parsedStarter.success ? parsedStarter.data : {},
      publicTestCases: row.problemRevision.testCases.map((tc) => ({
        orderIndex: tc.orderIndex,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
      })),
      hiddenTestCount: hiddenCountByRevision.get(row.problemRevisionId) ?? 0,
    };
  });

  const standingsResult = await resolveMatchStandings(db, match, now);

  const nowMs = now.getTime();
  const remainingCountdownMs =
    status === "countdown" ? Math.max(0, match.countdownEndsAt.getTime() - nowMs) : 0;
  const remainingActiveMs =
    status === "countdown"
      ? rules.durationSeconds * 1_000
      : status === "active"
        ? Math.max(0, match.endsAt.getTime() - nowMs)
        : 0;

  return {
    id: match.id,
    roomId: match.roomId,
    roomCode,
    mode,
    status,
    version: match.version,
    rules,
    serverNow: now.toISOString(),
    startedAt: match.startedAt.toISOString(),
    countdownEndsAt: match.countdownEndsAt.toISOString(),
    endsAt: match.endsAt.toISOString(),
    finalizationGraceEndsAt: match.finalizationGraceEndsAt.toISOString(),
    finalizingAt: match.finalizingAt ? match.finalizingAt.toISOString() : null,
    endedAt: match.endedAt ? match.endedAt.toISOString() : null,
    endReason: match.endReason ?? null,
    remainingCountdownMs,
    remainingActiveMs,
    pendingGradingCount,
    participants,
    problems,
    standings: standingsResult.snapshot,
    viewer: {
      userId: viewerUserId,
      isHost: viewerParticipant?.isHost ?? false,
      status: viewerParticipant?.status ?? "forfeited",
      canSubmit:
        status === "active" &&
        nowMs < match.endsAt.getTime() &&
        viewerParticipant?.status === "active",
    },
  };
}

export type StartCompetitiveMatchResult =
  | { status: "started"; match: MatchSnapshot }
  | { status: "invalid"; error: string }
  | { status: "execution_unavailable"; message: string }
  | { status: "not_found" }
  | { status: "not_member" }
  | { status: "kicked" }
  | { status: "closed" }
  | { status: "forbidden" }
  | { status: "not_waiting" }
  | { status: "mode_not_supported"; mode: string }
  | { status: "not_enough_players"; minPlayers: number }
  | { status: "too_many_players"; maxPlayers: number }
  | { status: "players_not_ready" }
  | { status: "match_already_active"; activeMatchId: string }
  | {
      status: "insufficient_problems";
      missingDifficulty: ProblemDifficulty;
      requiredCount: number;
      availableCount: number;
    };

/**
 * Transactionally initializes a competitive match from a ready waiting room:
 * - Fails closed unless genuine isolated execution is available (mock never allowed).
 * - Locks the Room row to serialize concurrent starts and prevent duplicate matches.
 * - Creates immutable Match, MatchParticipant, and MatchProblem revision snapshots.
 * - Synchronizes Room state and emits transactional PostgreSQL NOTIFY events.
 */
export async function startCompetitiveMatch(
  prisma: PrismaClient,
  hostUserId: string,
  input: unknown,
  options: MatchServiceOptions = {},
): Promise<StartCompetitiveMatchResult> {
  const parsed = startMatchSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid", error: parsed.error.issues[0].message };
  }

  const availability = resolveCompetitiveExecutionAvailability(options.env ?? process.env);
  if (!availability.enabled) {
    return { status: "execution_unavailable", message: availability.message };
  }

  const lookup = await prisma.room.findUnique({
    where: { code: parsed.data.roomCode },
    select: { id: true },
  });
  if (!lookup) return { status: "not_found" };

  try {
    return await prisma.$transaction(
      async (tx) => {
        await lockRoomRow(tx, lookup.id);
        const now = await resolveAuthoritativeTxNow(tx, options);
        const room = await tx.room.findUnique({ where: { id: lookup.id } });
        if (!room) return { status: "not_found" as const };

        if (isRoomExpired(room, now)) {
          await syncRoomMatchOnCloseInTx(tx, room.id, room.code, now, "room_expired");
          await tx.roomMember.updateMany({
            where: { roomId: room.id, status: "active" },
            data: { status: "left", isReady: false },
          });
          const closed = await tx.room.update({
            where: { id: room.id },
            data: { status: "closed", closedAt: now, version: { increment: 1 } },
          });
          await emitRoomNotification(
            tx,
            { roomCode: closed.code, version: closed.version, type: "room_expired" },
            now,
          );
          return { status: "closed" as const };
        }

        const membership = await tx.roomMember.findUnique({
          where: { roomId_userId: { roomId: room.id, userId: hostUserId } },
          select: { status: true },
        });
        if (membership?.status === "kicked") return { status: "kicked" as const };
        if (!membership) return { status: "not_member" as const };
        if (room.status === "closed") return { status: "closed" as const };
        if (membership.status !== "active") return { status: "not_member" as const };
        if (room.hostUserId !== hostUserId) return { status: "forbidden" as const };
        if (!isCompetitiveModeSupported(room.mode)) {
          return { status: "mode_not_supported" as const, mode: room.mode };
        }

        // Reconcile any existing non-terminal match for this room before evaluating start eligibility.
        const existingActive = await tx.match.findFirst({
          where: {
            roomId: room.id,
            status: { in: [...NON_TERMINAL_MATCH_STATUSES] },
          },
          select: { id: true },
        });
        if (existingActive) {
          const reconciled = await reconcileMatchLifecycleInTx(tx, existingActive.id, now);
          if (reconciled && !isTerminalMatchStatus(reconciled.match.status as MatchStatus)) {
            return {
              status: "match_already_active" as const,
              activeMatchId: reconciled.match.id,
            };
          }
        }

        if (room.status !== "waiting") return { status: "not_waiting" as const };

        const rules = resolveMatchRules(room.mode, options.rulesOverrides);
        const activeMembers = await tx.roomMember.findMany({
          where: { roomId: room.id, status: "active" },
          orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
          select: { userId: true, isReady: true, joinedAt: true },
        });

        if (activeMembers.length < rules.minPlayers) {
          return { status: "not_enough_players" as const, minPlayers: rules.minPlayers };
        }
        if (activeMembers.length > rules.maxPlayers) {
          return { status: "too_many_players" as const, maxPlayers: rules.maxPlayers };
        }

        const startGate = evaluateRoomStart(
          { status: room.status, mode: room.mode, hostUserId: room.hostUserId },
          activeMembers,
        );
        if (!startGate.canStart) {
          if (startGate.startBlocker === "not_enough_players") {
            return { status: "not_enough_players" as const, minPlayers: startGate.minPlayers };
          }
          return { status: "players_not_ready" as const };
        }

        // Fair problem selection from published problems with non-null active revisions.
        const publishedProblems = await tx.problem.findMany({
          where: {
            isPublished: true,
            activeRevisionId: { not: null },
            difficulty: { in: [...new Set(rules.problemSlots)] },
          },
          select: {
            id: true,
            slug: true,
            difficulty: true,
            activeRevisionId: true,
            supportedLanguages: true,
          },
        });

        const candidates = publishedProblems
          .filter((p): p is typeof p & { activeRevisionId: string } => Boolean(p.activeRevisionId))
          .map((p) => ({
            id: p.id,
            slug: p.slug,
            difficulty: p.difficulty as ProblemDifficulty,
            activeRevisionId: p.activeRevisionId,
            supportedLanguages: p.supportedLanguages.filter((lang): lang is ExecutionLanguage =>
              (EXECUTION_LANGUAGES as readonly string[]).includes(lang),
            ),
          }));

        const selection = selectProblemsForMatch(candidates, rules, options.randomIndex);
        if (!selection.ok) {
          return {
            status: "insufficient_problems" as const,
            missingDifficulty: selection.missingDifficulty,
            requiredCount: selection.requiredCountForDifficulty,
            availableCount: selection.availableCountForDifficulty,
          };
        }

        const timeline = computeMatchTimeline(now, rules);
        const roomExpiryMs = Math.max(
          now.getTime() + STAGED_ROOM_TTL_MS,
          timeline.finalizationGraceEndsAt.getTime() + POST_MATCH_ROOM_TTL_BUFFER_MS,
        );

        const createdMatch = await tx.match.create({
          data: {
            roomId: room.id,
            mode: room.mode,
            status: "countdown",
            version: 1,
            rulesSnapshot: rules as unknown as Prisma.InputJsonValue,
            startedAt: timeline.startedAt,
            countdownEndsAt: timeline.countdownEndsAt,
            endsAt: timeline.endsAt,
            finalizationGraceEndsAt: timeline.finalizationGraceEndsAt,
          },
        });

        // Immutable roster snapshot ordered deterministically: host first, then join order.
        const orderedMembers = [...activeMembers].sort(
          (a, b) => Number(b.userId === room.hostUserId) - Number(a.userId === room.hostUserId),
        );

        await tx.matchParticipant.createMany({
          data: orderedMembers.map((member, index) => ({
            matchId: createdMatch.id,
            userId: member.userId,
            isHost: member.userId === room.hostUserId,
            joinedOrder: index,
            status: "active",
            joinedAt: now,
          })),
        });

        await tx.matchProblem.createMany({
          data: selection.selected.map((slot) => ({
            matchId: createdMatch.id,
            slotIndex: slot.slotIndex,
            label: slot.label,
            difficulty: slot.difficulty,
            problemId: slot.problemId,
            problemRevisionId: slot.problemRevisionId,
          })),
        });

        const updatedRoom = await tx.room.update({
          where: { id: room.id },
          data: {
            status: "in_progress",
            startedAt: now,
            expiresAt: new Date(roomExpiryMs),
            version: { increment: 1 },
          },
        });

        await emitRoomNotification(
          tx,
          {
            roomCode: updatedRoom.code,
            version: updatedRoom.version,
            type: "match_started",
            actorUserId: hostUserId,
          },
          now,
        );

        await emitMatchNotification(
          tx,
          {
            matchId: createdMatch.id,
            roomCode: updatedRoom.code,
            version: createdMatch.version,
            status: "countdown",
            type: "match_created",
          },
          now,
        );

        const snapshot = await buildMatchSnapshot(
          tx,
          createdMatch,
          updatedRoom.code,
          hostUserId,
          0,
          now,
        );
        return { status: "started" as const, match: snapshot };
      },
      { isolationLevel: "ReadCommitted" },
    );
  } catch (error) {
    // Partial unique index safety net under concurrent starts.
    if (isUniqueConstraintError(error)) {
      const existing = await prisma.match.findFirst({
        where: {
          roomId: lookup.id,
          status: { in: [...NON_TERMINAL_MATCH_STATUSES] },
        },
        select: { id: true },
      });
      if (existing) {
        return { status: "match_already_active", activeMatchId: existing.id };
      }
    }
    throw error;
  }
}

export type GetMatchSnapshotResult =
  | { status: "ok"; match: MatchSnapshot }
  | { status: "invalid"; error: string }
  | { status: "not_found" }
  | { status: "forbidden" };

/**
 * Returns an authorized match snapshot for an immutable match participant.
 * Reconciles persisted server timestamps transactionally whenever a lifecycle
 * transition is due so refreshes, disconnects, and restarts stay consistent.
 */
export async function getAuthorizedMatchSnapshot(
  prisma: PrismaClient,
  userId: string,
  rawMatchId: string,
  options: { now?: () => Date } = {},
): Promise<GetMatchSnapshotResult> {
  const parsed = matchIdSchema.safeParse(rawMatchId);
  if (!parsed.success) {
    return { status: "invalid", error: parsed.error.issues[0].message };
  }

  const now = resolveNow(options);
  const meta = await prisma.match.findUnique({
    where: { id: parsed.data },
    select: {
      id: true,
      status: true,
      countdownEndsAt: true,
      endsAt: true,
      finalizationGraceEndsAt: true,
      room: { select: { code: true } },
      participants: {
        where: { userId },
        select: { id: true },
      },
    },
  });

  if (!meta) return { status: "not_found" };
  if (meta.participants.length === 0) return { status: "forbidden" };

  const currentStatus = meta.status as MatchStatus;
  const needsReconcile =
    !isTerminalMatchStatus(currentStatus) &&
    (currentStatus === "finalizing" ||
      now.getTime() >= meta.countdownEndsAt.getTime() ||
      now.getTime() >= meta.endsAt.getTime());

  if (needsReconcile) {
    const result = await prisma.$transaction(
      async (tx) => {
        await lockMatchRow(tx, meta.id);
        const txNow = await resolveAuthoritativeTxNow(tx, options);
        const reconciled = await reconcileMatchLifecycleInTx(tx, meta.id, txNow);
        if (!reconciled) return null;
        return buildMatchSnapshot(
          tx,
          reconciled.match,
          reconciled.roomCode,
          userId,
          reconciled.pendingGradingCount,
          txNow,
        );
      },
      { isolationLevel: "ReadCommitted" },
    );
    if (!result) return { status: "not_found" };
    return { status: "ok", match: result };
  }

  const fullMatch = await prisma.match.findUnique({ where: { id: meta.id } });
  if (!fullMatch) return { status: "not_found" };

  const pendingGradingCount =
    currentStatus === "active"
      ? await countPendingPreDeadlineSubmissions(prisma, fullMatch.id, fullMatch.endsAt)
      : 0;

  return {
    status: "ok",
    match: await buildMatchSnapshot(
      prisma,
      fullMatch,
      meta.room.code,
      userId,
      pendingGradingCount,
      now,
    ),
  };
}

export type GetMatchStandingsResult =
  | { status: "ok"; standings: MatchStandingsSnapshot }
  | { status: "invalid"; error: string }
  | { status: "not_found" }
  | { status: "forbidden" };

/**
 * Returns authorized live or immutable final standings for an immutable match participant.
 * Never exposes opponent source code, drafts, hidden tests, or private execution details.
 */
export async function getAuthorizedMatchStandings(
  prisma: PrismaClient,
  userId: string,
  rawMatchId: string,
  options: { now?: () => Date } = {},
): Promise<GetMatchStandingsResult> {
  const result = await getAuthorizedMatchSnapshot(prisma, userId, rawMatchId, options);
  if (result.status !== "ok") return result;
  return { status: "ok", standings: result.match.standings };
}

export type CancelMatchResult =
  | { status: "cancelled"; match: MatchSnapshot }
  | { status: "invalid"; error: string }
  | { status: "not_found" }
  | { status: "forbidden" }
  | { status: "cannot_cancel_after_start"; currentStatus: MatchStatus }
  | { status: "already_ended"; currentStatus: MatchStatus };

/**
 * Host-only validated cancellation during pre-match `countdown`.
 * Once play is `active` or `finalizing`, host unilateral cancellation is blocked
 * to prevent losing-host abort abuse; exiting players must leave/forfeit explicitly.
 */
export async function cancelCompetitiveMatch(
  prisma: PrismaClient,
  userId: string,
  rawMatchId: string,
  options: { now?: () => Date; endReason?: string } = {},
): Promise<CancelMatchResult> {
  const parsed = matchIdSchema.safeParse(rawMatchId);
  if (!parsed.success) {
    return { status: "invalid", error: parsed.error.issues[0].message };
  }

  const lookup = await prisma.match.findUnique({
    where: { id: parsed.data },
    select: { id: true, roomId: true },
  });
  if (!lookup) return { status: "not_found" };

  return prisma.$transaction(
    async (tx) => {
      // Lock order: Room first, then Match (matches startCompetitiveMatch & rooms/service.ts).
      // Sample clock_timestamp() strictly AFTER both locks are held.
      await lockRoomRow(tx, lookup.roomId);
      await lockMatchRow(tx, lookup.id);
      const now = await resolveAuthoritativeTxNow(tx, options);
      const reconciled = await reconcileMatchLifecycleInTx(tx, lookup.id, now);
      if (!reconciled) return { status: "not_found" as const };

      const participant = await tx.matchParticipant.findUnique({
        where: { matchId_userId: { matchId: lookup.id, userId } },
        select: { isHost: true },
      });
      if (!participant || !participant.isHost) {
        return { status: "forbidden" as const };
      }

      const currentStatus = reconciled.match.status as MatchStatus;
      if (isTerminalMatchStatus(currentStatus)) {
        return { status: "already_ended" as const, currentStatus };
      }
      if (currentStatus !== "countdown" || !canTransitionMatchStatus(currentStatus, "cancelled")) {
        return { status: "cannot_cancel_after_start" as const, currentStatus };
      }

      const cancelled = await tx.match.update({
        where: { id: lookup.id },
        data: {
          status: "cancelled",
          endedAt: now,
          endReason: options.endReason ?? "host_cancelled",
          version: { increment: 1 },
        },
      });

      await emitMatchNotification(
        tx,
        {
          matchId: cancelled.id,
          roomCode: reconciled.roomCode,
          version: cancelled.version,
          status: "cancelled",
          type: "match_cancelled",
        },
        now,
      );

      // Release in-progress room back to waiting lobby so players are never trapped.
      const room = await tx.room.findUnique({ where: { id: lookup.roomId } });
      if (room && room.status === "in_progress") {
        await tx.roomMember.updateMany({
          where: { roomId: room.id, status: "active" },
          data: { isReady: false },
        });
        const updatedRoom = await tx.room.update({
          where: { id: room.id },
          data: {
            status: "waiting",
            startedAt: null,
            expiresAt: new Date(now.getTime() + WAITING_ROOM_TTL_MS),
            version: { increment: 1 },
          },
        });
        await emitRoomNotification(
          tx,
          {
            roomCode: updatedRoom.code,
            version: updatedRoom.version,
            type: "returned_to_lobby",
            actorUserId: userId,
          },
          now,
        );
      }

      return {
        status: "cancelled" as const,
        match: await buildMatchSnapshot(tx, cancelled, reconciled.roomCode, userId, 0, now),
      };
    },
    { isolationLevel: "ReadCommitted" },
  );
}

/**
 * Server-only transition to `failed` when an unrecoverable system fault prevents match continuation.
 */
export async function failCompetitiveMatch(
  prisma: PrismaClient,
  matchId: string,
  reason: string,
  options: { now?: () => Date } = {},
): Promise<{ status: "failed" } | { status: "not_found" } | { status: "already_ended" }> {
  const lookup = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true, roomId: true },
  });
  if (!lookup) return { status: "not_found" };

  return prisma.$transaction(
    async (tx) => {
      await lockRoomRow(tx, lookup.roomId);
      await lockMatchRow(tx, lookup.id);
      const now = await resolveAuthoritativeTxNow(tx, options);
      const reconciled = await reconcileMatchLifecycleInTx(tx, lookup.id, now);
      if (!reconciled) return { status: "not_found" as const };

      const currentStatus = reconciled.match.status as MatchStatus;
      if (
        isTerminalMatchStatus(currentStatus) ||
        !canTransitionMatchStatus(currentStatus, "failed")
      ) {
        return { status: "already_ended" as const };
      }

      const sanitizedReason = reason.trim().slice(0, 128) || "system_failure";
      const failed = await tx.match.update({
        where: { id: lookup.id },
        data: {
          status: "failed",
          endedAt: now,
          endReason: sanitizedReason,
          version: { increment: 1 },
        },
      });

      await emitMatchNotification(
        tx,
        {
          matchId: failed.id,
          roomCode: reconciled.roomCode,
          version: failed.version,
          status: "failed",
          type: "match_failed",
        },
        now,
      );

      const room = await tx.room.findUnique({ where: { id: lookup.roomId } });
      if (room && room.status === "in_progress") {
        await tx.roomMember.updateMany({
          where: { roomId: room.id, status: "active" },
          data: { isReady: false },
        });
        const updatedRoom = await tx.room.update({
          where: { id: room.id },
          data: {
            status: "waiting",
            startedAt: null,
            expiresAt: new Date(now.getTime() + WAITING_ROOM_TTL_MS),
            version: { increment: 1 },
          },
        });
        await emitRoomNotification(
          tx,
          {
            roomCode: updatedRoom.code,
            version: updatedRoom.version,
            type: "returned_to_lobby",
          },
          now,
        );
      }

      return { status: "failed" as const };
    },
    { isolationLevel: "ReadCommitted" },
  );
}

export type CompetitiveSubmissionAuthzResult =
  | {
      allowed: true;
      matchId: string;
      problemId: string;
      problemSlug: string;
      problemTitle: string;
      problemRevisionId: string;
      problemVersion: number;
      baseTimeLimitMs: number;
      baseMemoryLimitKb: number;
      matchEndsAt: Date;
      authoritativeNow: Date;
    }
  | {
      allowed: false;
      reason:
        | "match_not_found"
        | "match_forbidden"
        | "match_not_active"
        | "match_deadline_passed"
        | "match_ended"
        | "problem_not_in_match"
        | "unsupported_language";
      supportedLanguages?: ExecutionLanguage[];
      message: string;
    };

/**
 * Authorizes a competitive submission inside the submission creation transaction:
 * - Acquires the match row lock BEFORE reading the authoritative UTC clock so
 *   queued requests cannot backdate `createdAt` past `endsAt`.
 * - Reconciles persisted match timestamps against authoritative server `now`.
 * - Verifies caller is an active (non-forfeited) immutable MatchParticipant.
 * - Rejects submissions during `countdown`, at/after `endsAt`, during `finalizing`, or after terminal states.
 * - Pins the submission to the match's immutable `MatchProblem.problemRevisionId`.
 * - Enforces language compatibility against both match rules and problem capabilities.
 */
export async function authorizeCompetitiveSubmissionInTx(
  tx: MatchTxClient,
  params: {
    userId: string;
    matchId: string;
    problemSlug: string;
    language: ExecutionLanguage;
    now?: () => Date;
  },
): Promise<CompetitiveSubmissionAuthzResult> {
  await lockMatchRow(tx, params.matchId);
  const authoritativeNow = await resolveAuthoritativeTxNow(tx, { now: params.now });
  const reconciled = await reconcileMatchLifecycleInTx(tx, params.matchId, authoritativeNow);
  if (!reconciled) {
    return {
      allowed: false,
      reason: "match_not_found",
      message: "Match not found.",
    };
  }

  const { match } = reconciled;
  const participant = await tx.matchParticipant.findUnique({
    where: { matchId_userId: { matchId: match.id, userId: params.userId } },
    select: { status: true },
  });
  if (!participant || participant.status !== "active") {
    return {
      allowed: false,
      reason: "match_forbidden",
      message: "You are not an active participant in this match.",
    };
  }

  const status = match.status as MatchStatus;
  if (status === "countdown") {
    return {
      allowed: false,
      reason: "match_not_active",
      message: "Match countdown is still in progress.",
    };
  }
  if (status === "finalizing" || authoritativeNow.getTime() >= match.endsAt.getTime()) {
    return {
      allowed: false,
      reason: "match_deadline_passed",
      message: "The match submission deadline has passed.",
    };
  }
  if (isTerminalMatchStatus(status)) {
    return {
      allowed: false,
      reason: "match_ended",
      message: "This match has already ended.",
    };
  }

  const mode = (
    isCompetitiveModeSupported(match.mode) ? match.mode : "rush"
  ) as CompetitiveGameMode;
  const rules = parseRulesSnapshot(match.rulesSnapshot, mode);

  const matchProblem = await tx.matchProblem.findFirst({
    where: {
      matchId: match.id,
      problem: { slug: params.problemSlug },
    },
    select: {
      problemId: true,
      problemRevisionId: true,
      problem: {
        select: {
          slug: true,
          title: true,
          supportedLanguages: true,
        },
      },
      problemRevision: {
        select: {
          version: true,
          baseTimeLimitMs: true,
          baseMemoryLimitKb: true,
        },
      },
    },
  });

  if (!matchProblem) {
    return {
      allowed: false,
      reason: "problem_not_in_match",
      message: "This problem is not assigned to the current match.",
    };
  }

  const problemLangs = matchProblem.problem.supportedLanguages.filter(
    (lang): lang is ExecutionLanguage => (EXECUTION_LANGUAGES as readonly string[]).includes(lang),
  );
  const allowedLanguages = problemLangs.filter((lang) => rules.allowedLanguages.includes(lang));
  if (
    !allowedLanguages.includes(params.language) ||
    !isProblemLanguageCompatible(problemLangs, {
      allowedLanguages: rules.allowedLanguages,
      requiredProblemLanguages: [],
    })
  ) {
    return {
      allowed: false,
      reason: "unsupported_language",
      supportedLanguages: allowedLanguages,
      message: "Selected language is not permitted for this match problem.",
    };
  }

  return {
    allowed: true,
    matchId: match.id,
    problemId: matchProblem.problemId,
    problemSlug: matchProblem.problem.slug,
    problemTitle: matchProblem.problem.title,
    problemRevisionId: matchProblem.problemRevisionId,
    problemVersion: matchProblem.problemRevision.version,
    baseTimeLimitMs: matchProblem.problemRevision.baseTimeLimitMs,
    baseMemoryLimitKb: matchProblem.problemRevision.baseMemoryLimitKb,
    matchEndsAt: match.endsAt,
    authoritativeNow,
  };
}

/**
 * Room-lifecycle synchronization helpers (called inside room transactions holding the Room row lock).
 * Guarantees Room and Match never enter conflicting states.
 */
export async function getActiveNonTerminalMatchInTx(
  tx: MatchTxClient,
  roomId: string,
  now: Date,
): Promise<{ id: string; status: MatchStatus; finalizationGraceEndsAt: Date } | null> {
  const existing = await tx.match.findFirst({
    where: {
      roomId,
      status: { in: [...NON_TERMINAL_MATCH_STATUSES] },
    },
    select: { id: true },
  });
  if (!existing) return null;
  const reconciled = await reconcileMatchLifecycleInTx(tx, existing.id, now);
  if (!reconciled || isTerminalMatchStatus(reconciled.match.status as MatchStatus)) {
    return null;
  }
  return {
    id: reconciled.match.id,
    status: reconciled.match.status as MatchStatus,
    finalizationGraceEndsAt: reconciled.match.finalizationGraceEndsAt,
  };
}

export async function hasActiveNonTerminalMatchInTx(
  tx: MatchTxClient,
  roomId: string,
  now: Date,
): Promise<boolean> {
  return Boolean(await getActiveNonTerminalMatchInTx(tx, roomId, now));
}

export async function syncRoomMatchOnCloseInTx(
  tx: MatchTxClient,
  roomId: string,
  roomCode: string,
  now: Date,
  reason: "room_closed" | "room_expired",
): Promise<void> {
  const active = await tx.match.findFirst({
    where: {
      roomId,
      status: { in: [...NON_TERMINAL_MATCH_STATUSES] },
    },
    select: { id: true },
  });
  if (!active) return;

  const reconciled = await reconcileMatchLifecycleInTx(tx, active.id, now);
  if (!reconciled || isTerminalMatchStatus(reconciled.match.status as MatchStatus)) return;
  if (!canTransitionMatchStatus(reconciled.match.status as MatchStatus, "cancelled")) return;

  const cancelled = await tx.match.update({
    where: { id: active.id },
    data: {
      status: "cancelled",
      endedAt: now,
      endReason: reason,
      version: { increment: 1 },
    },
  });

  await emitMatchNotification(
    tx,
    {
      matchId: cancelled.id,
      roomCode,
      version: cancelled.version,
      status: "cancelled",
      type: "match_cancelled",
    },
    now,
  );
}

export async function syncRoomMatchOnLeaveInTx(
  tx: MatchTxClient,
  roomId: string,
  roomCode: string,
  leavingUserId: string,
  now: Date,
): Promise<{ matchCancelled: boolean; matchStillNonTerminal: boolean }> {
  const active = await tx.match.findFirst({
    where: {
      roomId,
      status: { in: [...NON_TERMINAL_MATCH_STATUSES] },
    },
    select: { id: true },
  });
  if (!active) return { matchCancelled: false, matchStillNonTerminal: false };

  const reconciled = await reconcileMatchLifecycleInTx(tx, active.id, now);
  if (!reconciled || isTerminalMatchStatus(reconciled.match.status as MatchStatus)) {
    return { matchCancelled: false, matchStillNonTerminal: false };
  }

  const currentStatus = reconciled.match.status as MatchStatus;
  // Once play has ended (`finalizing`), leaving the room must not retroactively forfeit
  // the participant or cancel pending pre-deadline grading.
  if (currentStatus === "finalizing") {
    return { matchCancelled: false, matchStillNonTerminal: true };
  }

  const participant = await tx.matchParticipant.findUnique({
    where: { matchId_userId: { matchId: active.id, userId: leavingUserId } },
    select: { status: true },
  });
  if (!participant || participant.status !== "active") {
    return { matchCancelled: false, matchStillNonTerminal: true };
  }

  await tx.matchParticipant.update({
    where: { matchId_userId: { matchId: active.id, userId: leavingUserId } },
    data: { status: "forfeited", leftAt: now },
  });

  const mode = (
    isCompetitiveModeSupported(reconciled.match.mode) ? reconciled.match.mode : "rush"
  ) as CompetitiveGameMode;
  const rules = parseRulesSnapshot(reconciled.match.rulesSnapshot, mode);

  const remainingParticipants = await tx.matchParticipant.count({
    where: { matchId: active.id, status: "active" },
  });

  // During `countdown`, play has not started: dropping below minPlayers cancels cleanly.
  if (currentStatus === "countdown" && remainingParticipants < rules.minPlayers) {
    const cancelled = await tx.match.update({
      where: { id: active.id },
      data: {
        status: "cancelled",
        endedAt: now,
        endReason: "insufficient_participants",
        version: { increment: 1 },
      },
    });
    await emitMatchNotification(
      tx,
      {
        matchId: cancelled.id,
        roomCode,
        version: cancelled.version,
        status: "cancelled",
        type: "match_cancelled",
      },
      now,
    );
    return { matchCancelled: true, matchStillNonTerminal: false };
  }

  // During `active`: leaving explicitly forfeits. If only 1 player remains (< minPlayers),
  // finish the match via `opponent_forfeited` (never `cancelled`) so a losing opponent
  // cannot erase the remaining player's match. Cancel only if 0 active players remain.
  if (currentStatus === "active" && remainingParticipants < rules.minPlayers) {
    if (remainingParticipants === 0) {
      const cancelled = await tx.match.update({
        where: { id: active.id },
        data: {
          status: "cancelled",
          endedAt: now,
          endReason: "all_participants_forfeited",
          version: { increment: 1 },
        },
      });
      await emitMatchNotification(
        tx,
        {
          matchId: cancelled.id,
          roomCode,
          version: cancelled.version,
          status: "cancelled",
          type: "match_cancelled",
        },
        now,
      );
      return { matchCancelled: true, matchStillNonTerminal: false };
    }

    const pendingGrading = await countPendingPreDeadlineSubmissions(
      tx,
      active.id,
      reconciled.match.endsAt,
    );
    if (pendingGrading > 0) {
      const finalizing = await tx.match.update({
        where: { id: active.id },
        data: {
          status: "finalizing",
          finalizingAt: reconciled.match.finalizingAt ?? now,
          endReason: "opponent_forfeited",
          version: { increment: 1 },
        },
      });
      await emitMatchNotification(
        tx,
        {
          matchId: finalizing.id,
          roomCode,
          version: finalizing.version,
          status: "finalizing",
          type: "match_finalizing",
        },
        now,
      );
      return { matchCancelled: false, matchStillNonTerminal: true };
    }

    const finalComputed = await resolveMatchStandings(tx, reconciled.match, now);
    const completed = await tx.match.update({
      where: { id: active.id },
      data: {
        status: "completed",
        finalizingAt: reconciled.match.finalizingAt ?? now,
        endedAt: now,
        endReason: "opponent_forfeited",
        finalStandings: finalComputed.persisted as unknown as Prisma.InputJsonValue,
        version: { increment: 1 },
      },
    });
    await emitMatchNotification(
      tx,
      {
        matchId: completed.id,
        roomCode,
        version: completed.version,
        status: "completed",
        type: "match_completed",
      },
      now,
    );
    return { matchCancelled: false, matchStillNonTerminal: false };
  }

  // In 3+ player matches, forfeiting an unsolved player can leave all remaining active
  // participants with every assigned problem solved -> trigger early completion cleanly!
  if (currentStatus === "active") {
    const liveStandings = await resolveMatchStandings(tx, reconciled.match, now);
    if (liveStandings.allRemainingParticipantsSolvedAll) {
      const pendingGrading = await countPendingPreDeadlineSubmissions(
        tx,
        active.id,
        reconciled.match.endsAt,
      );
      if (pendingGrading > 0) {
        const finalizing = await tx.match.update({
          where: { id: active.id },
          data: {
            status: "finalizing",
            finalizingAt: reconciled.match.finalizingAt ?? now,
            endReason: "all_solved",
            version: { increment: 1 },
          },
        });
        await emitMatchNotification(
          tx,
          {
            matchId: finalizing.id,
            roomCode,
            version: finalizing.version,
            status: "finalizing",
            type: "match_finalizing",
          },
          now,
        );
        return { matchCancelled: false, matchStillNonTerminal: true };
      }

      const completed = await tx.match.update({
        where: { id: active.id },
        data: {
          status: "completed",
          finalizingAt: reconciled.match.finalizingAt ?? now,
          endedAt: now,
          endReason: "all_solved",
          finalStandings: liveStandings.persisted as unknown as Prisma.InputJsonValue,
          version: { increment: 1 },
        },
      });
      await emitMatchNotification(
        tx,
        {
          matchId: completed.id,
          roomCode,
          version: completed.version,
          status: "completed",
          type: "match_completed",
        },
        now,
      );
      return { matchCancelled: false, matchStillNonTerminal: false };
    }
  }

  const updated = await tx.match.update({
    where: { id: active.id },
    data: { version: { increment: 1 } },
  });
  await emitMatchNotification(
    tx,
    {
      matchId: updated.id,
      roomCode,
      version: updated.version,
      status: updated.status as MatchStatus,
      type: "participant_forfeited",
    },
    now,
  );
  return { matchCancelled: false, matchStillNonTerminal: true };
}
