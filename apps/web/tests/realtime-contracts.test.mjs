import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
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
  clockSyncRequestSchema,
  clockSyncResponseSchema,
  computeClockOffsetMs,
  pgRoomNotificationSchema,
  PRESENCE_STATUSES,
  REALTIME_PG_CHANNEL,
  REALTIME_TICKET_TTL_MS,
  roomBridgeStatusEventSchema,
  roomPresenceEventSchema,
  roomSubscribedAckSchema,
} = await import("../../../packages/realtime-contracts/src/index.ts");

const {
  createTicketReplayGuard,
  isValidRealtimeSecret,
  mintRealtimeTicket,
  resolveAllowedRealtimeOrigins,
  verifyRealtimeTicket,
} = await import("../../../packages/realtime-contracts/src/tickets.ts");

const TEST_SECRET = "a".repeat(48);

test("realtime contracts enforce strict schemas, independent presenceSeq, and unknown presence", () => {
  assert.equal(REALTIME_PG_CHANNEL, "outcode_room_events");
  assert.deepEqual([...PRESENCE_STATUSES], ["online", "reconnecting", "offline", "unknown"]);

  const notif = pgRoomNotificationSchema.parse({
    roomCode: "K7M9P2",
    version: 3,
    type: "member_kicked",
    actorUserId: "alice",
    targetUserId: "bob",
    emittedAtMs: 1_700_000_000_000,
  });
  assert.equal(notif.version, 3);

  // Reject PII or unexpected fields on PostgreSQL NOTIFY payloads.
  assert.equal(
    pgRoomNotificationSchema.safeParse({
      ...notif,
      email: "alice@example.com",
    }).success,
    false,
  );
  assert.equal(
    pgRoomNotificationSchema.safeParse({
      ...notif,
      avatarFile: "secret.webp",
    }).success,
    false,
  );
  assert.equal(
    pgRoomNotificationSchema.safeParse({
      ...notif,
      version: 0,
    }).success,
    false,
  );

  // Presence uses independent presenceSeq and supports "unknown" for unavailable presence.
  const presence = roomPresenceEventSchema.parse({
    roomCode: "K7M9P2",
    presenceSeq: 0,
    members: { alice: "online", bob: "reconnecting", carol: "unknown" },
  });
  assert.equal(presence.members.carol, "unknown");
  assert.equal(roomBridgeStatusEventSchema.safeParse({ healthy: false }).success, true);
  assert.equal(
    roomSubscribedAckSchema.safeParse({
      roomCode: "K7M9P2",
      presenceSeq: 1,
      members: { alice: "online" },
      bridgeHealthy: true,
      serverTimeMs: 1_700_000_000_000,
    }).success,
    true,
  );
});

test("computeClockOffsetMs accounts for round-trip latency symmetrically", () => {
  // Server is +500ms ahead of client; 40ms uplink, 10ms server processing, 40ms downlink (RTT = 80ms).
  const t0 = 1_000;
  const t1 = 1_540; // serverReceivedAtMs
  const t2 = 1_550; // serverSentAtMs
  const t3 = 1_090; // clientReceivedAtMs
  assert.equal(clockSyncRequestSchema.safeParse({ clientSentAtMs: t0 }).success, true);
  assert.equal(
    clockSyncResponseSchema.safeParse({
      clientSentAtMs: t0,
      serverReceivedAtMs: t1,
      serverSentAtMs: t2,
    }).success,
    true,
  );
  assert.deepEqual(computeClockOffsetMs(t0, t1, t2, t3), {
    offsetMs: 500,
    rttMs: 80,
  });
});

test("HMAC realtime tickets verify signature, expiry, strict payload, and single-use replay guard", () => {
  assert.equal(isValidRealtimeSecret("too-short"), false);
  assert.equal(isValidRealtimeSecret(TEST_SECRET), true);
  assert.throws(() =>
    mintRealtimeTicket({
      userId: "alice",
      sessionId: "sess-1",
      roomCode: "K7M9P2",
      secret: "short",
    }),
  );

  const now = 1_700_000_000_000;
  const minted = mintRealtimeTicket({
    userId: "alice",
    sessionId: "sess-1",
    roomCode: "K7M9P2",
    secret: TEST_SECRET,
    nowMs: now,
  });
  assert.equal(minted.payload.exp, now + REALTIME_TICKET_TTL_MS);

  const verified = verifyRealtimeTicket(minted.token, TEST_SECRET, now + 5_000);
  assert.equal(verified.ok, true);
  assert.deepEqual(verified.payload, minted.payload);

  // Tampered signature (middle byte and non-canonical trailing base64url char) or wrong secret fails.
  assert.deepEqual(verifyRealtimeTicket(minted.token, "b".repeat(48), now), {
    ok: false,
    reason: "invalid_signature",
  });
  const [payloadPart, sigPart] = minted.token.split(".");
  const flippedMiddle =
    sigPart.slice(0, 10) + (sigPart[10] === "A" ? "B" : "A") + sigPart.slice(11);
  assert.deepEqual(verifyRealtimeTicket(`${payloadPart}.${flippedMiddle}`, TEST_SECRET, now), {
    ok: false,
    reason: "invalid_signature",
  });
  const flippedTail = sigPart.slice(0, -1) + (sigPart.endsWith("A") ? "B" : "A");
  assert.deepEqual(verifyRealtimeTicket(`${payloadPart}.${flippedTail}`, TEST_SECRET, now), {
    ok: false,
    reason: "invalid_signature",
  });

  // Malformed and expired tokens fail.
  assert.deepEqual(verifyRealtimeTicket("not-a-valid-token", TEST_SECRET, now), {
    ok: false,
    reason: "malformed",
  });
  assert.deepEqual(verifyRealtimeTicket(minted.token, TEST_SECRET, now + REALTIME_TICKET_TTL_MS), {
    ok: false,
    reason: "expired",
  });

  // Single-use JTI replay guard allows first consumption, blocks replay, and fails closed at capacity.
  const guard = createTicketReplayGuard(3);
  assert.equal(guard.consume("already-expired", now, now), false);
  assert.equal(guard.consume(minted.payload.jti, minted.payload.exp, now), true);
  assert.equal(guard.consume(minted.payload.jti, minted.payload.exp, now + 1_000), false);

  assert.equal(guard.consume("jti-2", now + 5_000, now), true);
  assert.equal(guard.consume("jti-3", now + 5_000, now), true);
  assert.equal(guard.size(), 3);

  // At capacity with unexpired JTIs: fail closed without evicting active entries.
  assert.equal(guard.consume("jti-overflow", now + 20_000, now + 1_000), false);
  assert.equal(guard.size(), 3);
  assert.equal(guard.consume(minted.payload.jti, minted.payload.exp, now + 1_000), false);

  // Once entries expire, pruning restores capacity cleanly.
  assert.equal(guard.consume("jti-4", now + 50_000, now + 35_000), true);
  assert.equal(guard.size(), 1);
});

test("resolveAllowedRealtimeOrigins expands loopback defaults and appends valid configured origins", () => {
  assert.deepEqual(
    resolveAllowedRealtimeOrigins({
      baseUrl: "http://127.0.0.1:3000",
    }).sort(),
    ["http://127.0.0.1:3000", "http://[::1]:3000", "http://localhost:3000"],
  );

  assert.deepEqual(
    resolveAllowedRealtimeOrigins({
      baseUrl: "http://127.0.0.1:3000",
      configuredOrigins: "https://outcode.example.com, invalid-url, https://staging.example.com/",
    }).sort(),
    [
      "http://127.0.0.1:3000",
      "http://[::1]:3000",
      "http://localhost:3000",
      "https://outcode.example.com",
      "https://staging.example.com",
    ],
  );
});
