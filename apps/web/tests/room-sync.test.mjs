import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export{}", shortCircuit: true };
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  areRoomSnapshotsEqual,
  createHostSettingsDraft,
  nextPollDelayMs,
  parseRoomPollResponse,
  reconcileHostSettingsDraft,
  ROOM_POLL_INTERVAL_MS,
  ROOM_POLL_MAX_BACKOFF_MS,
  ROOM_POLL_TIMEOUT_MS,
  updateHostSettingsDraftField,
  validateConfirmDialog,
} = await import("../src/lib/rooms/sync.ts");
const { createRoomPoller } = await import("../src/lib/rooms/poller.ts");

function makeSnapshot(overrides = {}) {
  const members = overrides.members ?? [
    {
      userId: "host",
      username: "alice",
      displayName: "Alice",
      avatar: "robot",
      hasCustomAvatar: false,
      language: "typescript",
      skillClassification: "intermediate",
      isHost: true,
      isReady: false,
      joinedAt: "2026-12-24T12:00:00.000Z",
    },
    {
      userId: "guest",
      username: "bob",
      displayName: "Bob",
      avatar: "fox",
      hasCustomAvatar: false,
      language: "python",
      skillClassification: "beginner",
      isHost: false,
      isReady: false,
      joinedAt: "2026-12-24T12:01:00.000Z",
    },
  ];
  return {
    id: "room-1",
    code: "K7M9P2",
    formattedCode: "K7M-9P2",
    name: "Friday Arena",
    mode: "rush",
    status: "waiting",
    maxPlayers: 4,
    minPlayers: 2,
    version: 1,
    hostUserId: "host",
    startedAt: null,
    closedAt: null,
    expiresAt: "2026-12-24T14:00:00.000Z",
    members,
    viewer: { userId: "host", isHost: true, isReady: false },
    canStart: false,
    startBlocker: "players_not_ready",
    ...overrides,
  };
}

function createFakeTimers() {
  let nextId = 1;
  let now = 0;
  const timers = new Map();

  return {
    setTimeout(fn, delay = 0) {
      const id = nextId++;
      timers.set(id, { fn, runAt: now + delay, delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    pendingCount() {
      return timers.size;
    },
    pendingDelays() {
      return [...timers.values()].map((entry) => entry.delay);
    },
    async advanceBy(ms) {
      const target = now + ms;
      while (true) {
        let nextEntry = null;
        let nextKey = null;
        for (const [id, entry] of timers) {
          if (entry.runAt <= target && (!nextEntry || entry.runAt < nextEntry.runAt)) {
            nextEntry = entry;
            nextKey = id;
          }
        }
        if (!nextEntry) break;
        timers.delete(nextKey);
        now = nextEntry.runAt;
        nextEntry.fn();
        await Promise.resolve();
        await Promise.resolve();
      }
      now = target;
    },
  };
}

function jsonResponse(status, body) {
  return {
    status,
    async json() {
      if (body instanceof Error) throw body;
      return body;
    },
  };
}

test("snapshot equality skips no-op TTL changes and detects meaningful changes", () => {
  const base = makeSnapshot();
  const sameDifferentExpiry = makeSnapshot({ expiresAt: "2026-12-24T15:00:00.000Z" });
  assert.equal(areRoomSnapshotsEqual(base, sameDifferentExpiry), true);

  assert.equal(areRoomSnapshotsEqual(base, makeSnapshot({ name: "Renamed" })), false);
  assert.equal(areRoomSnapshotsEqual(base, makeSnapshot({ status: "in_progress" })), false);
  assert.equal(
    areRoomSnapshotsEqual(
      base,
      makeSnapshot({
        members: [base.members[0], { ...base.members[1], isReady: true }],
      }),
    ),
    false,
  );
});

test("parseRoomPollResponse classifies valid, terminal, and malformed responses safely", () => {
  const snap = makeSnapshot();
  assert.deepEqual(parseRoomPollResponse(200, { status: "ok", snapshot: snap }), {
    kind: "ok",
    snapshot: snap,
  });
  assert.deepEqual(parseRoomPollResponse(200, { status: "closed" }), { kind: "closed" });
  assert.deepEqual(parseRoomPollResponse(401, { status: "unauthorized" }), {
    kind: "unauthorized",
  });
  assert.deepEqual(parseRoomPollResponse(403, { status: "profile_required" }), {
    kind: "profile_required",
  });
  assert.deepEqual(parseRoomPollResponse(403, { status: "kicked" }), {
    kind: "access_revoked",
    reason: "kicked",
  });
  assert.deepEqual(parseRoomPollResponse(403, { status: "not_member" }), {
    kind: "access_revoked",
    reason: "not_member",
  });
  assert.deepEqual(parseRoomPollResponse(404, { status: "not_found" }), { kind: "not_found" });

  // Malformed or unexpected payloads never crash and become transient errors.
  for (const [status, body] of [
    [200, null],
    [200, { status: "ok", snapshot: { broken: true } }],
    [200, "not-json"],
    [403, null],
    [429, { status: "rate_limited" }],
    [500, { error: "boom" }],
    [503, null],
  ]) {
    assert.deepEqual(parseRoomPollResponse(status, body), { kind: "transient_error" });
  }
});

test("dirty host settings preserve edits, sync untouched fields, and flag external conflicts", () => {
  const initial = { name: "Friday Arena", mode: "rush", maxPlayers: 4 };
  let draft = createHostSettingsDraft(initial);

  // Host edits name only.
  draft = updateHostSettingsDraftField(draft, "name", "My Draft Name");
  assert.equal(draft.dirty.name, true);
  assert.equal(draft.dirty.mode, false);
  assert.equal(draft.conflict, false);

  // External change updates untouched mode & maxPlayers -> adopted cleanly without conflict.
  draft = reconcileHostSettingsDraft(draft, { name: "Friday Arena", mode: "hunt", maxPlayers: 6 });
  assert.equal(draft.values.name, "My Draft Name");
  assert.equal(draft.values.mode, "hunt");
  assert.equal(draft.values.maxPlayers, 6);
  assert.equal(draft.conflict, false);

  // External change modifies dirty name -> preserves draft and flags conflict.
  draft = reconcileHostSettingsDraft(draft, { name: "External Name", mode: "hunt", maxPlayers: 6 });
  assert.equal(draft.values.name, "My Draft Name");
  assert.equal(draft.base.name, "External Name");
  assert.equal(draft.conflict, true);

  // Deliberate reset clears conflict and loads latest server values.
  const reset = createHostSettingsDraft({ name: "External Name", mode: "hunt", maxPlayers: 6 });
  assert.equal(reset.values.name, "External Name");
  assert.equal(reset.conflict, false);
  assert.deepEqual(reset.dirty, { name: false, mode: false, maxPlayers: false });
});

test("validateConfirmDialog invalidates dialogs when target leaves, host changes, or room stages", () => {
  const snap = makeSnapshot();
  const guest = snap.members[1];

  assert.deepEqual(validateConfirmDialog({ kind: "kick", member: guest }, snap), { valid: true });
  assert.deepEqual(validateConfirmDialog({ kind: "transfer", member: guest }, snap), {
    valid: true,
  });
  assert.deepEqual(validateConfirmDialog({ kind: "close" }, snap), { valid: true });

  // Target left the room.
  const withoutGuest = makeSnapshot({ members: [snap.members[0]] });
  const leftResult = validateConfirmDialog({ kind: "kick", member: guest }, withoutGuest);
  assert.equal(leftResult.valid, false);
  assert.match(leftResult.reason, /no longer in the room/);

  // Viewer lost host role.
  const lostHost = makeSnapshot({ viewer: { userId: "host", isHost: false, isReady: false } });
  const hostResult = validateConfirmDialog({ kind: "close" }, lostHost);
  assert.equal(hostResult.valid, false);
  assert.match(hostResult.reason, /no longer the host/);

  // Room moved to staged (in_progress): kick/transfer invalid, close remains valid for host.
  const staged = makeSnapshot({ status: "in_progress" });
  assert.equal(validateConfirmDialog({ kind: "kick", member: guest }, staged).valid, false);
  assert.deepEqual(validateConfirmDialog({ kind: "close" }, staged), { valid: true });
});

test("poller schedules at 2.5s, prevents overlapping/duplicate cycles, and rejects stale responses", async () => {
  const timers = createFakeTimers();
  let seq = 0;
  let mutating = false;
  let fetchCount = 0;
  let resolveFetch = null;
  const snapshots = [];

  const poller = createRoomPoller({
    url: "/api/rooms/K7M9P2",
    setTimeoutImpl: timers.setTimeout,
    clearTimeoutImpl: timers.clearTimeout,
    isMutating: () => mutating,
    getSeq: () => seq,
    fetchImpl: () => {
      fetchCount += 1;
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    },
    onSnapshot: (snap) => snapshots.push(snap),
    onTerminal: () => assert.fail("Unexpected terminal outcome"),
    onSyncIssueChange: () => {},
  });

  poller.start();
  // Calling start / resumeAfterMutation / handleOnline repeatedly must never create duplicate timers.
  poller.start();
  poller.resumeAfterMutation();
  assert.equal(timers.pendingCount(), 1);
  assert.deepEqual(timers.pendingDelays(), [ROOM_POLL_INTERVAL_MS]);

  // First poll fires at 2.5s.
  await timers.advanceBy(ROOM_POLL_INTERVAL_MS);
  assert.equal(fetchCount, 1);

  // While fetch is in flight, online / visibilitychange / resumeAfterMutation cannot overlap.
  poller.handleOnline();
  poller.handleVisibilityChange();
  poller.resumeAfterMutation();
  assert.equal(fetchCount, 1);

  // Advance seq mid-flight to simulate a local mutation completing before the stale poll resolves.
  seq += 1;
  resolveFetch(jsonResponse(200, { status: "ok", snapshot: makeSnapshot({ name: "Stale" }) }));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(snapshots.length, 0);

  // Next poll fires after another 2.5s and applies fresh snapshot.
  await timers.advanceBy(ROOM_POLL_INTERVAL_MS);
  assert.equal(fetchCount, 2);
  resolveFetch(jsonResponse(200, { status: "ok", snapshot: makeSnapshot({ name: "Fresh" }) }));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].name, "Fresh");

  poller.stop();
  assert.equal(timers.pendingCount(), 0);
});

test("poller aborts stalled requests on timeout, backs off on failures, and recovers cleanly", async () => {
  const timers = createFakeTimers();
  let attempt = 0;
  let abortedCount = 0;
  const issues = [];
  const snapshots = [];

  const poller = createRoomPoller({
    url: "/api/rooms/K7M9P2",
    setTimeoutImpl: timers.setTimeout,
    clearTimeoutImpl: timers.clearTimeout,
    isMutating: () => false,
    getSeq: () => 0,
    fetchImpl: (_url, init) => {
      attempt += 1;
      if (attempt === 1) {
        // Stall until timeout aborts the signal.
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () => {
            abortedCount += 1;
            reject(new Error("Aborted"));
          });
        });
      }
      if (attempt === 2) {
        // Malformed JSON response triggers second failure & sync banner.
        return Promise.resolve(jsonResponse(200, new SyntaxError("Bad JSON")));
      }
      // Third attempt recovers cleanly.
      return Promise.resolve(jsonResponse(200, { status: "ok", snapshot: makeSnapshot() }));
    },
    onSnapshot: (snap) => snapshots.push(snap),
    onTerminal: () => assert.fail("Unexpected terminal outcome"),
    onSyncIssueChange: (issue) => issues.push(issue),
  });

  poller.start();
  await timers.advanceBy(ROOM_POLL_INTERVAL_MS);
  assert.equal(attempt, 1);
  assert.equal(abortedCount, 0);

  // Request timeout aborts stalled request and schedules first backoff (5000ms).
  await timers.advanceBy(ROOM_POLL_TIMEOUT_MS);
  assert.equal(abortedCount, 1);
  assert.deepEqual(timers.pendingDelays(), [nextPollDelayMs(1)]);
  assert.equal(issues.length, 0);

  // Second failure (malformed JSON) surfaces sync banner and backs off to 10000ms cap.
  await timers.advanceBy(nextPollDelayMs(1));
  assert.equal(attempt, 2);
  assert.equal(nextPollDelayMs(2), ROOM_POLL_MAX_BACKOFF_MS);
  assert.deepEqual(timers.pendingDelays(), [ROOM_POLL_MAX_BACKOFF_MS]);
  assert.match(issues.at(-1), /Connection issue/);

  // Third attempt succeeds, clears banner, and restores 2.5s interval.
  await timers.advanceBy(ROOM_POLL_MAX_BACKOFF_MS);
  assert.equal(attempt, 3);
  assert.equal(snapshots.length, 1);
  assert.equal(issues.at(-1), null);
  assert.deepEqual(timers.pendingDelays(), [ROOM_POLL_INTERVAL_MS]);

  poller.stop();
});

test("poller pauses in hidden tabs, resumes on visibility, and halts permanently on terminal states", async () => {
  const timers = createFakeTimers();
  let hidden = false;
  let fetchCount = 0;
  let nextResponse = jsonResponse(200, { status: "ok", snapshot: makeSnapshot() });
  const terminals = [];

  const poller = createRoomPoller({
    url: "/api/rooms/K7M9P2",
    setTimeoutImpl: timers.setTimeout,
    clearTimeoutImpl: timers.clearTimeout,
    isHidden: () => hidden,
    isMutating: () => false,
    getSeq: () => 0,
    fetchImpl: () => {
      fetchCount += 1;
      return Promise.resolve(nextResponse);
    },
    onSnapshot: () => {},
    onTerminal: (outcome) => terminals.push(outcome),
    onSyncIssueChange: () => {},
  });

  poller.start();
  // Hide tab -> timer cleared, zero polls while hidden.
  hidden = true;
  poller.handleVisibilityChange();
  assert.equal(timers.pendingCount(), 0);
  await timers.advanceBy(20_000);
  assert.equal(fetchCount, 0);

  // Return to visible -> immediate poll fires.
  hidden = false;
  poller.handleVisibilityChange();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(fetchCount, 1);

  // Next poll returns 401 unauthorized -> permanently stopped; no event can restart it.
  nextResponse = jsonResponse(401, { status: "unauthorized" });
  await timers.advanceBy(ROOM_POLL_INTERVAL_MS);
  assert.equal(fetchCount, 2);
  assert.deepEqual(terminals, [{ kind: "unauthorized" }]);
  assert.equal(poller.isStopped(), true);
  assert.equal(timers.pendingCount(), 0);

  // Attempt all possible restart triggers -> zero further fetches or timers.
  poller.start();
  poller.resumeAfterMutation();
  poller.handleOnline();
  poller.handleVisibilityChange();
  await timers.advanceBy(20_000);
  assert.equal(fetchCount, 2);
  assert.equal(timers.pendingCount(), 0);
});
