import assert from "node:assert/strict";
import { test } from "node:test";
import { createPresenceTracker } from "../dist/presence.js";
import { createFixedWindowLimiter } from "../dist/rate-limit.js";
import { resolveRealtimeConfig } from "../dist/config.js";

test("presence tracker handles multi-tab sockets, grace period, cancellation, and cleanup", () => {
  const events = [];
  const timers = new Map();
  let nextTimerId = 1;

  const tracker = createPresenceTracker({
    graceMs: 10_000,
    setTimeoutImpl(fn) {
      const id = nextTimerId++;
      timers.set(id, fn);
      return id;
    },
    clearTimeoutImpl(id) {
      timers.delete(id);
    },
    onPresenceChange(roomCode, snapshot) {
      events.push({ roomCode, ...snapshot });
    },
  });

  tracker.syncActiveMembers("K7M9P2", ["alice", "bob"]);

  // Alice connects tab 1 -> online (seq 1).
  tracker.connect("K7M9P2", "alice", "sock-a1");
  assert.equal(events.length, 1);
  assert.equal(events[0].presenceSeq, 1);
  assert.deepEqual(events[0].members, { alice: "online", bob: "offline" });

  // Alice connects tab 2 -> still online, no redundant broadcast.
  tracker.connect("K7M9P2", "alice", "sock-a2");
  assert.equal(events.length, 1);

  // Alice closes tab 1 -> still online because tab 2 is connected.
  tracker.disconnect("K7M9P2", "alice", "sock-a1");
  assert.equal(events.length, 1);
  assert.equal(timers.size, 0);

  // Alice closes tab 2 (last tab) -> reconnecting (seq 2) + grace timer scheduled.
  tracker.disconnect("K7M9P2", "alice", "sock-a2");
  assert.equal(events.length, 2);
  assert.equal(events[1].presenceSeq, 2);
  assert.deepEqual(events[1].members, { alice: "reconnecting", bob: "offline" });
  assert.equal(timers.size, 1);

  // Alice reconnects before grace timer fires -> timer canceled, back to online (seq 3).
  tracker.connect("K7M9P2", "alice", "sock-a3");
  assert.equal(timers.size, 0);
  assert.equal(events.length, 3);
  assert.equal(events[2].presenceSeq, 3);
  assert.deepEqual(events[2].members, { alice: "online", bob: "offline" });

  // Alice disconnects again and grace timer expires -> offline (seq 5).
  tracker.disconnect("K7M9P2", "alice", "sock-a3");
  assert.equal(events.length, 4);
  assert.equal(events[3].members.alice, "reconnecting");
  const [timerId, callback] = [...timers.entries()][0];
  timers.delete(timerId);
  callback();
  assert.equal(events.length, 5);
  assert.equal(events[4].presenceSeq, 5);
  assert.deepEqual(events[4].members, { alice: "offline", bob: "offline" });

  // Removing a member removes them from future snapshots and cancels any timer.
  tracker.connect("K7M9P2", "bob", "sock-b1");
  tracker.disconnect("K7M9P2", "bob", "sock-b1");
  assert.equal(timers.size, 1);
  tracker.removeMember("K7M9P2", "bob");
  assert.equal(timers.size, 0);
  assert.deepEqual(tracker.getSnapshot("K7M9P2").members, { alice: "offline" });

  // Clearing room cleans up state completely.
  tracker.clearRoom("K7M9P2");
  assert.equal(tracker.activeRoomCount(), 0);
});

test("fixed window limiter enforces limits and fails closed at key capacity", () => {
  const limiter = createFixedWindowLimiter({ windowMs: 1_000, max: 2, maxKeys: 2 });
  assert.equal(limiter.consume("ip-1", 100).allowed, true);
  assert.equal(limiter.consume("ip-1", 200).allowed, true);
  assert.equal(limiter.consume("ip-1", 300).allowed, false);
  assert.equal(limiter.consume("ip-2", 300).allowed, true);
  // At maxKeys with unexpired entries -> fail closed.
  assert.equal(limiter.consume("ip-3", 300).allowed, false);
  // After window expiry -> prunes and allows again.
  assert.equal(limiter.consume("ip-3", 1_500).allowed, true);
});

test("resolveRealtimeConfig validates required secrets and loopback origin defaults", () => {
  assert.throws(() => resolveRealtimeConfig({}));
  assert.throws(() =>
    resolveRealtimeConfig({
      DATABASE_URL: "postgresql://outcode:pw@127.0.0.1:5432/outcode",
      REALTIME_TOKEN_SECRET: "short",
    }),
  );

  const cfg = resolveRealtimeConfig({
    DATABASE_URL: "postgresql://outcode:pw@127.0.0.1:5432/outcode",
    REALTIME_TOKEN_SECRET: "a".repeat(48),
    BETTER_AUTH_URL: "http://127.0.0.1:3000",
    REALTIME_ALLOWED_ORIGINS: "https://play.outcode.example",
  });
  assert.equal(cfg.host, "127.0.0.1");
  assert.equal(cfg.port, 4001);
  assert.deepEqual(cfg.allowedOrigins.sort(), [
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
    "http://localhost:3000",
    "https://play.outcode.example",
  ]);
});
