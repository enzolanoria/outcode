import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

const { Response } = globalThis;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier.startsWith("@/")) {
      const target = new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url);
      return nextResolve(target.href, context);
    }
    if (
      specifier.startsWith(".") &&
      specifier.endsWith(".js") &&
      context.parentURL?.includes("/src/")
    ) {
      return nextResolve(specifier.slice(0, -3) + ".ts", context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  ARENA_LAYOUT_KEY,
  DEFAULT_ARENA_LAYOUT,
  clampArenaEditorHeightPct,
  clampArenaLeftPct,
  clampArenaRightPct,
  computeSyncedRemainingMs,
  formatEndReasonLabel,
  formatMatchClockMs,
  formatMatchDuration,
  formatPenaltyDuration,
  loadArenaLayout,
  resolveMatchWinners,
  saveArenaLayout,
  shouldAcceptIncomingMatchSnapshot,
  shouldTriggerMatchBoundarySync,
} = await import("../src/lib/matches/arena-state.ts");

const { createMatchRealtimeController } = await import("../src/lib/matches/realtime-client.ts");
const { areRoomSnapshotsEqual, isValidRoomSnapshotShape } =
  await import("../src/lib/rooms/sync.ts");

const TEST_MATCH_ID = "00000000-0000-4000-8000-000000000001";

function makeMatchSnapshot(version, overrides = {}) {
  return {
    id: TEST_MATCH_ID,
    roomId: "room-1",
    roomCode: "K7M9P2",
    mode: "rush",
    status: "active",
    version,
    rules: {
      mode: "rush",
      minPlayers: 2,
      maxPlayers: 8,
      durationSeconds: 900,
      countdownSeconds: 5,
      finalizationGraceSeconds: 60,
      problemSlots: ["easy", "medium", "hard"],
      allowedLanguages: ["cpp", "python", "javascript"],
      requiredProblemLanguages: ["cpp", "python", "javascript"],
      allProblemsAccessibleOnStart: true,
      scoring: {
        pointsByDifficulty: { easy: 100, medium: 200, hard: 300 },
        wrongSubmissionPenaltySeconds: 60,
      },
    },
    serverNow: "2026-12-25T10:00:00.000Z",
    startedAt: "2026-12-25T09:59:55.000Z",
    countdownEndsAt: "2026-12-25T10:00:00.000Z",
    endsAt: "2026-12-25T10:15:00.000Z",
    finalizationGraceEndsAt: "2026-12-25T10:16:00.000Z",
    finalizingAt: null,
    endedAt: null,
    endReason: null,
    remainingCountdownMs: 0,
    remainingActiveMs: 900_000,
    pendingGradingCount: 0,
    participants: [
      {
        userId: "alice",
        username: "alice",
        displayName: "Alice",
        avatar: "robot",
        hasCustomAvatar: false,
        language: "cpp",
        skillClassification: "unranked",
        isHost: true,
        joinedOrder: 0,
        status: "active",
        joinedAt: "2026-12-25T09:59:00.000Z",
        leftAt: null,
      },
      {
        userId: "bob",
        username: "bob",
        displayName: "Bob",
        avatar: "fox",
        hasCustomAvatar: false,
        language: "python",
        skillClassification: "unranked",
        isHost: false,
        joinedOrder: 1,
        status: "active",
        joinedAt: "2026-12-25T09:59:10.000Z",
        leftAt: null,
      },
    ],
    problems: [],
    standings: {
      matchId: TEST_MATCH_ID,
      version,
      status: "active",
      isFinal: false,
      computedAt: "2026-12-25T10:00:00.000Z",
      maxPossibleScore: 600,
      entries: [],
    },
    viewer: {
      userId: "alice",
      isHost: true,
      status: "active",
      canSubmit: true,
    },
    ...overrides,
  };
}

function createFakeSocket() {
  const listeners = new Map();
  const emitted = [];
  let disconnected = false;
  return {
    connected: false,
    emitted,
    isDisconnected: () => disconnected,
    on(event, handler) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(handler);
      return this;
    },
    off(event, handler) {
      listeners.get(event)?.delete(handler);
      return this;
    },
    emit(event, ...args) {
      emitted.push({ event, args });
      return this;
    },
    disconnect() {
      disconnected = true;
      this.connected = false;
      return this;
    },
    removeAllListeners() {
      listeners.clear();
      return this;
    },
    trigger(event, ...args) {
      if (event === "connect") this.connected = true;
      if (event === "disconnect") this.connected = false;
      for (const handler of [...(listeners.get(event) ?? [])]) {
        handler(...args);
      }
    },
  };
}

function createMemoryStorage() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      data.set(k, String(v));
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

async function flushMicrotasks(turns = 6) {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
}

test("arena layout clamping and storage persistence degrade safely", () => {
  assert.equal(clampArenaLeftPct(5), 18);
  assert.equal(clampArenaLeftPct(95), 40);
  assert.equal(clampArenaLeftPct(Number.NaN), DEFAULT_ARENA_LAYOUT.leftWidthPct);
  assert.equal(clampArenaRightPct(10), 16);
  assert.equal(clampArenaRightPct(60), 34);
  assert.equal(clampArenaEditorHeightPct(10), 30);
  assert.equal(clampArenaEditorHeightPct(99), 82);

  const storage = createMemoryStorage();
  saveArenaLayout(storage, {
    leftWidthPct: 32,
    rightWidthPct: 24,
    editorHeightPct: 70,
    leftCollapsed: true,
    rightCollapsed: false,
    outputCollapsed: true,
  });
  const loaded = loadArenaLayout(storage);
  assert.deepEqual(loaded, {
    leftWidthPct: 32,
    rightWidthPct: 24,
    editorHeightPct: 70,
    leftCollapsed: true,
    rightCollapsed: false,
    outputCollapsed: true,
  });

  storage.setItem(ARENA_LAYOUT_KEY, "{not-json");
  assert.deepEqual(loadArenaLayout(storage), DEFAULT_ARENA_LAYOUT);
  assert.deepEqual(loadArenaLayout(null), DEFAULT_ARENA_LAYOUT);
});

test("synchronized clock formatting and match duration helpers", () => {
  const target = "2026-12-25T10:15:00.000Z";
  const nowMs = Date.parse("2026-12-25T10:05:00.000Z");

  // Client is 2s behind server (clockOffsetMs = +2000) -> 9m 58s remaining
  const rem = computeSyncedRemainingMs(target, nowMs, 2_000);
  assert.equal(rem, 598_000);
  assert.equal(formatMatchClockMs(rem), "09:58");
  assert.equal(formatMatchClockMs(0), "00:00");
  assert.equal(formatMatchClockMs(3_661_000), "1:01:01");

  assert.equal(formatPenaltyDuration(0), "00:00");
  assert.equal(formatPenaltyDuration(185), "03:05");
  assert.equal(formatPenaltyDuration(3_723), "1:02:03");

  assert.equal(
    formatMatchDuration("2026-12-25T10:00:00.000Z", "2026-12-25T10:08:42.000Z"),
    "08:42",
  );
  assert.equal(formatMatchDuration("2026-12-25T10:00:00.000Z", null), "—");
});

test("shouldAcceptIncomingMatchSnapshot enforces monotonic version and terminal immutability", () => {
  assert.equal(
    shouldAcceptIncomingMatchSnapshot(
      { id: "m1", version: 3, status: "active" },
      { id: "m2", version: 4, status: "active" },
    ),
    false,
  );
  assert.equal(
    shouldAcceptIncomingMatchSnapshot(
      { id: "m1", version: 3, status: "active" },
      { id: "m1", version: 2, status: "active" },
    ),
    false,
  );
  assert.equal(
    shouldAcceptIncomingMatchSnapshot(
      { id: "m1", version: 3, status: "active" },
      { id: "m1", version: 3, status: "active" },
    ),
    true,
  );
  assert.equal(
    shouldAcceptIncomingMatchSnapshot(
      { id: "m1", version: 4, status: "active" },
      { id: "m1", version: 5, status: "completed" },
    ),
    true,
  );

  // Terminal matches MUST NEVER be reopened by stale or out-of-order non-terminal responses
  assert.equal(
    shouldAcceptIncomingMatchSnapshot(
      { id: "m1", version: 5, status: "completed" },
      { id: "m1", version: 6, status: "active" },
    ),
    false,
  );
  assert.equal(
    shouldAcceptIncomingMatchSnapshot(
      { id: "m1", version: 5, status: "cancelled" },
      { id: "m1", version: 9, status: "countdown" },
    ),
    false,
  );
  assert.equal(
    shouldAcceptIncomingMatchSnapshot(
      { id: "m1", version: 5, status: "failed" },
      { id: "m1", version: 5, status: "failed" },
    ),
    false,
  );
});

test("resolveMatchWinners handles solo win, shared ties, and forfeited players", () => {
  const soloStandings = {
    matchId: TEST_MATCH_ID,
    version: 5,
    status: "completed",
    isFinal: true,
    computedAt: "2026-12-25T10:15:00.000Z",
    maxPossibleScore: 600,
    entries: [
      {
        userId: "alice",
        username: "alice",
        displayName: "Alice",
        avatar: "robot",
        hasCustomAvatar: false,
        isHost: true,
        status: "active",
        rank: 1,
        totalScore: 300,
        maxPossibleScore: 600,
        solvedCount: 2,
        totalProblems: 3,
        totalPenaltySeconds: 240,
        problemProgress: [],
      },
      {
        userId: "bob",
        username: "bob",
        displayName: "Bob",
        avatar: "fox",
        hasCustomAvatar: false,
        isHost: false,
        status: "active",
        rank: 2,
        totalScore: 100,
        maxPossibleScore: 600,
        solvedCount: 1,
        totalProblems: 3,
        totalPenaltySeconds: 90,
        problemProgress: [],
      },
    ],
  };
  const solo = resolveMatchWinners(soloStandings);
  assert.equal(solo.isTie, false);
  assert.equal(solo.hasPositiveScore, true);
  assert.deepEqual(
    solo.winners.map((w) => w.userId),
    ["alice"],
  );

  const tied = resolveMatchWinners({
    ...soloStandings,
    entries: [
      { ...soloStandings.entries[0], rank: 1, totalScore: 300, totalPenaltySeconds: 240 },
      { ...soloStandings.entries[1], rank: 1, totalScore: 300, totalPenaltySeconds: 240 },
    ],
  });
  assert.equal(tied.isTie, true);
  assert.equal(tied.winners.length, 2);

  // Forfeited rank-1 entry is not declared active winner
  const allForfeited = resolveMatchWinners({
    ...soloStandings,
    entries: [{ ...soloStandings.entries[0], status: "forfeited", rank: 1 }],
  });
  assert.equal(allForfeited.winners.length, 0);

  assert.match(formatEndReasonLabel("all_solved", "completed"), /solved every problem/i);
  assert.match(formatEndReasonLabel("opponent_forfeited", "completed"), /forfeiture/i);
  assert.match(formatEndReasonLabel(null, "finalizing"), /Finalizing/i);
});

test("room sync validates and detects activeMatchId / activeMatchStatus changes", () => {
  const base = {
    id: "room-1",
    code: "K7M9P2",
    formattedCode: "K7M-9P2",
    name: "Arena",
    mode: "rush",
    status: "waiting",
    maxPlayers: 4,
    minPlayers: 2,
    version: 1,
    hostUserId: "alice",
    startedAt: null,
    closedAt: null,
    expiresAt: "2026-12-25T10:30:00.000Z",
    canStart: true,
    startBlocker: null,
    viewer: { userId: "alice", isHost: true, isReady: true },
    members: [],
  };

  assert.equal(isValidRoomSnapshotShape(base, "K7M9P2"), true);
  assert.equal(
    isValidRoomSnapshotShape(
      { ...base, activeMatchId: "match-1", activeMatchStatus: "countdown" },
      "K7M9P2",
    ),
    true,
  );
  assert.equal(isValidRoomSnapshotShape({ ...base, activeMatchId: 123 }, "K7M9P2"), false);
  assert.equal(
    areRoomSnapshotsEqual(
      { ...base, activeMatchId: null, activeMatchStatus: null },
      { ...base, activeMatchId: "match-1", activeMatchStatus: "countdown" },
    ),
    false,
  );
});

test("createMatchRealtimeController subscribes before snapshot, syncs clock, and stops permanently on terminal completion", async (t) => {
  const socket = createFakeSocket();
  const snapshotsReceived = [];
  const uiStates = [];
  const fetchCalls = [];
  let current = makeMatchSnapshot(1);
  let snapshotResponse = makeMatchSnapshot(2);
  let now = 10_000;

  const controller = createMatchRealtimeController({
    matchId: TEST_MATCH_ID,
    roomCode: "K7M9P2",
    nowImpl: () => now,
    isHidden: () => false,
    isOnline: () => true,
    getLatestSnapshot: () => current,
    createSocketImpl: () => socket,
    fetchImpl: async (url) => {
      fetchCalls.push(String(url));
      if (String(url).includes("/api/realtime/token")) {
        return new Response(
          JSON.stringify({ status: "ok", token: "ticket-1", url: "http://127.0.0.1:4001" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ status: "ok", match: snapshotResponse }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
    onSnapshot(snap) {
      current = snap;
      snapshotsReceived.push(snap);
    },
    onAccessRevoked() {
      assert.fail("Should not revoke access during normal flow");
    },
    onSyncIssueChange() {},
    onStateChange(st) {
      uiStates.push(st);
    },
  });
  t.after(() => controller.stop());

  controller.start();
  await flushMicrotasks();

  // Before connect ack, no /api/matches snapshot should have been fetched yet (subscribe-first ordering)
  assert.equal(
    fetchCalls.some((u) => u.includes("/api/matches/")),
    false,
  );

  // Socket connects -> emits room:subscribe
  socket.trigger("connect");
  const subCall = socket.emitted.find((e) => e.event === "room:subscribe");
  assert.ok(subCall, "Expected room:subscribe emit");

  // Ack subscription -> triggers authoritative HTTP snapshot AND clock:sync
  const ack = subCall.args[0];
  ack({
    ok: true,
    data: {
      roomCode: "K7M9P2",
      bridgeHealthy: true,
      presenceSeq: 1,
      members: { alice: "online", bob: "reconnecting" },
      serverTimeMs: 10_000,
    },
  });
  await flushMicrotasks();

  assert.equal(snapshotsReceived.length, 1);
  assert.equal(snapshotsReceived[0].version, 2);
  assert.equal(uiStates.at(-1).presenceAvailable, true);
  assert.equal(uiStates.at(-1).presenceByUser.bob, "reconnecting");

  // Complete clock:sync with 40ms RTT and +500ms server skew
  const clockCall = socket.emitted.find((e) => e.event === "clock:sync");
  assert.ok(clockCall, "Expected clock:sync emit");
  now = 10_040;
  clockCall.args[1]({
    ok: true,
    data: {
      clientSentAtMs: 10_000,
      serverReceivedAtMs: 10_520,
      serverSentAtMs: 10_520,
    },
  });
  assert.equal(uiStates.at(-1).clockOffsetMs, 500);

  // Bridge unhealthy -> restores HTTP fallback and marks presence unavailable (unknown, not offline)
  socket.trigger("room:bridge_status", { healthy: false });
  assert.equal(uiStates.at(-1).presenceAvailable, false);
  assert.equal(uiStates.at(-1).connectionState, "reconnecting");

  // Restore bridge healthy -> realtime resumes
  socket.trigger("room:bridge_status", { healthy: true });
  assert.equal(uiStates.at(-1).connectionState, "live");

  // Stale match:changed (version <= current.version=2) is ignored
  await flushMicrotasks();
  const matchFetchCountBefore = fetchCalls.filter((u) => u.includes("/api/matches/")).length;
  socket.trigger("match:changed", {
    matchId: TEST_MATCH_ID,
    roomCode: "K7M9P2",
    version: 2,
    status: "active",
    type: "standings_updated",
    emittedAtMs: 10_100,
  });
  await flushMicrotasks();
  assert.equal(fetchCalls.filter((u) => u.includes("/api/matches/")).length, matchFetchCountBefore);

  // Newer match:changed delivering terminal completed snapshot -> permanently stops controller
  snapshotResponse = makeMatchSnapshot(3, {
    status: "completed",
    endedAt: "2026-12-25T10:05:00.000Z",
    endReason: "all_solved",
  });
  socket.trigger("match:changed", {
    matchId: TEST_MATCH_ID,
    roomCode: "K7M9P2",
    version: 3,
    status: "completed",
    type: "match_completed",
    emittedAtMs: 10_200,
  });
  await flushMicrotasks();

  assert.equal(current.status, "completed");
  assert.equal(socket.isDisconnected(), true);

  // Subsequent triggerSyncNow must do nothing once terminal
  const fetchesAtTerminal = fetchCalls.length;
  controller.triggerSyncNow();
  await flushMicrotasks();
  assert.equal(fetchCalls.length, fetchesAtTerminal);
});

test("createMatchRealtimeController revokes access cleanly on 401/403 without retrying", async (t) => {
  const outcomes = [];
  const current = makeMatchSnapshot(1);

  const controller = createMatchRealtimeController({
    matchId: TEST_MATCH_ID,
    roomCode: "K7M9P2",
    isHidden: () => false,
    isOnline: () => true,
    getLatestSnapshot: () => current,
    fetchImpl: async (url) => {
      if (String(url).includes("/api/realtime/token")) {
        return new Response(JSON.stringify({ status: "unauthorized" }), { status: 401 });
      }
      return new Response(JSON.stringify({ status: "unauthorized" }), { status: 401 });
    },
    onSnapshot() {
      assert.fail("Should not emit snapshot on 401");
    },
    onAccessRevoked(outcome) {
      outcomes.push(outcome);
    },
    onSyncIssueChange() {},
    onStateChange() {},
  });
  t.after(() => controller.stop());

  controller.start();
  await flushMicrotasks();
  assert.deepEqual(outcomes, [{ kind: "unauthorized" }]);
});

test("createMatchRealtimeController degrades cleanly to HTTP polling on 403 room token without retry loops", async (t) => {
  let tokenAttempts = 0;
  let reconnectScheduled = false;
  const states = [];
  const current = makeMatchSnapshot(1);

  const controller = createMatchRealtimeController({
    matchId: TEST_MATCH_ID,
    roomCode: "K7M9P2",
    isHidden: () => false,
    isOnline: () => true,
    getLatestSnapshot: () => current,
    reconnectBaseMs: 50,
    setTimeoutImpl(fn, ms) {
      if (ms === 50) reconnectScheduled = true;
      return globalThis.setTimeout(fn, ms);
    },
    fetchImpl: async (url) => {
      if (String(url).includes("/api/realtime/token")) {
        tokenAttempts += 1;
        return new Response(JSON.stringify({ status: "not_member" }), { status: 403 });
      }
      return new Response(JSON.stringify({ status: "ok", match: current }), { status: 200 });
    },
    onSnapshot() {},
    onAccessRevoked() {
      assert.fail("403 on room token should fall back to HTTP match polling, not revoke match");
    },
    onSyncIssueChange() {},
    onStateChange(st) {
      states.push(st);
    },
  });
  t.after(() => controller.stop());

  controller.start();
  await flushMicrotasks();

  assert.equal(tokenAttempts, 1);
  assert.equal(reconnectScheduled, false);
  assert.equal(states.at(-1).connectionState, "fallback");
  assert.equal(states.at(-1).presenceAvailable, false);
});

test("shouldTriggerMatchBoundarySync retries safely after bounded interval across countdown, active, and finalizing boundaries", () => {
  const base = {
    countdownEndsAt: "2026-12-25T10:00:05.000Z",
    endsAt: "2026-12-25T10:15:05.000Z",
    finalizationGraceEndsAt: "2026-12-25T10:16:05.000Z",
    clockOffsetMs: 0,
  };
  const countdownEndMs = Date.parse(base.countdownEndsAt);
  const activeEndMs = Date.parse(base.endsAt);
  const graceEndMs = Date.parse(base.finalizationGraceEndsAt);

  // Before countdown end -> false
  assert.equal(
    shouldTriggerMatchBoundarySync({
      ...base,
      status: "countdown",
      nowMs: countdownEndMs - 500,
      lastBoundarySyncAtMs: 0,
    }),
    false,
  );
  // At countdown end -> true; immediately 200ms later -> throttled false; 1000ms later -> retries true
  assert.equal(
    shouldTriggerMatchBoundarySync({
      ...base,
      status: "countdown",
      nowMs: countdownEndMs,
      lastBoundarySyncAtMs: 0,
    }),
    true,
  );
  assert.equal(
    shouldTriggerMatchBoundarySync({
      ...base,
      status: "countdown",
      nowMs: countdownEndMs + 200,
      lastBoundarySyncAtMs: countdownEndMs,
    }),
    false,
  );
  assert.equal(
    shouldTriggerMatchBoundarySync({
      ...base,
      status: "countdown",
      nowMs: countdownEndMs + 1_000,
      lastBoundarySyncAtMs: countdownEndMs,
    }),
    true,
  );

  // Active deadline and finalizing grace expiry
  assert.equal(
    shouldTriggerMatchBoundarySync({
      ...base,
      status: "active",
      nowMs: activeEndMs,
      lastBoundarySyncAtMs: 0,
    }),
    true,
  );
  assert.equal(
    shouldTriggerMatchBoundarySync({
      ...base,
      status: "finalizing",
      nowMs: graceEndMs,
      lastBoundarySyncAtMs: 0,
    }),
    true,
  );
  assert.equal(
    shouldTriggerMatchBoundarySync({
      ...base,
      status: "completed",
      nowMs: graceEndMs + 10_000,
      lastBoundarySyncAtMs: 0,
    }),
    false,
  );
});
