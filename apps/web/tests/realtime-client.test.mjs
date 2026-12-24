import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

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

const { createRoomRealtimeController, formatStagedElapsed, resolveMemberPresence } =
  await import("../src/lib/rooms/realtime-client.ts");

function makeSnapshot(version, overrides = {}) {
  return {
    id: "room-1",
    code: "K7M9P2",
    formattedCode: "K7M-9P2",
    name: "Arena",
    mode: "rush",
    status: "waiting",
    maxPlayers: 4,
    minPlayers: 2,
    version,
    hostUserId: "alice",
    startedAt: null,
    closedAt: null,
    expiresAt: "2026-12-25T00:00:00.000Z",
    canStart: false,
    startBlocker: "waiting_for_ready",
    viewer: { userId: "alice", isHost: true, isReady: false },
    members: [
      {
        userId: "alice",
        username: "alice",
        displayName: "Alice",
        avatar: "robot",
        hasCustomAvatar: false,
        language: "typescript",
        skillClassification: "unranked",
        isHost: true,
        isReady: false,
        joinedAt: "2026-12-24T00:00:00.000Z",
      },
    ],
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
      for (const fn of [...(listeners.get(event) ?? [])]) {
        fn(...args);
      }
    },
  };
}

function createFakeTimers() {
  let nextId = 1;
  const scheduled = new Map();
  return {
    scheduled,
    setTimeoutImpl(fn, delayMs) {
      const id = nextId++;
      scheduled.set(id, { fn, delayMs });
      return id;
    },
    clearTimeoutImpl(id) {
      scheduled.delete(id);
    },
    runDelay(matchDelayMs) {
      for (const [id, entry] of [...scheduled.entries()]) {
        if (entry.delayMs === matchDelayMs) {
          scheduled.delete(id);
          entry.fn();
          return true;
        }
      }
      return false;
    },
  };
}

async function flushMicrotasks() {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
  }
}

test("subscribe-before-snapshot, clock sync, coalesced non-overlapping fetches, and monotonic versions", async () => {
  const timers = createFakeTimers();
  const callOrder = [];
  let inFlightSnapshots = 0;
  let maxConcurrentSnapshots = 0;
  let pendingSnapshotResolve = null;
  let latestVersion = 1;
  const snapshots = [];
  const states = [];
  const sockets = [];
  let fakeNow = 10_000;

  const controller = createRoomRealtimeController({
    code: "K7M9P2",
    pollIntervalMs: 2_500,
    heartbeatIntervalMs: 30_000,
    setTimeoutImpl: timers.setTimeoutImpl,
    clearTimeoutImpl: timers.clearTimeoutImpl,
    nowImpl: () => fakeNow,
    isMutating: () => false,
    getSeq: () => 0,
    getLatestVersion: () => latestVersion,
    createSocketImpl(url, token) {
      callOrder.push(`socket:${url}:${token}`);
      const sock = createFakeSocket();
      sockets.push(sock);
      return sock;
    },
    async fetchImpl(url) {
      if (url === "/api/realtime/token") {
        callOrder.push("token");
        return {
          status: 200,
          headers: new globalThis.Headers(),
          async json() {
            return {
              status: "ok",
              token: "ticket-1",
              url: "http://127.0.0.1:4001",
              roomCode: "K7M9P2",
              version: 1,
              expiresAt: "2026-12-25T00:00:00.000Z",
            };
          },
        };
      }
      callOrder.push("snapshot");
      inFlightSnapshots += 1;
      maxConcurrentSnapshots = Math.max(maxConcurrentSnapshots, inFlightSnapshots);
      await new Promise((resolve) => {
        pendingSnapshotResolve = resolve;
      });
      inFlightSnapshots -= 1;
      const nextVersion = latestVersion + 1;
      return {
        status: 200,
        headers: new globalThis.Headers(),
        async json() {
          return { status: "ok", snapshot: makeSnapshot(nextVersion) };
        },
      };
    },
    onSnapshot(snap) {
      latestVersion = snap.version;
      snapshots.push(snap);
    },
    onTerminal() {
      assert.fail("Unexpected terminal event");
    },
    onSyncIssueChange() {},
    onStateChange(s) {
      states.push(s);
    },
  });

  controller.start();
  await flushMicrotasks();
  await flushMicrotasks();

  // Socket connects and emits room:subscribe BEFORE any snapshot fetch fires.
  assert.equal(sockets.length, 1);
  assert.equal(callOrder.includes("snapshot"), false);
  const sock = sockets[0];
  sock.trigger("connect");

  const subEmit = sock.emitted.find((e) => e.event === "room:subscribe");
  assert.ok(subEmit);
  assert.equal(callOrder.includes("snapshot"), false);

  // Acknowledge subscribe -> switches to live + triggers immediate reconciliation snapshot + clock:sync.
  subEmit.args[0]({
    ok: true,
    data: {
      roomCode: "K7M9P2",
      presenceSeq: 2,
      members: { alice: "online", bob: "offline" },
      bridgeHealthy: true,
      serverTimeMs: 10_500,
    },
  });

  assert.equal(controller.getState().connectionState, "live");
  assert.equal(resolveMemberPresence(controller.getState(), "alice"), "online");
  assert.equal(resolveMemberPresence(controller.getState(), "bob"), "offline");

  // Clock sync ack updates RTT-compensated offset.
  const clockEmit = sock.emitted.find((e) => e.event === "clock:sync");
  assert.ok(clockEmit);
  fakeNow = 10_090;
  clockEmit.args[1]({
    ok: true,
    data: {
      clientSentAtMs: 10_000,
      serverReceivedAtMs: 10_540,
      serverSentAtMs: 10_550,
    },
  });
  assert.equal(controller.getState().clockOffsetMs, 500);

  // Snapshot fetch from subscribe-before-snapshot is now in-flight.
  assert.equal(inFlightSnapshots, 1);
  // Burst of 3 newer room:changed events while in-flight must NOT overlap; coalesced to 1 follow-up.
  sock.trigger("room:changed", { roomCode: "K7M9P2", version: 3, type: "ready_changed" });
  sock.trigger("room:changed", { roomCode: "K7M9P2", version: 4, type: "settings_updated" });
  sock.trigger("room:changed", { roomCode: "K7M9P2", version: 5, type: "ready_changed" });
  assert.equal(maxConcurrentSnapshots, 1);

  // Finish first snapshot -> triggers single coalesced follow-up fetch.
  pendingSnapshotResolve();
  await flushMicrotasks();
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(snapshots.length, 1);
  assert.equal(inFlightSnapshots, 1);
  assert.equal(maxConcurrentSnapshots, 1);

  pendingSnapshotResolve();
  await flushMicrotasks();
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(snapshots.length, 2);
  assert.equal(latestVersion, 3);
  assert.equal(inFlightSnapshots, 0);

  // Duplicate / out-of-order room:changed (version <= 3) triggers zero HTTP fetches.
  const countBeforeStale = callOrder.filter((c) => c === "snapshot").length;
  sock.trigger("room:changed", { roomCode: "K7M9P2", version: 3, type: "ready_changed" });
  sock.trigger("room:changed", { roomCode: "K7M9P2", version: 2, type: "member_joined" });
  assert.equal(callOrder.filter((c) => c === "snapshot").length, countBeforeStale);

  // Stale presenceSeq is ignored; newer presenceSeq updates member status.
  sock.trigger("room:presence", {
    roomCode: "K7M9P2",
    presenceSeq: 1,
    members: { alice: "offline" },
  });
  assert.equal(resolveMemberPresence(controller.getState(), "alice"), "online");
  sock.trigger("room:presence", {
    roomCode: "K7M9P2",
    presenceSeq: 3,
    members: { alice: "online", bob: "reconnecting" },
  });
  assert.equal(resolveMemberPresence(controller.getState(), "bob"), "reconnecting");

  controller.stop();
  assert.equal(sock.isDisconnected(), true);
  assert.equal(timers.scheduled.size, 0);
});

test("bridge outage restores 2.5s HTTP polling and unknown presence, and reconnect fetches fresh ticket", async () => {
  const timers = createFakeTimers();
  let ticketCounter = 0;
  const usedTokens = [];
  const sockets = [];
  const terminals = [];
  let snapshotFetches = 0;

  const controller = createRoomRealtimeController({
    code: "K7M9P2",
    pollIntervalMs: 2_500,
    heartbeatIntervalMs: 30_000,
    reconnectBaseMs: 1_000,
    setTimeoutImpl: timers.setTimeoutImpl,
    clearTimeoutImpl: timers.clearTimeoutImpl,
    isMutating: () => false,
    getSeq: () => 0,
    getLatestVersion: () => 1,
    createSocketImpl(_url, token) {
      usedTokens.push(token);
      const sock = createFakeSocket();
      sockets.push(sock);
      return sock;
    },
    async fetchImpl(url) {
      if (url === "/api/realtime/token") {
        ticketCounter += 1;
        return {
          status: 200,
          headers: new globalThis.Headers(),
          async json() {
            return {
              status: "ok",
              token: `fresh-ticket-${ticketCounter}`,
              url: "http://127.0.0.1:4001",
              roomCode: "K7M9P2",
              version: 1,
              expiresAt: "2026-12-25T00:00:00.000Z",
            };
          },
        };
      }
      snapshotFetches += 1;
      return {
        status: 200,
        headers: new globalThis.Headers(),
        async json() {
          return { status: "ok", snapshot: makeSnapshot(1) };
        },
      };
    },
    onSnapshot() {},
    onTerminal(outcome) {
      terminals.push(outcome);
    },
    onSyncIssueChange() {},
    onStateChange() {},
  });

  controller.start();
  await flushMicrotasks();
  await flushMicrotasks();

  const sock1 = sockets[0];
  sock1.trigger("connect");
  sock1.emitted
    .find((e) => e.event === "room:subscribe")
    .args[0]({
      ok: true,
      data: {
        roomCode: "K7M9P2",
        presenceSeq: 1,
        members: { alice: "online" },
        bridgeHealthy: true,
        serverTimeMs: Date.now(),
      },
    });
  await flushMicrotasks();
  await flushMicrotasks();

  // Healthy realtime schedules 30s heartbeat (NOT 2.5s polling).
  assert.equal(controller.getState().connectionState, "live");
  assert.equal(
    [...timers.scheduled.values()].some((t) => t.delayMs === 30_000),
    true,
  );

  // PG notification bridge goes unhealthy while socket stays connected -> immediate 2.5s polling + unknown presence!
  sock1.trigger("room:bridge_status", { healthy: false });
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(controller.getState().connectionState, "reconnecting");
  assert.equal(resolveMemberPresence(controller.getState(), "alice"), "unknown");
  assert.equal(
    [...timers.scheduled.values()].some((t) => t.delayMs === 2_500),
    true,
  );

  // PG bridge recovers -> back to live + 30s heartbeat; presence stays "unknown" until fresh room:presence arrives.
  sock1.trigger("room:bridge_status", { healthy: true });
  await flushMicrotasks();
  assert.equal(controller.getState().connectionState, "live");
  assert.equal(resolveMemberPresence(controller.getState(), "alice"), "unknown");
  assert.equal(
    [...timers.scheduled.values()].some((t) => t.delayMs === 30_000),
    true,
  );
  sock1.trigger("room:presence", {
    roomCode: "K7M9P2",
    presenceSeq: 2,
    members: { alice: "online" },
  });
  assert.equal(resolveMemberPresence(controller.getState(), "alice"), "online");

  // Socket disconnects -> degraded mode + reconnect timer schedules fresh ticket minting.
  const fetchesBeforeDisconnect = snapshotFetches;
  sock1.trigger("disconnect");
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(controller.getState().connectionState, "reconnecting");
  assert.equal(resolveMemberPresence(controller.getState(), "alice"), "unknown");
  assert.ok(snapshotFetches > fetchesBeforeDisconnect);

  // Fire 1000ms reconnect timer -> must fetch ticket #2 (never reusing ticket #1).
  assert.equal(timers.runDelay(1_000), true);
  await flushMicrotasks();
  await flushMicrotasks();
  assert.deepEqual(usedTokens, ["fresh-ticket-1", "fresh-ticket-2"]);

  // room:kicked stops controller permanently and emits terminal outcome.
  sockets[1].trigger("room:kicked", { roomCode: "K7M9P2", version: 2 });
  assert.equal(controller.isStopped(), true);
  assert.deepEqual(terminals, [{ kind: "access_revoked", reason: "kicked" }]);
  assert.equal(timers.scheduled.size, 0);
});

test("realtime unavailable (503) falls back cleanly to HTTP sync with unknown presence, and staged timer aligns to clock offset", async () => {
  const timers = createFakeTimers();
  const controller = createRoomRealtimeController({
    code: "K7M9P2",
    pollIntervalMs: 2_500,
    setTimeoutImpl: timers.setTimeoutImpl,
    clearTimeoutImpl: timers.clearTimeoutImpl,
    isMutating: () => false,
    getSeq: () => 0,
    getLatestVersion: () => 1,
    createSocketImpl() {
      assert.fail("Socket must not be created when /api/realtime/token returns 503");
    },
    async fetchImpl(url) {
      if (url === "/api/realtime/token") {
        return {
          status: 503,
          headers: new globalThis.Headers(),
          async json() {
            return { status: "realtime_unavailable" };
          },
        };
      }
      return {
        status: 200,
        headers: new globalThis.Headers(),
        async json() {
          return { status: "ok", snapshot: makeSnapshot(1) };
        },
      };
    },
    onSnapshot() {},
    onTerminal() {},
    onSyncIssueChange() {},
    onStateChange() {},
  });

  controller.start();
  await flushMicrotasks();
  await flushMicrotasks();

  assert.equal(controller.getState().connectionState, "fallback");
  assert.equal(resolveMemberPresence(controller.getState(), "alice"), "unknown");
  assert.equal(
    [...timers.scheduled.values()].some((t) => t.delayMs === 2_500),
    true,
  );
  controller.stop();

  // Clock-aligned staged timer clamps negative skew to 00:00 and formats MM:SS / H:MM:SS cleanly.
  const startedAt = "2026-12-24T10:00:00.000Z";
  const startMs = Date.parse(startedAt);
  assert.equal(formatStagedElapsed(startedAt, startMs - 5_000, 0), "00:00");
  assert.equal(formatStagedElapsed(startedAt, startMs + 60_000, 5_000), "01:05");
  assert.equal(formatStagedElapsed(startedAt, startMs + 3_665_000, 0), "1:01:05");
  assert.equal(formatStagedElapsed(null, startMs, 0), null);
});

test("stalled room:subscribe acknowledgment times out safely to HTTP fallback and reconnects with a fresh ticket", async () => {
  const timers = createFakeTimers();
  let ticketCounter = 0;
  const usedTokens = [];
  const sockets = [];
  let snapshotFetches = 0;

  const controller = createRoomRealtimeController({
    code: "K7M9P2",
    pollIntervalMs: 2_500,
    heartbeatIntervalMs: 30_000,
    reconnectBaseMs: 1_000,
    subscribeTimeoutMs: 4_000,
    setTimeoutImpl: timers.setTimeoutImpl,
    clearTimeoutImpl: timers.clearTimeoutImpl,
    isMutating: () => false,
    getSeq: () => 0,
    getLatestVersion: () => 1,
    createSocketImpl(_url, token) {
      usedTokens.push(token);
      const sock = createFakeSocket();
      sockets.push(sock);
      return sock;
    },
    async fetchImpl(url) {
      if (url === "/api/realtime/token") {
        ticketCounter += 1;
        return {
          status: 200,
          headers: new globalThis.Headers(),
          async json() {
            return {
              status: "ok",
              token: `sub-timeout-ticket-${ticketCounter}`,
              url: "http://127.0.0.1:4001",
              roomCode: "K7M9P2",
              version: 1,
              expiresAt: "2026-12-25T00:00:00.000Z",
            };
          },
        };
      }
      snapshotFetches += 1;
      return {
        status: 200,
        headers: new globalThis.Headers(),
        async json() {
          return { status: "ok", snapshot: makeSnapshot(1) };
        },
      };
    },
    onSnapshot() {},
    onTerminal() {
      assert.fail("Unexpected terminal event");
    },
    onSyncIssueChange() {},
    onStateChange() {},
  });

  controller.start();
  await flushMicrotasks();

  const sock1 = sockets[0];
  sock1.trigger("connect");
  const stalledSubAck = sock1.emitted.find((e) => e.event === "room:subscribe")?.args[0];
  assert.ok(stalledSubAck);

  // Fire the 4000ms subscribe timeout without invoking the ack callback.
  assert.equal(timers.runDelay(4_000), true);
  await flushMicrotasks();

  assert.equal(sock1.isDisconnected(), true);
  assert.equal(controller.getState().connectionState, "fallback");
  assert.equal(resolveMemberPresence(controller.getState(), "alice"), "unknown");
  assert.ok(snapshotFetches >= 1);

  // A late ack from the timed-out socket must be ignored completely.
  stalledSubAck({
    ok: true,
    data: {
      roomCode: "K7M9P2",
      presenceSeq: 1,
      members: { alice: "online" },
      bridgeHealthy: true,
      serverTimeMs: Date.now(),
    },
  });
  assert.equal(controller.getState().connectionState, "fallback");

  // Reconnect timer fires and mints a fresh ticket (#2).
  assert.equal(timers.runDelay(1_000), true);
  await flushMicrotasks();
  assert.deepEqual(usedTokens, ["sub-timeout-ticket-1", "sub-timeout-ticket-2"]);

  controller.stop();
  assert.equal(timers.scheduled.size, 0);
});
