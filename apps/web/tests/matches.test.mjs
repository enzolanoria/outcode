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
    if (
      specifier.startsWith(".") &&
      specifier.endsWith(".js") &&
      context.parentURL?.includes("/packages/realtime-contracts/src/")
    ) {
      return nextResolve(specifier.slice(0, -3) + ".ts", context);
    }
    if (specifier.startsWith("@/")) {
      const target = new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url);
      return nextResolve(target.href, context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  ALLOWED_MATCH_TRANSITIONS,
  canTransitionMatchStatus,
  CODE_RUSH_DEFAULT_RULES,
  computeMatchTimeline,
  deriveReconciledMatchStatus,
  isCompetitiveModeSupported,
  isTerminalMatchStatus,
  resolveMatchRules,
} = await import("../src/config/matches.ts");
const { resolveCompetitiveExecutionAvailability } = await import("../src/lib/execution/engine.ts");
const { isProblemLanguageCompatible, selectProblemsForMatch } =
  await import("../src/lib/matches/selection.ts");
const { startMatchSchema } = await import("../src/lib/matches/validation.ts");
const { matchChangedEventSchema, pgMatchNotificationSchema } =
  await import("../../../packages/realtime-contracts/src/index.ts");

test("Code Rush server-owned rules and timeline computation follow approved defaults and bounds", () => {
  assert.equal(CODE_RUSH_DEFAULT_RULES.mode, "rush");
  assert.equal(CODE_RUSH_DEFAULT_RULES.minPlayers, 2);
  assert.equal(CODE_RUSH_DEFAULT_RULES.maxPlayers, 8);
  assert.equal(CODE_RUSH_DEFAULT_RULES.durationSeconds, 900);
  assert.equal(CODE_RUSH_DEFAULT_RULES.countdownSeconds, 5);
  assert.deepEqual(CODE_RUSH_DEFAULT_RULES.problemSlots, ["easy", "medium", "hard"]);
  assert.deepEqual(CODE_RUSH_DEFAULT_RULES.allowedLanguages, ["cpp", "python", "javascript"]);
  assert.equal(CODE_RUSH_DEFAULT_RULES.allProblemsAccessibleOnStart, true);

  assert.equal(isCompetitiveModeSupported("rush"), true);
  assert.equal(isCompetitiveModeSupported("hunt"), false);
  assert.equal(isCompetitiveModeSupported("relay"), false);

  const clamped = resolveMatchRules("rush", {
    minPlayers: 0,
    maxPlayers: 99,
    durationSeconds: 10,
    countdownSeconds: 999,
    finalizationGraceSeconds: 1,
  });
  assert.equal(clamped.minPlayers, 2);
  assert.equal(clamped.maxPlayers, 8);
  assert.equal(clamped.durationSeconds, 60);
  assert.equal(clamped.countdownSeconds, 30);
  assert.equal(clamped.finalizationGraceSeconds, 5);

  const start = new Date("2026-12-25T10:00:00.000Z");
  const timeline = computeMatchTimeline(start, CODE_RUSH_DEFAULT_RULES);
  assert.equal(timeline.countdownEndsAt.toISOString(), "2026-12-25T10:00:05.000Z");
  assert.equal(timeline.endsAt.toISOString(), "2026-12-25T10:15:05.000Z");
  assert.equal(timeline.finalizationGraceEndsAt.toISOString(), "2026-12-25T10:16:05.000Z");
});

test("match lifecycle state machine and persisted timestamp reconciliation recover cleanly", () => {
  assert.equal(canTransitionMatchStatus("countdown", "active"), true);
  assert.equal(canTransitionMatchStatus("countdown", "completed"), false);
  assert.equal(canTransitionMatchStatus("active", "finalizing"), true);
  assert.equal(canTransitionMatchStatus("active", "completed"), true);
  assert.equal(canTransitionMatchStatus("finalizing", "completed"), true);
  assert.equal(canTransitionMatchStatus("finalizing", "cancelled"), false);
  assert.equal(canTransitionMatchStatus("finalizing", "active"), false);

  for (const terminal of ["completed", "cancelled", "failed"]) {
    assert.equal(isTerminalMatchStatus(terminal), true);
    assert.deepEqual(ALLOWED_MATCH_TRANSITIONS[terminal], []);
  }

  const start = new Date("2026-12-25T10:00:00.000Z");
  const timeline = computeMatchTimeline(start, CODE_RUSH_DEFAULT_RULES);

  // During 5-second countdown
  assert.equal(
    deriveReconciledMatchStatus(
      { status: "countdown", ...timeline },
      0,
      new Date("2026-12-25T10:00:04.999Z"),
    ).nextStatus,
    "countdown",
  );

  // Exactly at countdown end -> active
  assert.equal(
    deriveReconciledMatchStatus(
      { status: "countdown", ...timeline },
      0,
      new Date("2026-12-25T10:00:05.000Z"),
    ).nextStatus,
    "active",
  );

  // At deadline with pending pre-deadline submission -> finalizing
  assert.equal(
    deriveReconciledMatchStatus(
      { status: "active", ...timeline },
      2,
      new Date("2026-12-25T10:15:05.000Z"),
    ).nextStatus,
    "finalizing",
  );

  // At deadline with 0 pending submissions -> completed (time_expired)
  const cleanDone = deriveReconciledMatchStatus(
    { status: "active", ...timeline },
    0,
    new Date("2026-12-25T10:15:05.000Z"),
  );
  assert.equal(cleanDone.nextStatus, "completed");
  assert.equal(cleanDone.endReason, "time_expired");

  // Early finalizing (e.g., opponent forfeited before endsAt) completes once pending submissions clear.
  const earlyFinalized = deriveReconciledMatchStatus(
    { status: "finalizing", ...timeline },
    0,
    new Date("2026-12-25T10:05:00.000Z"),
  );
  assert.equal(earlyFinalized.nextStatus, "completed");

  // Past grace window with stalled submissions -> completed (finalization_grace_expired)
  const graceDone = deriveReconciledMatchStatus(
    { status: "finalizing", ...timeline },
    1,
    new Date("2026-12-25T10:16:05.000Z"),
  );
  assert.equal(graceDone.nextStatus, "completed");
  assert.equal(graceDone.endReason, "finalization_grace_expired");

  // Terminal states never revert or change
  assert.equal(
    deriveReconciledMatchStatus(
      { status: "cancelled", ...timeline },
      0,
      new Date("2026-12-25T10:20:00.000Z"),
    ).nextStatus,
    "cancelled",
  );
});

test("fair problem selection enforces language compatibility, distinct slots, and graceful failure", () => {
  const pool = [
    {
      id: "p-e1",
      slug: "easy-one",
      difficulty: "easy",
      activeRevisionId: "rev-e1",
      supportedLanguages: ["cpp", "python", "javascript"],
    },
    {
      id: "p-e-restricted",
      slug: "easy-cpp-only",
      difficulty: "easy",
      activeRevisionId: "rev-er",
      supportedLanguages: ["cpp"],
    },
    {
      id: "p-m1",
      slug: "med-one",
      difficulty: "medium",
      activeRevisionId: "rev-m1",
      supportedLanguages: ["cpp", "python", "javascript"],
    },
    {
      id: "p-h1",
      slug: "hard-one",
      difficulty: "hard",
      activeRevisionId: "rev-h1",
      supportedLanguages: ["cpp", "python", "javascript"],
    },
  ];

  assert.equal(isProblemLanguageCompatible(["cpp"], CODE_RUSH_DEFAULT_RULES), false);
  assert.equal(
    isProblemLanguageCompatible(["cpp", "python", "javascript"], CODE_RUSH_DEFAULT_RULES),
    true,
  );

  const ok = selectProblemsForMatch(pool, CODE_RUSH_DEFAULT_RULES, () => 0);
  assert.equal(ok.ok, true);
  assert.equal(ok.selected.length, 3);
  assert.deepEqual(
    ok.selected.map((s) => ({ label: s.label, difficulty: s.difficulty, slug: s.slug })),
    [
      { label: "A", difficulty: "easy", slug: "easy-one" },
      { label: "B", difficulty: "medium", slug: "med-one" },
      { label: "C", difficulty: "hard", slug: "hard-one" },
    ],
  );

  // Insufficient hard pool (asking for 2 hard problems when only 1 exists) fails cleanly.
  const insufficient = selectProblemsForMatch(
    pool,
    resolveMatchRules("rush", { problemSlots: ["easy", "hard", "hard"] }),
    () => 0,
  );
  assert.equal(insufficient.ok, false);
  assert.equal(insufficient.missingDifficulty, "hard");
  assert.equal(insufficient.requiredCountForDifficulty, 2);
  assert.equal(insufficient.availableCountForDifficulty, 1);
});

test("competitive execution availability strictly fails closed for disabled, mock, and public modes", () => {
  assert.equal(resolveCompetitiveExecutionAvailability({}).enabled, false);
  assert.equal(
    resolveCompetitiveExecutionAvailability({ EXECUTION_ENGINE: "disabled" }).enabled,
    false,
  );
  // Mock execution must NEVER produce genuine competitive results, even in dev/local test.
  assert.equal(
    resolveCompetitiveExecutionAvailability({
      NODE_ENV: "development",
      EXECUTION_ENGINE: "mock",
      EXECUTION_PUBLIC_ENABLED: "false",
      OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST: "true",
      BETTER_AUTH_URL: "http://127.0.0.1:3000",
    }).enabled,
    false,
  );
  // Public execution enabled -> fails closed.
  assert.equal(
    resolveCompetitiveExecutionAvailability({
      EXECUTION_ENGINE: "piston",
      EXECUTION_PUBLIC_ENABLED: "true",
      PISTON_URL: "http://127.0.0.1:2359",
      PISTON_AUTH_TOKEN: "a".repeat(64),
      BETTER_AUTH_URL: "http://127.0.0.1:3000",
    }).enabled,
    false,
  );
  // Valid isolated local Piston config -> allowed (isSimulated: false).
  const valid = resolveCompetitiveExecutionAvailability({
    EXECUTION_ENGINE: "piston",
    EXECUTION_PUBLIC_ENABLED: "false",
    PISTON_URL: "http://127.0.0.1:2359",
    PISTON_AUTH_TOKEN: "a".repeat(64),
    BETTER_AUTH_URL: "http://127.0.0.1:3000",
  });
  assert.deepEqual(valid, { enabled: true, mode: "piston", isSimulated: false });
});

test("match start validation and realtime contracts reject client-forged fields", () => {
  assert.equal(startMatchSchema.safeParse({ roomCode: "k7m-9p2" }).success, true);
  assert.equal(
    startMatchSchema.safeParse({ roomCode: "K7M9P2", durationSeconds: 99999 }).success,
    false,
  );
  assert.equal(
    startMatchSchema.safeParse({ roomCode: "K7M9P2", problemIds: ["p1"] }).success,
    false,
  );
  assert.equal(
    startMatchSchema.safeParse({ roomCode: "K7M9P2", endsAt: "2099-01-01T00:00:00Z" }).success,
    false,
  );

  const validNotif = {
    matchId: "11111111-1111-4111-8111-111111111111",
    roomCode: "K7M9P2",
    version: 1,
    status: "countdown",
    type: "match_created",
    emittedAtMs: Date.now(),
  };
  assert.equal(pgMatchNotificationSchema.safeParse(validNotif).success, true);
  assert.equal(matchChangedEventSchema.safeParse(validNotif).success, true);
  assert.equal(
    pgMatchNotificationSchema.safeParse({ ...validNotif, hiddenTestOutput: "secret" }).success,
    false,
  );
});
