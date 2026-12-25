import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (specifier === "@outcode/realtime-contracts/scoring") {
      return nextResolve(
        new URL("../../../packages/realtime-contracts/src/scoring.ts", import.meta.url).href,
        context,
      );
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

import {
  CODE_RUSH_SCORING_DEFAULTS,
  computeCodeRushStandings,
  isGenuineCompetitiveEvaluationConfig,
  resolveMatchScoringRules,
} from "../../../packages/realtime-contracts/src/scoring.ts";

const { deriveReconciledMatchStatus, resolveMatchRules } = await import("../src/config/matches.ts");

const MATCH_ID = "11111111-1111-4111-8111-111111111111";
const COUNTDOWN_END = new Date("2026-12-25T10:00:05.000Z");
const MATCH_END = new Date("2026-12-25T10:15:05.000Z");
const COMPUTED_AT = new Date("2026-12-25T10:10:00.000Z");

const GENUINE_CONFIG = { engineMode: "piston", isSimulated: false };

const PROBLEMS = [
  {
    slotIndex: 0,
    label: "A",
    difficulty: "easy",
    problemId: "prob-a",
    problemRevisionId: "rev-a",
  },
  {
    slotIndex: 1,
    label: "B",
    difficulty: "medium",
    problemId: "prob-b",
    problemRevisionId: "rev-b",
  },
  {
    slotIndex: 2,
    label: "C",
    difficulty: "hard",
    problemId: "prob-c",
    problemRevisionId: "rev-c",
  },
];

const PARTICIPANTS = [
  {
    userId: "u-alice",
    username: "alice",
    displayName: "Alice",
    avatar: "robot",
    hasCustomAvatar: false,
    isHost: true,
    joinedOrder: 0,
    status: "active",
  },
  {
    userId: "u-bob",
    username: "bob",
    displayName: "Bob",
    avatar: "fox",
    hasCustomAvatar: false,
    isHost: false,
    joinedOrder: 1,
    status: "active",
  },
  {
    userId: "u-carol",
    username: "carol",
    displayName: "Carol",
    avatar: "initials",
    hasCustomAvatar: false,
    isHost: false,
    joinedOrder: 2,
    status: "active",
  },
];

function atSec(offsetSeconds) {
  return new Date(COUNTDOWN_END.getTime() + offsetSeconds * 1_000);
}

test("Code Rush default rules award 100/200/300 (max 600), +60s penalty before first accept, and 0 penalty for unsolved problems", () => {
  const rules = resolveMatchScoringRules({});
  assert.deepEqual(rules, CODE_RUSH_SCORING_DEFAULTS);

  const result = computeCodeRushStandings({
    matchId: MATCH_ID,
    countdownEndsAt: COUNTDOWN_END,
    endsAt: MATCH_END,
    scoringRules: rules,
    participants: PARTICIPANTS,
    problems: PROBLEMS,
    computedAt: COMPUTED_AT,
    submissions: [
      // Alice: 2 failed attempts on A then accept at 120s -> 100 pts, 120 + 2*60 = 240s penalty
      {
        id: "s1",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "wrong_answer",
        createdAt: atSec(30),
        evaluationConfig: GENUINE_CONFIG,
      },
      {
        id: "s2",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "time_limit_exceeded",
        createdAt: atSec(60),
        evaluationConfig: GENUINE_CONFIG,
      },
      {
        id: "s3",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(120),
        evaluationConfig: GENUINE_CONFIG,
      },
      // Alice: 1 failed attempt on B (unsolved) -> 0 pts, 0 penalty, does NOT deduct from 100 pts!
      {
        id: "s4",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-b",
        problemRevisionId: "rev-b",
        kind: "submit",
        status: "completed",
        verdict: "runtime_error",
        createdAt: atSec(150),
        evaluationConfig: GENUINE_CONFIG,
      },
      // Bob: solves C (hard, 300 pts) at 300s with 0 wrong -> 300 pts, 300s penalty
      {
        id: "s5",
        userId: "u-bob",
        matchId: MATCH_ID,
        problemId: "prob-c",
        problemRevisionId: "rev-c",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(300),
        evaluationConfig: GENUINE_CONFIG,
      },
    ],
  });

  assert.equal(result.maxPossibleScore, 600);
  assert.equal(result.allRemainingParticipantsSolvedAll, false);

  assert.deepEqual(
    result.entries.map((e) => ({
      rank: e.rank,
      userId: e.userId,
      score: e.totalScore,
      penalty: e.totalPenaltySeconds,
      solvedSlots: e.solvedSlots,
    })),
    [
      { rank: 1, userId: "u-bob", score: 300, penalty: 300, solvedSlots: ["C"] },
      { rank: 2, userId: "u-alice", score: 100, penalty: 240, solvedSlots: ["A"] },
      { rank: 3, userId: "u-carol", score: 0, penalty: 0, solvedSlots: [] },
    ],
  );
  // Alice's unsolved B keeps failedAttempts=1 for progress visibility, but penaltySeconds=0.
  const aliceB = result.entries[1].problemProgress[1];
  assert.equal(aliceB.solved, false);
  assert.equal(aliceB.failedAttempts, 1);
  assert.equal(aliceB.penaltySeconds, 0);
});

test("duplicate accepts award once, post-accept wrongs add 0 penalty, and out-of-order evaluation is deterministic", () => {
  const subsInOrder = [
    {
      id: "sub-1",
      userId: "u-alice",
      matchId: MATCH_ID,
      problemId: "prob-b",
      problemRevisionId: "rev-b",
      kind: "submit",
      status: "completed",
      verdict: "compilation_error",
      createdAt: atSec(45),
      evaluationConfig: GENUINE_CONFIG,
    },
    {
      id: "sub-2",
      userId: "u-alice",
      matchId: MATCH_ID,
      problemId: "prob-b",
      problemRevisionId: "rev-b",
      kind: "submit",
      status: "completed",
      verdict: "accepted",
      createdAt: atSec(100),
      evaluationConfig: GENUINE_CONFIG,
    },
    // Duplicate accept later -> ignored!
    {
      id: "sub-3",
      userId: "u-alice",
      matchId: MATCH_ID,
      problemId: "prob-b",
      problemRevisionId: "rev-b",
      kind: "submit",
      status: "completed",
      verdict: "accepted",
      createdAt: atSec(140),
      evaluationConfig: GENUINE_CONFIG,
    },
    // Wrong answer AFTER first accept -> ignored (0 extra penalty)!
    {
      id: "sub-4",
      userId: "u-alice",
      matchId: MATCH_ID,
      problemId: "prob-b",
      problemRevisionId: "rev-b",
      kind: "submit",
      status: "completed",
      verdict: "wrong_answer",
      createdAt: atSec(160),
      evaluationConfig: GENUINE_CONFIG,
    },
  ];

  const orderedRes = computeCodeRushStandings({
    matchId: MATCH_ID,
    countdownEndsAt: COUNTDOWN_END,
    endsAt: MATCH_END,
    scoringRules: CODE_RUSH_SCORING_DEFAULTS,
    participants: [PARTICIPANTS[0]],
    problems: PROBLEMS,
    submissions: subsInOrder,
    computedAt: COMPUTED_AT,
  });

  // Reverse / shuffled evaluation arrival order MUST produce identical results.
  const reversedRes = computeCodeRushStandings({
    matchId: MATCH_ID,
    countdownEndsAt: COUNTDOWN_END,
    endsAt: MATCH_END,
    scoringRules: CODE_RUSH_SCORING_DEFAULTS,
    participants: [PARTICIPANTS[0]],
    problems: PROBLEMS,
    submissions: [subsInOrder[3], subsInOrder[2], subsInOrder[1], subsInOrder[0]],
    computedAt: COMPUTED_AT,
  });

  assert.deepEqual(reversedRes.entries, orderedRes.entries);
  assert.equal(orderedRes.entries[0].totalScore, 200);
  assert.equal(orderedRes.entries[0].totalPenaltySeconds, 160); // 100s elapsed + 60s (1 prior fail)
  assert.equal(orderedRes.entries[0].problemProgress[1].failedAttempts, 1);
  assert.equal(orderedRes.entries[0].problemProgress[1].solvedAt, atSec(100).toISOString());
});

test("excludes Run Code, internal_error, failed/queued jobs, simulated/mock, practice, wrong revision, and out-of-window rows", () => {
  assert.equal(
    isGenuineCompetitiveEvaluationConfig({ engineMode: "piston", isSimulated: false }),
    true,
  );
  assert.equal(
    isGenuineCompetitiveEvaluationConfig({ engineMode: "mock", isSimulated: true }),
    false,
  );
  assert.equal(
    isGenuineCompetitiveEvaluationConfig({ engineMode: "mock", isSimulated: false }),
    false,
  );
  assert.equal(
    isGenuineCompetitiveEvaluationConfig({ engineMode: "piston", isSimulated: true }),
    false,
  );
  assert.equal(
    isGenuineCompetitiveEvaluationConfig({ engineMode: "disabled", isSimulated: false }),
    false,
  );
  assert.equal(isGenuineCompetitiveEvaluationConfig(null), false);

  const result = computeCodeRushStandings({
    matchId: MATCH_ID,
    countdownEndsAt: COUNTDOWN_END,
    endsAt: MATCH_END,
    scoringRules: CODE_RUSH_SCORING_DEFAULTS,
    participants: [PARTICIPANTS[0]],
    problems: PROBLEMS,
    computedAt: COMPUTED_AT,
    submissions: [
      // Run Code (accepted) -> excluded
      {
        id: "ex-1",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "run",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(10),
        evaluationConfig: GENUINE_CONFIG,
      },
      // Infrastructure failure (`internal_error`) before accept -> excluded from penalty!
      {
        id: "ex-2",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "internal_error",
        createdAt: atSec(20),
        evaluationConfig: GENUINE_CONFIG,
      },
      // Failed / cancelled / dead-lettered job (`status: "failed"`) -> excluded from penalty!
      {
        id: "ex-3",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "failed",
        verdict: "internal_error",
        createdAt: atSec(25),
        evaluationConfig: GENUINE_CONFIG,
      },
      // Simulated / mock accept on C -> excluded!
      {
        id: "ex-4",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-c",
        problemRevisionId: "rev-c",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(30),
        evaluationConfig: { engineMode: "mock", isSimulated: true },
      },
      // Practice submission (`matchId: null`) on B -> excluded!
      {
        id: "ex-5",
        userId: "u-alice",
        matchId: null,
        problemId: "prob-b",
        problemRevisionId: "rev-b",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(35),
        evaluationConfig: GENUINE_CONFIG,
      },
      // Mismatched problem revision on B -> excluded!
      {
        id: "ex-6",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-b",
        problemRevisionId: "rev-b-other",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(40),
        evaluationConfig: GENUINE_CONFIG,
      },
      // Post-deadline submission (`createdAt === endsAt`) on C -> excluded!
      {
        id: "ex-7",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-c",
        problemRevisionId: "rev-c",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: MATCH_END,
        evaluationConfig: GENUINE_CONFIG,
      },
      // Genuine accept on A at 50s -> ONLY this counts (100 pts, 50s penalty, 0 failed attempts!)
      {
        id: "ok-1",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(50),
        evaluationConfig: GENUINE_CONFIG,
      },
    ],
  });

  assert.equal(result.entries[0].totalScore, 100);
  assert.equal(result.entries[0].totalPenaltySeconds, 50);
  assert.deepEqual(result.entries[0].solvedSlots, ["A"]);
  assert.equal(result.entries[0].problemProgress[0].failedAttempts, 0);
});

test("identical competitive results share a rank, forfeited players rank below active players, and allRemainingParticipantsSolvedAll ignores forfeited players", () => {
  const fourPlayers = [
    ...PARTICIPANTS,
    {
      userId: "u-dave",
      username: "dave",
      displayName: "Dave",
      avatar: "robot",
      hasCustomAvatar: false,
      isHost: false,
      joinedOrder: 3,
      status: "forfeited",
    },
  ];

  // Alice and Bob tie at 300 pts (A+B) with identical 200s total penalty -> both Rank 1!
  // Carol has 100 pts (A) with 50s -> Rank 3!
  // Dave forfeited AFTER solving all 3 problems (600 pts) -> MUST still rank below Carol (Rank 4)!
  const tiedRes = computeCodeRushStandings({
    matchId: MATCH_ID,
    countdownEndsAt: COUNTDOWN_END,
    endsAt: MATCH_END,
    scoringRules: CODE_RUSH_SCORING_DEFAULTS,
    participants: fourPlayers,
    problems: PROBLEMS,
    computedAt: COMPUTED_AT,
    submissions: [
      {
        id: "a1",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(80),
        evaluationConfig: GENUINE_CONFIG,
      },
      {
        id: "a2",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-b",
        problemRevisionId: "rev-b",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(120),
        evaluationConfig: GENUINE_CONFIG,
      },
      {
        id: "b1",
        userId: "u-bob",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "wrong_answer",
        createdAt: atSec(10),
        evaluationConfig: GENUINE_CONFIG,
      },
      {
        id: "b2",
        userId: "u-bob",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(40), // 40 + 60 = 100s
        evaluationConfig: GENUINE_CONFIG,
      },
      {
        id: "b3",
        userId: "u-bob",
        matchId: MATCH_ID,
        problemId: "prob-b",
        problemRevisionId: "rev-b",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(100), // total = 200s (identical to Alice!)
        evaluationConfig: GENUINE_CONFIG,
      },
      {
        id: "c1",
        userId: "u-carol",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(50),
        evaluationConfig: GENUINE_CONFIG,
      },
      // Dave solved A, B, C (600 pts) before forfeiting!
      {
        id: "d1",
        userId: "u-dave",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(10),
        evaluationConfig: GENUINE_CONFIG,
      },
      {
        id: "d2",
        userId: "u-dave",
        matchId: MATCH_ID,
        problemId: "prob-b",
        problemRevisionId: "rev-b",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(20),
        evaluationConfig: GENUINE_CONFIG,
      },
      {
        id: "d3",
        userId: "u-dave",
        matchId: MATCH_ID,
        problemId: "prob-c",
        problemRevisionId: "rev-c",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(30),
        evaluationConfig: GENUINE_CONFIG,
      },
    ],
  });

  assert.deepEqual(
    tiedRes.entries.map((e) => ({
      rank: e.rank,
      userId: e.userId,
      status: e.status,
      score: e.totalScore,
      penalty: e.totalPenaltySeconds,
    })),
    [
      { rank: 1, userId: "u-alice", status: "active", score: 300, penalty: 200 },
      { rank: 1, userId: "u-bob", status: "active", score: 300, penalty: 200 },
      { rank: 3, userId: "u-carol", status: "active", score: 100, penalty: 50 },
      { rank: 4, userId: "u-dave", status: "forfeited", score: 600, penalty: 60 },
    ],
  );
  assert.equal(tiedRes.allRemainingParticipantsSolvedAll, false);

  // When all active participants solve all assigned problems (even if a forfeited player has 0 solves),
  // allRemainingParticipantsSolvedAll becomes true!
  const allSolvedRes = computeCodeRushStandings({
    matchId: MATCH_ID,
    countdownEndsAt: COUNTDOWN_END,
    endsAt: MATCH_END,
    scoringRules: CODE_RUSH_SCORING_DEFAULTS,
    participants: [PARTICIPANTS[0], { ...PARTICIPANTS[1], status: "forfeited" }],
    problems: [PROBLEMS[0]],
    computedAt: COMPUTED_AT,
    submissions: [
      {
        id: "only-1",
        userId: "u-alice",
        matchId: MATCH_ID,
        problemId: "prob-a",
        problemRevisionId: "rev-a",
        kind: "submit",
        status: "completed",
        verdict: "accepted",
        createdAt: atSec(30),
        evaluationConfig: GENUINE_CONFIG,
      },
    ],
  });
  assert.equal(allSolvedRes.allRemainingParticipantsSolvedAll, true);
});

test("resolveMatchRules rejects NaN/Infinity overrides and early-finalizing respects bounded finalizingAt grace window", () => {
  const safeRules = resolveMatchRules("rush", {
    minPlayers: Number.NaN,
    durationSeconds: Number.POSITIVE_INFINITY,
    finalizationGraceSeconds: Number.NaN,
    scoring: {
      pointsByDifficulty: { easy: Number.NaN, medium: Number.NEGATIVE_INFINITY, hard: 300 },
      wrongSubmissionPenaltySeconds: Number.NaN,
    },
  });
  assert.equal(safeRules.minPlayers, 2);
  assert.equal(safeRules.durationSeconds, 900);
  assert.equal(safeRules.finalizationGraceSeconds, 60);
  assert.equal(safeRules.scoring.pointsByDifficulty.easy, 100);
  assert.equal(safeRules.scoring.pointsByDifficulty.medium, 200);
  assert.equal(safeRules.scoring.pointsByDifficulty.hard, 300);
  assert.equal(safeRules.scoring.wrongSubmissionPenaltySeconds, 60);

  // Early finalizing at t+120s with 60s grace must expire at t+180s even though endsAt is t+900s!
  const earlyFinalizingAt = atSec(120);
  const stillGrace = deriveReconciledMatchStatus(
    {
      status: "finalizing",
      countdownEndsAt: COUNTDOWN_END,
      endsAt: MATCH_END,
      finalizationGraceEndsAt: new Date(MATCH_END.getTime() + 60_000),
      finalizingAt: earlyFinalizingAt,
      finalizationGraceSeconds: 60,
    },
    1,
    atSec(179),
  );
  assert.equal(stillGrace.nextStatus, "finalizing");

  const expiredEarlyGrace = deriveReconciledMatchStatus(
    {
      status: "finalizing",
      countdownEndsAt: COUNTDOWN_END,
      endsAt: MATCH_END,
      finalizationGraceEndsAt: new Date(MATCH_END.getTime() + 60_000),
      finalizingAt: earlyFinalizingAt,
      finalizationGraceSeconds: 60,
    },
    1,
    atSec(180),
  );
  assert.equal(expiredEarlyGrace.nextStatus, "completed");
  assert.equal(expiredEarlyGrace.endReason, "finalization_grace_expired");
});
