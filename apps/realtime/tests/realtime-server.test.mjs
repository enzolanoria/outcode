import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL } from "node:url";
import pg from "pg";
import { io as createClient } from "socket.io-client";
import {
  computeClockOffsetMs,
  REALTIME_PG_CHANNEL,
  REALTIME_SESSION_PG_CHANNEL,
} from "@outcode/realtime-contracts";
import { mintRealtimeTicket } from "@outcode/realtime-contracts/tickets";
import { createRealtimeServer } from "../dist/server.js";

const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL;

function waitForEvent(socket, event, timeoutMs = 4_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    function handler(payload) {
      clearTimeout(timer);
      resolve(payload);
    }
    socket.once(event, handler);
  });
}

function connectSocket(url, { token, origin = "http://127.0.0.1:3000" }) {
  return new Promise((resolve, reject) => {
    const extraHeaders = {};
    if (origin !== null) extraHeaders.Origin = origin;
    const socket = createClient(url, {
      transports: ["websocket"],
      reconnection: false,
      auth: token !== undefined ? { token } : {},
      extraHeaders,
    });
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("Timed out connecting socket"));
    }, 4_000);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once("connect_error", (err) => {
      clearTimeout(timer);
      socket.close();
      reject(err);
    });
  });
}

function subscribeRoom(socket) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out on room:subscribe")), 4_000);
    socket.emit("room:subscribe", (res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

test(
  "Phase 05B realtime server security, isolation, presence, PG bridge recovery, clock sync, and revalidation",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local test PostgreSQL URL." },
  async (t) => {
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(databaseUrl).hostname));

    const secret = randomBytes(32).toString("hex");
    const allowedOrigin = "http://127.0.0.1:3000";
    const server = createRealtimeServer({
      host: "127.0.0.1",
      port: 0,
      databaseUrl,
      realtimeTokenSecret: secret,
      allowedOrigins: [allowedOrigin],
      maxSocketsPerUser: 2,
      maxSocketsPerIp: 25,
      handshakeRateWindowMs: 60_000,
      handshakeRateMaxPerIp: 100,
      idleRevalidateMs: 300,
      reconnectGraceMs: 180,
      replayGuardMaxEntries: 100,
    });

    const db = new pg.Client({ connectionString: databaseUrl });
    await db.connect();

    const createdUserIds = [];
    const openSockets = [];
    let url = "";

    async function seedPlayer(tag) {
      const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
      const userId = `rt05b_${tag}_${suffix}`;
      const sessionId = `sess_${tag}_${suffix}`;
      const email = `${userId}@example.com`;
      const username = `u_${tag}_${suffix}`.slice(0, 20);
      await db.query(
        'INSERT INTO "user" ("id","name","email","emailVerified","updatedAt") VALUES ($1,$2,$3,true,CURRENT_TIMESTAMP)',
        [userId, tag, email],
      );
      createdUserIds.push(userId);
      await db.query(
        'INSERT INTO "session" ("id","token","userId","expiresAt","updatedAt") VALUES ($1,$2,$3,CURRENT_TIMESTAMP + INTERVAL \'1 hour\',CURRENT_TIMESTAMP)',
        [sessionId, randomBytes(24).toString("hex"), userId],
      );
      await db.query(
        'INSERT INTO "player_profile" ("userId","username","displayName","avatar","language","updatedAt") VALUES ($1,$2,$3,\'robot\',\'typescript\',CURRENT_TIMESTAMP)',
        [userId, username, `Player ${tag}`],
      );
      return { userId, sessionId };
    }

    async function seedRoom(
      code,
      hostUserId,
      memberUserIds,
      { status = "waiting", expired = false } = {},
    ) {
      const roomId = randomUUID();
      await db.query(
        `INSERT INTO "room" ("id","code","name","mode","status","maxPlayers","version","hostUserId","closedAt","expiresAt","updatedAt")
         VALUES ($1,$2,$3,'rush',$4,4,1,$5,$6,CURRENT_TIMESTAMP + ($7::interval),CURRENT_TIMESTAMP)`,
        [
          roomId,
          code,
          `Room ${code}`,
          status,
          hostUserId,
          status === "closed" ? new Date() : null,
          expired ? "-5 minutes" : "2 hours",
        ],
      );
      const memberStatus = status === "closed" ? "left" : "active";
      for (const uid of memberUserIds) {
        await db.query(
          'INSERT INTO "room_member" ("id","roomId","userId","status","isReady","updatedAt") VALUES ($1,$2,$3,$4,false,CURRENT_TIMESTAMP)',
          [randomUUID(), roomId, uid, memberStatus],
        );
      }
      return roomId;
    }

    function mint(player, roomCode, opts = {}) {
      return mintRealtimeTicket({
        userId: player.userId,
        sessionId: player.sessionId,
        roomCode,
        secret,
        ...opts,
      }).token;
    }

    try {
      const bound = await server.start();
      url = `http://${bound.host}:${bound.port}`;

      const alice = await seedPlayer("alice");
      const bob = await seedPlayer("bob");
      const carol = await seedPlayer("carol");
      const dave = await seedPlayer("dave");

      const roomA = "RT5BA2";
      const roomB = "RT5BB3";
      const closedRoom = "RT5BC4";
      const expiredRoom = "RT5BD5";

      const roomAId = await seedRoom(roomA, alice.userId, [alice.userId, bob.userId]);
      await seedRoom(roomB, carol.userId, [carol.userId]);
      await seedRoom(closedRoom, dave.userId, [dave.userId], { status: "closed" });
      await seedRoom(expiredRoom, dave.userId, [dave.userId], { expired: true });

      await t.test(
        "health endpoint reports status without secrets and rejects unknown routes",
        async () => {
          const res = await globalThis.fetch(`${url}/health`);
          assert.equal(res.status, 200);
          assert.equal(res.headers.get("cache-control"), "no-store");
          const body = await res.json();
          assert.equal(body.ok, true);
          assert.equal(body.bridgeHealthy, true);
          assert.equal(typeof body.serverTimeMs, "number");

          const notFound = await globalThis.fetch(`${url}/unknown`);
          assert.equal(notFound.status, 404);
        },
      );

      await t.test(
        "rejects unauthenticated, forged, expired, replayed, wrong-origin, and unauthorized sockets",
        async () => {
          // Missing token
          await assert.rejects(connectSocket(url, { token: undefined }), /unauthorized/i);
          // Malformed token
          await assert.rejects(connectSocket(url, { token: "bad.token.parts" }), /unauthorized/i);
          // Forged secret
          const forged = mintRealtimeTicket({
            userId: alice.userId,
            sessionId: alice.sessionId,
            roomCode: roomA,
            secret: "z".repeat(48),
          }).token;
          await assert.rejects(connectSocket(url, { token: forged }), /unauthorized/i);
          // Expired ticket
          const expired = mint(alice, roomA, { nowMs: Date.now() - 60_000, ttlMs: 1_000 });
          await assert.rejects(connectSocket(url, { token: expired }), /unauthorized/i);
          // Unauthorized origin & missing origin
          await assert.rejects(
            connectSocket(url, { token: mint(alice, roomA), origin: "https://evil.example" }),
          );
          await assert.rejects(connectSocket(url, { token: mint(alice, roomA), origin: null }));
          // Non-member
          await assert.rejects(connectSocket(url, { token: mint(carol, roomA) }), /not_member/);
          // Closed and expired rooms
          await assert.rejects(
            connectSocket(url, { token: mint(dave, closedRoom) }),
            /room_closed/,
          );
          await assert.rejects(
            connectSocket(url, { token: mint(dave, expiredRoom) }),
            /room_expired/,
          );

          // Single-use ticket replay rejected
          const singleUse = mint(alice, roomA);
          const s1 = await connectSocket(url, { token: singleUse });
          openSockets.push(s1);
          await assert.rejects(connectSocket(url, { token: singleUse }), /ticket_replayed/);
          s1.close();
          await delay(40);
        },
      );

      await t.test(
        "enforces per-user max socket cap and multi-tab presence with grace window",
        async () => {
          const bobSock = await connectSocket(url, { token: mint(bob, roomA) });
          openSockets.push(bobSock);
          const bobSub = await subscribeRoom(bobSock);
          assert.equal(bobSub.ok, true);
          assert.equal(bobSub.data.roomCode, roomA);
          assert.equal(bobSub.data.bridgeHealthy, true);
          assert.equal(bobSub.data.members[bob.userId], "online");

          const aliceOnlinePromise = waitForEvent(bobSock, "room:presence");
          const aliceTab1 = await connectSocket(url, { token: mint(alice, roomA) });
          openSockets.push(aliceTab1);
          const p1 = await aliceOnlinePromise;
          assert.equal(p1.members[alice.userId], "online");

          // Second tab connects cleanly; 3rd tab hits maxSocketsPerUser (2).
          const aliceTab2 = await connectSocket(url, { token: mint(alice, roomA) });
          openSockets.push(aliceTab2);
          await assert.rejects(
            connectSocket(url, { token: mint(alice, roomA) }),
            /too_many_connections/,
          );

          // Closing 1 of 2 tabs must NOT mark Alice reconnecting or offline.
          let spuriousPresence = false;
          const watchSpurious = () => {
            spuriousPresence = true;
          };
          bobSock.on("room:presence", watchSpurious);
          aliceTab1.close();
          await delay(80);
          bobSock.off("room:presence", watchSpurious);
          assert.equal(spuriousPresence, false);

          // Closing Alice's last tab transitions to reconnecting, then offline after graceMs (180ms).
          const pReconnecting = waitForEvent(bobSock, "room:presence");
          aliceTab2.close();
          const reconEv = await pReconnecting;
          assert.equal(reconEv.members[alice.userId], "reconnecting");
          assert.ok(reconEv.presenceSeq > p1.presenceSeq);

          const pOffline = waitForEvent(bobSock, "room:presence");
          const offEv = await pOffline;
          assert.equal(offEv.members[alice.userId], "offline");
          assert.ok(offEv.presenceSeq > reconEv.presenceSeq);

          bobSock.close();
          await delay(40);
        },
      );

      await t.test(
        "enforces strict room isolation, PG NOTIFY delivery, kick/close eviction, and clock:sync",
        async () => {
          const aliceSock = await connectSocket(url, { token: mint(alice, roomA) });
          const bobSock = await connectSocket(url, { token: mint(bob, roomA) });
          const carolSock = await connectSocket(url, { token: mint(carol, roomB) });
          openSockets.push(aliceSock, bobSock, carolSock);

          await Promise.all([
            subscribeRoom(aliceSock),
            subscribeRoom(bobSock),
            subscribeRoom(carolSock),
          ]);

          // Clock sync returns valid RTT-compensated timestamps.
          const t0 = Date.now();
          const clockRes = await new Promise((resolve) =>
            aliceSock.emit("clock:sync", { clientSentAtMs: t0 }, resolve),
          );
          const t3 = Date.now();
          assert.equal(clockRes.ok, true);
          const { offsetMs, rttMs } = computeClockOffsetMs(
            t0,
            clockRes.data.serverReceivedAtMs,
            clockRes.data.serverSentAtMs,
            t3,
          );
          assert.ok(rttMs >= 0 && rttMs < 2_000);
          assert.ok(Math.abs(offsetMs) < 2_000);

          // Room A notification reaches Alice & Bob, NEVER Carol in Room B.
          let carolReceivedForeign = false;
          carolSock.on("room:changed", () => {
            carolReceivedForeign = true;
          });

          const aliceChanged = waitForEvent(aliceSock, "room:changed");
          const bobChanged = waitForEvent(bobSock, "room:changed");
          await db.query("SELECT pg_notify($1, $2)", [
            REALTIME_PG_CHANNEL,
            JSON.stringify({
              roomCode: roomA,
              version: 2,
              type: "ready_changed",
              actorUserId: bob.userId,
              emittedAtMs: Date.now(),
            }),
          ]);
          assert.deepEqual(await aliceChanged, {
            roomCode: roomA,
            version: 2,
            type: "ready_changed",
          });
          assert.deepEqual(await bobChanged, {
            roomCode: roomA,
            version: 2,
            type: "ready_changed",
          });
          await delay(60);
          assert.equal(carolReceivedForeign, false);

          // Kick notification delivers room:kicked to Bob, disconnects Bob, and updates Alice.
          const bobKicked = waitForEvent(bobSock, "room:kicked");
          const bobDisconnected = waitForEvent(bobSock, "disconnect");
          const aliceKickChange = waitForEvent(aliceSock, "room:changed");
          await db.query(
            'UPDATE "room_member" SET "status"=\'kicked\' WHERE "roomId"=$1 AND "userId"=$2',
            [roomAId, bob.userId],
          );
          await db.query("SELECT pg_notify($1, $2)", [
            REALTIME_PG_CHANNEL,
            JSON.stringify({
              roomCode: roomA,
              version: 3,
              type: "member_kicked",
              actorUserId: alice.userId,
              targetUserId: bob.userId,
              emittedAtMs: Date.now(),
            }),
          ]);
          assert.deepEqual(await bobKicked, { roomCode: roomA, version: 3 });
          await bobDisconnected;
          assert.equal((await aliceKickChange).type, "member_kicked");

          // Kicked Bob cannot reconnect with a fresh ticket.
          await assert.rejects(connectSocket(url, { token: mint(bob, roomA) }), /kicked/);

          // PG listener disconnect emits unhealthy bridge_status, then recovers with healthy + room:resync.
          const bridgeDown = waitForEvent(aliceSock, "room:bridge_status");
          await server.pgBridge.forceDisconnectForTest();
          assert.deepEqual(await bridgeDown, { healthy: false });

          const bridgeUp = waitForEvent(aliceSock, "room:bridge_status");
          const resync = waitForEvent(aliceSock, "room:resync");
          assert.deepEqual(await bridgeUp, { healthy: true });
          assert.deepEqual(await resync, { roomCode: roomA });

          // Session revocation notification immediately disconnects Carol in Room B.
          const carolDisconnected = waitForEvent(carolSock, "disconnect");
          await db.query("SELECT pg_notify($1, $2)", [
            REALTIME_SESSION_PG_CHANNEL,
            JSON.stringify({
              type: "session_revoked",
              sessionId: carol.sessionId,
              userId: carol.userId,
              emittedAtMs: Date.now(),
            }),
          ]);
          await carolDisconnected;

          // Direct DB session deletion (without NOTIFY) disconnects Alice via bounded periodic revalidation.
          const aliceDisconnected = waitForEvent(aliceSock, "disconnect");
          await db.query('DELETE FROM "session" WHERE "id"=$1', [alice.sessionId]);
          await aliceDisconnected;

          // Room close notification emits room:closed and disconnects active members.
          const eve = await seedPlayer("eve");
          const closingRoom = "RT5BE6";
          await seedRoom(closingRoom, eve.userId, [eve.userId]);
          const eveSock = await connectSocket(url, { token: mint(eve, closingRoom) });
          openSockets.push(eveSock);
          await subscribeRoom(eveSock);

          const eveClosed = waitForEvent(eveSock, "room:closed");
          const eveDisconnected = waitForEvent(eveSock, "disconnect");
          await db.query("SELECT pg_notify($1, $2)", [
            REALTIME_PG_CHANNEL,
            JSON.stringify({
              roomCode: closingRoom,
              version: 2,
              type: "room_closed",
              actorUserId: eve.userId,
              emittedAtMs: Date.now(),
            }),
          ]);
          assert.deepEqual(await eveClosed, {
            roomCode: closingRoom,
            version: 2,
            reason: "closed",
          });
          await eveDisconnected;
        },
      );

      await t.test("enforces per-IP handshake rate limit cleanly", async () => {
        const rateLimitedServer = createRealtimeServer({
          host: "127.0.0.1",
          port: 0,
          databaseUrl,
          realtimeTokenSecret: secret,
          allowedOrigins: [allowedOrigin],
          maxSocketsPerUser: 6,
          maxSocketsPerIp: 20,
          handshakeRateWindowMs: 60_000,
          handshakeRateMaxPerIp: 2,
          idleRevalidateMs: 60_000,
          reconnectGraceMs: 10_000,
          replayGuardMaxEntries: 100,
        });
        try {
          const boundRl = await rateLimitedServer.start();
          const rlUrl = `http://${boundRl.host}:${boundRl.port}`;
          const frank = await seedPlayer("frank");
          const rlRoom = "RT5BF7";
          await seedRoom(rlRoom, frank.userId, [frank.userId]);

          const s1 = await connectSocket(rlUrl, { token: mint(frank, rlRoom) });
          const s2 = await connectSocket(rlUrl, { token: mint(frank, rlRoom) });
          openSockets.push(s1, s2);
          // 3rd handshake from same IP within window is rejected by allowRequest rate limit.
          await assert.rejects(connectSocket(rlUrl, { token: mint(frank, rlRoom) }));
          s1.close();
          s2.close();
        } finally {
          await rateLimitedServer.stop();
        }
      });

      await t.test(
        "audit regressions: concurrent per-user/per-IP caps, zero spurious reconnecting frames, and clean subscribe race rejection",
        async () => {
          // 1. Concurrent per-user cap (maxSocketsPerUser = 2): 6 simultaneous handshakes admit at most 2,
          //    and pending reservations are released cleanly so subsequent connections succeed after close.
          const grace = await seedPlayer("grace");
          const heidi = await seedPlayer("heidi");
          const ivan = await seedPlayer("ivan");
          const regRoom = "AUD5R2";
          const regRoomId = await seedRoom(regRoom, grace.userId, [
            grace.userId,
            heidi.userId,
            ivan.userId,
          ]);

          const burstUser = await Promise.allSettled(
            Array.from({ length: 6 }, () => connectSocket(url, { token: mint(grace, regRoom) })),
          );
          const userOk = burstUser.filter((r) => r.status === "fulfilled").map((r) => r.value);
          assert.equal(userOk.length, 2);
          for (const s of userOk) s.close();
          await delay(60);

          // Pending reservations must not leak: 2 fresh connections succeed immediately after close.
          const afterClose = await Promise.all([
            connectSocket(url, { token: mint(grace, regRoom) }),
            connectSocket(url, { token: mint(grace, regRoom) }),
          ]);
          openSockets.push(...afterClose);
          assert.equal(afterClose.length, 2);
          afterClose[1].close();
          await delay(40);
          const graceSock = afterClose[0];
          await subscribeRoom(graceSock);

          // 2. Concurrent per-IP cap (maxSocketsPerIp = 2) on dedicated server instance.
          const ipCapServer = createRealtimeServer({
            host: "127.0.0.1",
            port: 0,
            databaseUrl,
            realtimeTokenSecret: secret,
            allowedOrigins: [allowedOrigin],
            maxSocketsPerUser: 10,
            maxSocketsPerIp: 2,
            handshakeRateWindowMs: 60_000,
            handshakeRateMaxPerIp: 100,
            idleRevalidateMs: 60_000,
            reconnectGraceMs: 200,
            replayGuardMaxEntries: 100,
          });
          try {
            const boundIp = await ipCapServer.start();
            const ipUrl = `http://${boundIp.host}:${boundIp.port}`;
            const burstIp = await Promise.allSettled(
              Array.from({ length: 6 }, () =>
                connectSocket(ipUrl, { token: mint(heidi, regRoom) }),
              ),
            );
            const ipOk = burstIp.filter((r) => r.status === "fulfilled").map((r) => r.value);
            assert.equal(ipOk.length, 2);
            for (const s of ipOk) s.close();
            await delay(60);
            // Verify failed/closed attempts released IP pending reservations cleanly.
            const ipRetry = await connectSocket(ipUrl, { token: mint(heidi, regRoom) });
            assert.equal(ipRetry.connected, true);
            ipRetry.close();
          } finally {
            await ipCapServer.stop();
          }

          // 3. Kicking Heidi emits ZERO spurious "reconnecting" presence frames to Grace.
          const heidiSock = await connectSocket(url, { token: mint(heidi, regRoom) });
          openSockets.push(heidiSock);
          await subscribeRoom(heidiSock);
          await delay(40);

          const presenceOnKick = [];
          const onKickPresence = (ev) => presenceOnKick.push(ev);
          graceSock.on("room:presence", onKickPresence);

          await db.query(
            'UPDATE "room_member" SET "status"=\'kicked\' WHERE "roomId"=$1 AND "userId"=$2',
            [regRoomId, heidi.userId],
          );
          await db.query("SELECT pg_notify($1, $2)", [
            REALTIME_PG_CHANNEL,
            JSON.stringify({
              roomCode: regRoom,
              version: 2,
              type: "member_kicked",
              actorUserId: grace.userId,
              targetUserId: heidi.userId,
              emittedAtMs: Date.now(),
            }),
          ]);
          await delay(120);
          graceSock.off("room:presence", onKickPresence);

          assert.equal(
            presenceOnKick.some((ev) => ev.members[heidi.userId] === "reconnecting"),
            false,
          );
          assert.equal(presenceOnKick.length, 1);
          assert.equal(heidi.userId in presenceOnKick[0].members, false);

          // 4. Race kick between io.use and room:subscribe removes Ivan cleanly with ZERO ghost "reconnecting" frame.
          const ivanSock = await connectSocket(url, { token: mint(ivan, regRoom) });
          openSockets.push(ivanSock);
          await delay(40);

          const presenceOnRaceReject = [];
          const onRacePresence = (ev) => presenceOnRaceReject.push(ev);
          graceSock.on("room:presence", onRacePresence);

          await db.query(
            'UPDATE "room_member" SET "status"=\'kicked\' WHERE "roomId"=$1 AND "userId"=$2',
            [regRoomId, ivan.userId],
          );
          const subRes = await subscribeRoom(ivanSock);
          await delay(100);
          graceSock.off("room:presence", onRacePresence);

          assert.deepEqual(subRes, { ok: false, reason: "not_member" });
          assert.equal(
            presenceOnRaceReject.some((ev) => ev.members[ivan.userId] === "reconnecting"),
            false,
          );
          assert.equal(ivan.userId in server.presence.getSnapshot(regRoom).members, false);
          graceSock.close();
        },
      );
    } finally {
      for (const s of openSockets) {
        if (s.connected) s.close();
      }
      await server.stop();
      for (const uid of createdUserIds) {
        await db.query('DELETE FROM "user" WHERE "id"=$1', [uid]);
      }
      await db.end();
    }
  },
);
