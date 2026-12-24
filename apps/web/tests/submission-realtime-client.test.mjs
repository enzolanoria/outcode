import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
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
      context.parentURL?.includes("/packages/realtime-contracts/src/")
    ) {
      return nextResolve(specifier.slice(0, -3) + ".ts", context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const { createSubmissionRealtimeClient } = await import("../src/lib/execution/realtime-client.ts");

function makeSnapshot(overrides = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    problemId: "22222222-2222-4222-8222-222222222222",
    problemSlug: "pair-signal",
    problemTitle: "Pair Signal",
    problemVersion: 1,
    kind: "submit",
    language: "python",
    status: "queued",
    verdict: null,
    statusSeq: 1,
    executionMode: "mock",
    isSimulated: true,
    passedCount: 0,
    totalCount: 0,
    hiddenSummary: { total: 0, passed: 0 },
    runtimeMs: null,
    memoryKb: null,
    compileOutput: null,
    customInput: null,
    publicCaseResults: [],
    createdAt: "2026-12-24T00:00:00.000Z",
    completedAt: null,
    ...overrides,
  };
}

function createFakeSocket() {
  const listeners = new Map();
  const emitted = [];
  let disconnected = false;
  return {
    connected: true,
    emitted,
    isDisconnected: () => disconnected,
    on(event, fn) {
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
    },
    emit(event, ...args) {
      emitted.push({ event, args });
    },
    trigger(event, ...args) {
      for (const fn of listeners.get(event) ?? []) {
        fn(...args);
      }
    },
    disconnect() {
      disconnected = true;
      this.connected = false;
    },
    removeAllListeners() {
      listeners.clear();
    },
  };
}

test("submission realtime client subscribes before fetching, rejects stale updates, and stops on terminal state", async () => {
  const order = [];
  const snapshots = [];
  const transports = [];
  let fakeSocket;

  const responses = [
    makeSnapshot({ status: "running", statusSeq: 2 }),
    // Simulate a stale out-of-order HTTP response arriving after a higher statusSeq.
    makeSnapshot({ status: "queued", statusSeq: 1 }),
    makeSnapshot({
      status: "completed",
      verdict: "accepted",
      statusSeq: 3,
      passedCount: 8,
      totalCount: 8,
      hiddenSummary: { total: 5, passed: 5 },
      completedAt: "2026-12-24T00:00:02.000Z",
    }),
  ];
  let fetchIndex = 0;

  const client = createSubmissionRealtimeClient({
    submissionId: "11111111-1111-4111-8111-111111111111",
    initialSnapshot: makeSnapshot({ status: "queued", statusSeq: 1 }),
    fetchUserTicket: async () => ({
      kind: "ok",
      token: "tok",
      url: "http://127.0.0.1:4001",
      userId: "alice",
    }),
    fetchSubmission: async () => {
      order.push("fetch");
      const next = responses[Math.min(fetchIndex++, responses.length - 1)];
      return { kind: "ok", submission: next };
    },
    createSocket: () => {
      fakeSocket = createFakeSocket();
      return fakeSocket;
    },
    onSnapshot: (snap) => snapshots.push(snap),
    onTransportChange: (mode) => transports.push(mode),
    fallbackPollMs: 30,
  });

  client.start();
  await delay(10);
  assert.ok(fakeSocket);
  fakeSocket.trigger("connect");

  // user:subscribe must occur BEFORE the first HTTP snapshot fetch.
  const subCall = fakeSocket.emitted.find((e) => e.event === "user:subscribe");
  assert.ok(subCall);
  order.push("subscribe");
  assert.equal(order.indexOf("fetch"), -1);

  subCall.args[0]({
    ok: true,
    data: { userId: "alice", bridgeHealthy: true, serverTimeMs: Date.now() },
  });
  await delay(15);

  assert.deepEqual(order.slice(0, 2), ["subscribe", "fetch"]);
  assert.equal(transports.at(-1), "realtime");
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].status, "running");

  // Stale notification (statusSeq 1 < 2) must be ignored without triggering a fetch.
  const fetchCountBeforeStale = fetchIndex;
  fakeSocket.trigger("submission:updated", {
    submissionId: "11111111-1111-4111-8111-111111111111",
    problemId: "22222222-2222-4222-8222-222222222222",
    kind: "submit",
    status: "queued",
    verdict: null,
    statusSeq: 1,
    isSimulated: true,
    emittedAtMs: Date.now(),
  });
  await delay(10);
  assert.equal(fetchIndex, fetchCountBeforeStale);

  // Stale HTTP response (statusSeq 1) must be discarded; subsequent completion (statusSeq 3) accepted & stops client.
  await client.requestAuthoritativeFetch();
  assert.equal(snapshots.length, 1);

  fakeSocket.trigger("submission:updated", {
    submissionId: "11111111-1111-4111-8111-111111111111",
    problemId: "22222222-2222-4222-8222-222222222222",
    kind: "submit",
    status: "completed",
    verdict: "accepted",
    statusSeq: 3,
    isSimulated: true,
    emittedAtMs: Date.now(),
  });
  await delay(15);

  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[1].status, "completed");
  assert.equal(client.getState().terminalReached, true);
  assert.equal(fakeSocket.isDisconnected(), true);
});

test("submission realtime client falls back to HTTP polling on unavailable realtime or degraded bridge", async () => {
  const snapshots = [];
  const transports = [];
  let calls = 0;

  const client = createSubmissionRealtimeClient({
    submissionId: "11111111-1111-4111-8111-111111111111",
    fetchUserTicket: async () => ({ kind: "unavailable" }),
    fetchSubmission: async () => {
      calls += 1;
      if (calls < 2) {
        return { kind: "ok", submission: makeSnapshot({ status: "running", statusSeq: 2 }) };
      }
      return {
        kind: "ok",
        submission: makeSnapshot({
          status: "completed",
          verdict: "wrong_answer",
          statusSeq: 3,
          completedAt: "2026-12-24T00:00:03.000Z",
        }),
      };
    },
    onSnapshot: (snap) => snapshots.push(snap),
    onTransportChange: (mode) => transports.push(mode),
    fallbackPollMs: 25,
  });

  client.start();
  await delay(100);
  assert.equal(transports.at(-1), "fallback");
  assert.equal(snapshots.at(-1)?.status, "completed");
  assert.equal(snapshots.at(-1)?.verdict, "wrong_answer");
  assert.equal(client.getState().terminalReached, true);
  client.stop();
});

test("submission realtime client retries after transient/lagging fetches and reconciles silently missed notifications", async () => {
  // Case A: Notification arrives (statusSeq=1001), first fetch fails transiently, second lags (statusSeq=2), third recovers (1001).
  const snapshotsA = [];
  let fakeSocketA;
  const sequenceA = [
    { kind: "ok", submission: makeSnapshot({ status: "running", statusSeq: 2 }) },
    { kind: "transient_error" },
    { kind: "ok", submission: makeSnapshot({ status: "running", statusSeq: 2 }) },
    {
      kind: "ok",
      submission: makeSnapshot({
        status: "completed",
        verdict: "accepted",
        statusSeq: 1001,
        completedAt: "2026-12-24T00:00:05.000Z",
      }),
    },
  ];
  let idxA = 0;

  const clientA = createSubmissionRealtimeClient({
    submissionId: "11111111-1111-4111-8111-111111111111",
    fetchUserTicket: async () => ({
      kind: "ok",
      token: "tok",
      url: "http://127.0.0.1:4001",
      userId: "alice",
    }),
    fetchSubmission: async () => sequenceA[Math.min(idxA++, sequenceA.length - 1)],
    createSocket: () => {
      fakeSocketA = createFakeSocket();
      return fakeSocketA;
    },
    onSnapshot: (snap) => snapshotsA.push(snap),
    fallbackPollMs: 20,
    reconcileHeartbeatMs: 5_000,
  });

  clientA.start();
  await delay(10);
  fakeSocketA.trigger("connect");
  fakeSocketA.emitted
    .find((e) => e.event === "user:subscribe")
    .args[0]({
      ok: true,
      data: { userId: "alice", bridgeHealthy: true, serverTimeMs: Date.now() },
    });
  await delay(15);

  fakeSocketA.trigger("submission:updated", {
    submissionId: "11111111-1111-4111-8111-111111111111",
    problemId: "22222222-2222-4222-8222-222222222222",
    kind: "submit",
    status: "completed",
    verdict: "accepted",
    statusSeq: 1001,
    isSimulated: true,
    emittedAtMs: Date.now(),
  });
  await delay(120);

  assert.equal(snapshotsA.at(-1)?.status, "completed");
  assert.equal(snapshotsA.at(-1)?.statusSeq, 1001);
  assert.equal(clientA.getState().terminalReached, true);

  // Case B: Silently missed notification on a healthy socket reconciles via reconcileHeartbeatMs.
  const snapshotsB = [];
  let fakeSocketB;
  let callsB = 0;

  const clientB = createSubmissionRealtimeClient({
    submissionId: "11111111-1111-4111-8111-111111111111",
    fetchUserTicket: async () => ({
      kind: "ok",
      token: "tok",
      url: "http://127.0.0.1:4001",
      userId: "alice",
    }),
    fetchSubmission: async () => {
      callsB += 1;
      if (callsB === 1) {
        return { kind: "ok", submission: makeSnapshot({ status: "running", statusSeq: 2 }) };
      }
      return {
        kind: "ok",
        submission: makeSnapshot({
          status: "completed",
          verdict: "accepted",
          statusSeq: 1001,
          completedAt: "2026-12-24T00:00:06.000Z",
        }),
      };
    },
    createSocket: () => {
      fakeSocketB = createFakeSocket();
      return fakeSocketB;
    },
    onSnapshot: (snap) => snapshotsB.push(snap),
    fallbackPollMs: 5_000,
    reconcileHeartbeatMs: 25,
  });

  clientB.start();
  await delay(10);
  fakeSocketB.trigger("connect");
  fakeSocketB.emitted
    .find((e) => e.event === "user:subscribe")
    .args[0]({
      ok: true,
      data: { userId: "alice", bridgeHealthy: true, serverTimeMs: Date.now() },
    });
  await delay(90);

  assert.equal(snapshotsB.at(-1)?.status, "completed");
  assert.equal(clientB.getState().terminalReached, true);
  assert.equal(fakeSocketB.isDisconnected(), true);
});
