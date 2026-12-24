import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export{}", shortCircuit: true };
    }
    if (specifier === "@/generated/prisma/client") {
      return nextResolve(
        new URL("../src/generated/prisma/client.ts", import.meta.url).href,
        context,
      );
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL;

test(
  "Phase 04A PostgreSQL migrations, room lifecycle, expiry cleanup, and concurrency",
  {
    skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local development PostgreSQL URL.",
  },
  async () => {
    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { STAGED_ROOM_TTL_MS, WAITING_ROOM_TTL_MS } = await import("../src/config/rooms.ts");
    const {
      closeRoom,
      createRoom,
      getActiveRoomForUser,
      getAuthorizedRoomMemberAvatarFile,
      getRoomJoinPreview,
      getRoomSnapshot,
      joinRoom,
      kickMember,
      leaveRoom,
      returnToLobby,
      startRoom,
      toggleReady,
      transferHost,
      updateRoomSettings,
    } = await import("../src/lib/rooms/service.ts");

    const schema = "rooms_test_" + randomUUID().replaceAll("-", "");
    const connection = new pg.Client({ connectionString: databaseUrl });
    await connection.connect();
    let prisma;
    let created = false;

    try {
      await connection.query('CREATE SCHEMA "' + schema + '"');
      created = true;
      await connection.query('SET search_path TO "' + schema + '"');

      for (const migration of [
        "20261222000000_init",
        "20261223000000_avatar_and_skill",
        "20261224000000_first_commit",
      ]) {
        const sql = await readFile(
          new URL("../prisma/migrations/" + migration + "/migration.sql", import.meta.url),
          "utf8",
        );
        await connection.query(sql);
      }

      await connection.query(`INSERT INTO "user" ("id", "name", "email", "updatedAt")
        VALUES ('alice', 'Alice', 'alice@example.invalid', CURRENT_TIMESTAMP),
               ('bob', 'Bob', 'bob@example.invalid', CURRENT_TIMESTAMP),
               ('carol', 'Carol', 'carol@example.invalid', CURRENT_TIMESTAMP),
               ('dave', 'Dave', 'dave@example.invalid', CURRENT_TIMESTAMP),
               ('no_profile', 'New', 'new@example.invalid', CURRENT_TIMESTAMP)`);
      await connection.query(
        `INSERT INTO "player_profile" ("userId", "username", "displayName", "avatar", "language", "updatedAt")
         VALUES ('alice', 'alice', 'Alice', 'robot', 'javascript', CURRENT_TIMESTAMP),
                ('bob', 'bob', 'Bob', 'fox', 'python', CURRENT_TIMESTAMP),
                ('carol', 'carol', 'Carol', 'initials', 'cpp', CURRENT_TIMESTAMP),
                ('dave', 'dave', 'Dave', 'robot', 'typescript', CURRENT_TIMESTAMP)`,
      );

      await connection.query(
        await readFile(
          new URL(
            "../prisma/migrations/20261224120000_multiplayer_rooms/migration.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );

      prisma = new PrismaClient({
        adapter: new PrismaPg(
          { connectionString: databaseUrl, options: `-c search_path=${schema}` },
          { schema },
        ),
      });

      // Verify existing Phase 01-03 data survived migration intact.
      assert.equal(
        (await prisma.playerProfile.findUniqueOrThrow({ where: { userId: "alice" } })).displayName,
        "Alice",
      );

      // Verify SQL CHECK constraints directly.
      await assert.rejects(
        connection.query(
          `INSERT INTO "room"
            ("id","code","name","mode","status","maxPlayers","hostUserId","expiresAt","updatedAt")
           VALUES
            ('bad1','O0I1L2','Bad','rush','waiting',4,'alice',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        ),
      );
      await assert.rejects(
        connection.query(
          `INSERT INTO "room"
            ("id","code","name","mode","status","maxPlayers","hostUserId","expiresAt","updatedAt")
           VALUES
            ('bad2','K7M9P2','Bad','rush','waiting',1,'alice',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        ),
      );
      await assert.rejects(
        connection.query(
          `INSERT INTO "room"
            ("id","code","name","mode","status","maxPlayers","hostUserId","startedAt","expiresAt","updatedAt")
           VALUES
            ('bad3','K7M9P3','Bad','rush','waiting',4,'alice',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        ),
      );

      let clock = new Date("2026-12-24T12:00:00.000Z");
      const now = () => clock;

      // Profile required to create or join.
      assert.deepEqual(await createRoom(prisma, "no_profile", {}, { now }), {
        status: "profile_required",
      });

      // Create room + code collision retry.
      const first = await createRoom(
        prisma,
        "alice",
        { mode: "rush", maxPlayers: 2 },
        { now, generateCode: () => "K7M9P2" },
      );
      assert.equal(first.status, "created");
      assert.equal(first.snapshot.code, "K7M9P2");
      assert.equal(first.snapshot.formattedCode, "K7M-9P2");
      assert.equal(first.snapshot.name, "Alice's room");
      assert.equal(first.snapshot.members.length, 1);
      assert.equal(first.snapshot.canStart, false);
      assert.equal(first.snapshot.startBlocker, "not_enough_players");

      // One active room per player.
      assert.deepEqual(await createRoom(prisma, "alice", {}, { now }), {
        status: "already_in_room",
        activeRoomCode: "K7M9P2",
      });

      // Code collision retry for another player.
      const codes = ["K7M9P2", "Q8W3R5"];
      let idx = 0;
      const daveRoom = await createRoom(
        prisma,
        "dave",
        { name: "Dave's Arena", mode: "hunt", maxPlayers: 3 },
        { now, generateCode: () => codes[idx++] },
      );
      assert.equal(daveRoom.status, "created");
      assert.equal(daveRoom.snapshot.code, "Q8W3R5");

      // Non-member cannot read full snapshot; join preview exposes safe metadata only.
      assert.deepEqual(await getRoomSnapshot(prisma, "bob", "K7M-9P2", { now }), {
        status: "not_member",
      });
      const preview = await getRoomJoinPreview(prisma, "bob", "k7m-9p2", { now });
      assert.equal(preview.status, "preview");
      assert.deepEqual(preview.preview, {
        code: "K7M9P2",
        formattedCode: "K7M-9P2",
        name: "Alice's room",
        mode: "rush",
        status: "waiting",
        activeCount: 1,
        maxPlayers: 2,
        viewerActiveRoomCode: null,
      });

      // Concurrent joins racing for the single remaining slot in maxPlayers = 2 room.
      const [bobJoin, carolJoin] = await Promise.all([
        joinRoom(prisma, "bob", { code: "k7m-9p2" }, { now }),
        joinRoom(prisma, "carol", { code: "K7M9P2" }, { now }),
      ]);
      const statuses = [bobJoin.status, carolJoin.status].sort();
      assert.deepEqual(statuses, ["full", "joined"]);
      const joinedUser = bobJoin.status === "joined" ? "bob" : "carol";
      const rejectedUser = joinedUser === "bob" ? "carol" : "bob";

      // Active count never exceeds maxPlayers.
      const activeAfterRace = await prisma.roomMember.count({
        where: { roomId: first.snapshot.id, status: "active" },
      });
      assert.equal(activeAfterRace, 2);

      // Idempotent rejoin by already-active member.
      assert.equal(
        (await joinRoom(prisma, joinedUser, { code: "K7M-9P2" }, { now })).status,
        "joined",
      );

      // Non-host cannot use host controls; host cannot toggle ready.
      assert.deepEqual(
        await updateRoomSettings(
          prisma,
          joinedUser,
          { code: "K7M9P2", name: "Hacked", mode: "relay", maxPlayers: 4 },
          { now },
        ),
        { status: "forbidden" },
      );
      assert.deepEqual(await startRoom(prisma, joinedUser, { code: "K7M9P2" }, { now }), {
        status: "forbidden",
      });
      assert.deepEqual(
        await toggleReady(prisma, "alice", { code: "K7M9P2", isReady: true }, { now }),
        { status: "forbidden" },
      );

      // Host cannot start until non-host player is ready.
      assert.deepEqual(await startRoom(prisma, "alice", { code: "K7M9P2" }, { now }), {
        status: "players_not_ready",
      });

      // Non-host marks ready; host changes mode -> readiness resets automatically.
      const readyRes = await toggleReady(
        prisma,
        joinedUser,
        { code: "K7M9P2", isReady: true },
        { now },
      );
      assert.equal(readyRes.status, "updated");
      assert.equal(readyRes.snapshot.canStart, true);

      const modeChanged = await updateRoomSettings(
        prisma,
        "alice",
        { code: "K7M9P2", name: "Relay Room", mode: "relay", maxPlayers: 3 },
        { now },
      );
      assert.equal(modeChanged.status, "updated");
      assert.equal(modeChanged.snapshot.canStart, false);
      assert.equal(modeChanged.snapshot.startBlocker, "players_not_ready");

      // Now rejectedUser can join (capacity raised to 3).
      assert.equal(
        (await joinRoom(prisma, rejectedUser, { code: "K7M9P2" }, { now })).status,
        "joined",
      );

      // Capacity cannot drop below current active count (3).
      assert.deepEqual(
        await updateRoomSettings(
          prisma,
          "alice",
          { code: "K7M9P2", name: "Relay Room", mode: "relay", maxPlayers: 2 },
          { now },
        ),
        { status: "capacity_too_small", activeCount: 3 },
      );

      // Kick rejectedUser -> cannot rejoin or mutate room, gets kicked status, can join elsewhere.
      const kickedRes = await kickMember(
        prisma,
        "alice",
        { code: "K7M9P2", targetUserId: rejectedUser },
        { now },
      );
      assert.equal(kickedRes.status, "kicked");
      assert.deepEqual(await getRoomSnapshot(prisma, rejectedUser, "K7M9P2", { now }), {
        status: "kicked",
      });
      assert.deepEqual(
        await toggleReady(prisma, rejectedUser, { code: "K7M9P2", isReady: true }, { now }),
        { status: "kicked" },
      );
      assert.deepEqual(await joinRoom(prisma, rejectedUser, { code: "K7M9P2" }, { now }), {
        status: "kicked",
      });
      const joinedDaveRoom = await joinRoom(prisma, rejectedUser, { code: "Q8W3R5" }, { now });
      assert.equal(joinedDaveRoom.status, "joined");

      // Profile edits reflect immediately in complete snapshots without exposing avatarFile.
      await prisma.playerProfile.update({
        where: { userId: joinedUser },
        data: {
          displayName: "Renamed Player",
          avatar: "custom",
          avatarFile: "11111111-1111-4111-8111-111111111111.webp",
        },
      });
      const freshSnap = await getRoomSnapshot(prisma, "alice", "K7M9P2", { now });
      assert.equal(freshSnap.status, "ok");
      const updatedMember = freshSnap.snapshot.members.find((m) => m.userId === joinedUser);
      assert.equal(updatedMember.displayName, "Renamed Player");
      assert.equal(updatedMember.hasCustomAvatar, true);
      assert.equal("avatarFile" in updatedMember, false);

      // Room-scoped custom avatar authorization: active co-members succeed; kicked/non-members/preset return null.
      assert.equal(
        await getAuthorizedRoomMemberAvatarFile(prisma, "alice", "K7M9P2", joinedUser, { now }),
        "11111111-1111-4111-8111-111111111111.webp",
      );
      assert.equal(
        await getAuthorizedRoomMemberAvatarFile(prisma, joinedUser, "K7M9P2", joinedUser, { now }),
        "11111111-1111-4111-8111-111111111111.webp",
      );
      assert.equal(
        await getAuthorizedRoomMemberAvatarFile(prisma, "alice", "K7M9P2", "alice", { now }),
        null,
      );
      assert.equal(
        await getAuthorizedRoomMemberAvatarFile(prisma, "dave", "K7M9P2", joinedUser, { now }),
        null,
      );
      assert.equal(
        await getAuthorizedRoomMemberAvatarFile(prisma, rejectedUser, "K7M9P2", joinedUser, {
          now,
        }),
        null,
      );

      // Transfer host -> joinedUser becomes host, alice becomes non-host and unready.
      const transferred = await transferHost(
        prisma,
        "alice",
        { code: "K7M9P2", targetUserId: joinedUser },
        { now },
      );
      assert.equal(transferred.status, "transferred");
      assert.equal(transferred.snapshot.hostUserId, joinedUser);

      // Stage match: alice readies up, new host starts room.
      const aliceReady = await toggleReady(
        prisma,
        "alice",
        { code: "K7M9P2", isReady: true },
        { now },
      );
      assert.equal(aliceReady.status, "updated");
      const started = await startRoom(prisma, joinedUser, { code: "K7M9P2" }, { now });
      assert.equal(started.status, "started");
      assert.equal(started.snapshot.status, "in_progress");
      assert.ok(started.snapshot.startedAt);

      // Return to lobby resets readiness, then re-stage and verify abandoned staged expiry.
      const returned = await returnToLobby(prisma, joinedUser, { code: "K7M9P2" }, { now });
      assert.equal(returned.status, "returned");
      assert.equal(returned.snapshot.status, "waiting");
      assert.equal(returned.snapshot.startedAt, null);
      assert.equal(returned.snapshot.canStart, false);

      const aliceReadyAgain = await toggleReady(
        prisma,
        "alice",
        { code: "K7M9P2", isReady: true },
        { now },
      );
      assert.equal(aliceReadyAgain.status, "updated");
      const restaged = await startRoom(prisma, joinedUser, { code: "K7M9P2" }, { now });
      assert.equal(restaged.status, "started");

      // Advance clock past STAGED_ROOM_TTL_MS: room-scoped avatar helper triggers expiry and denies access.
      clock = new Date(clock.getTime() + STAGED_ROOM_TTL_MS + 1000);
      assert.equal(
        await getAuthorizedRoomMemberAvatarFile(prisma, "alice", "K7M9P2", joinedUser, { now }),
        null,
      );
      const createdAfterStagedExpiry = await createRoom(
        prisma,
        "alice",
        { name: "Fresh Room", mode: "oracle", maxPlayers: 4 },
        { now, generateCode: () => "M4N6P8" },
      );
      assert.equal(createdAfterStagedExpiry.status, "created");

      // Old staged room is closed and ALL active members were released with isReady = false.
      const oldRoom = await prisma.room.findUniqueOrThrow({ where: { code: "K7M9P2" } });
      assert.equal(oldRoom.status, "closed");
      assert.ok(oldRoom.closedAt);
      const oldMembers = await prisma.roomMember.findMany({ where: { roomId: oldRoom.id } });
      assert.ok(oldMembers.every((m) => m.status !== "active" && m.isReady === false));
      assert.equal(await getActiveRoomForUser(prisma, joinedUser, { now }), null);

      // Closed-room feedback: former member sees closed details; non-member sees not_member.
      const closedForMember = await getRoomSnapshot(prisma, joinedUser, "K7M9P2", { now });
      assert.equal(closedForMember.status, "closed");
      assert.equal(closedForMember.room.code, "K7M9P2");
      assert.deepEqual(await getRoomSnapshot(prisma, "dave", "K7M9P2", { now }), {
        status: "not_member",
      });
      assert.deepEqual(
        await toggleReady(prisma, "dave", { code: "K7M9P2", isReady: true }, { now }),
        { status: "not_member" },
      );
      assert.deepEqual(
        await toggleReady(prisma, joinedUser, { code: "K7M9P2", isReady: true }, { now }),
        { status: "closed" },
      );

      // Verify waiting room expiry cleanup on joinRoom as well.
      const waitingClock = new Date(clock.getTime() + WAITING_ROOM_TTL_MS + 1000);
      // Q8W3R5 and M4N6P8 are now expired; joinedUser creates a fresh target room.
      const freshTarget = await createRoom(
        prisma,
        joinedUser,
        { name: "Open Target", mode: "pixel", maxPlayers: 4 },
        { now: () => waitingClock, generateCode: () => "T2V4W6" },
      );
      assert.equal(freshTarget.status, "created");

      // Alice (whose M4N6P8 is expired) joins T2V4W6 smoothly in one transaction.
      const joinedAfterWaitingExpiry = await joinRoom(
        prisma,
        "alice",
        { code: "T2V4W6" },
        { now: () => waitingClock },
      );
      assert.equal(joinedAfterWaitingExpiry.status, "joined");
      assert.equal(
        (await prisma.room.findUniqueOrThrow({ where: { code: "M4N6P8" } })).status,
        "closed",
      );

      // Host leaves T2V4W6 while alice remains -> alice is promoted to host.
      const hostLeft = await leaveRoom(
        prisma,
        joinedUser,
        { code: "T2V4W6" },
        { now: () => waitingClock },
      );
      assert.deepEqual(hostLeft, {
        status: "left",
        roomClosed: false,
        promotedHostUserId: "alice",
      });

      // Close room explicitly by new host alice releases membership and marks closed.
      assert.deepEqual(
        await closeRoom(prisma, "alice", { code: "T2V4W6" }, { now: () => waitingClock }),
        { status: "closed" },
      );
      assert.equal(await getActiveRoomForUser(prisma, "alice", { now: () => waitingClock }), null);

      // Last member leaving closes room automatically.
      const solo = await createRoom(
        prisma,
        "alice",
        { mode: "blind", maxPlayers: 2 },
        { now: () => waitingClock, generateCode: () => "Z9Y8X7" },
      );
      assert.equal(solo.status, "created");
      assert.deepEqual(
        await leaveRoom(prisma, "alice", { code: "Z9Y8X7" }, { now: () => waitingClock }),
        { status: "left", roomClosed: true, promotedHostUserId: null },
      );
      assert.equal(
        (await prisma.room.findUniqueOrThrow({ where: { code: "Z9Y8X7" } })).status,
        "closed",
      );

      // Concurrent room creation by the same player: exactly one succeeds.
      const [raceA, raceB] = await Promise.all([
        createRoom(prisma, "alice", { mode: "rush", maxPlayers: 2 }, { now: () => waitingClock }),
        createRoom(prisma, "alice", { mode: "hunt", maxPlayers: 2 }, { now: () => waitingClock }),
      ]);
      assert.deepEqual([raceA.status, raceB.status].sort(), ["already_in_room", "created"]);
      const racedCode = raceA.status === "created" ? raceA.snapshot.code : raceB.snapshot.code;

      // Leaving a staged room when remaining players fall below minPlayers unlocks back to waiting.
      const joinedRaced = await joinRoom(
        prisma,
        joinedUser,
        { code: racedCode },
        { now: () => waitingClock },
      );
      assert.equal(joinedRaced.status, "joined");
      const readiedRaced = await toggleReady(
        prisma,
        joinedUser,
        { code: racedCode, isReady: true },
        { now: () => waitingClock },
      );
      assert.equal(readiedRaced.status, "updated");
      const startedRaced = await startRoom(
        prisma,
        "alice",
        { code: racedCode },
        { now: () => waitingClock },
      );
      assert.equal(startedRaced.status, "started");
      assert.deepEqual(
        await leaveRoom(prisma, "alice", { code: racedCode }, { now: () => waitingClock }),
        { status: "left", roomClosed: false, promotedHostUserId: joinedUser },
      );
      const unlocked = await prisma.room.findUniqueOrThrow({ where: { code: racedCode } });
      assert.equal(unlocked.status, "waiting");
      assert.equal(unlocked.startedAt, null);
      assert.equal(unlocked.hostUserId, joinedUser);

      // Host deletion cascades room and memberships cleanly without trapping remaining players.
      const rejoinedForDelete = await joinRoom(
        prisma,
        "alice",
        { code: racedCode },
        { now: () => waitingClock },
      );
      assert.equal(rejoinedForDelete.status, "joined");
      await prisma.user.delete({ where: { id: joinedUser } });
      assert.equal(await getActiveRoomForUser(prisma, "alice", { now: () => waitingClock }), null);
      assert.deepEqual(
        await getRoomSnapshot(prisma, "alice", racedCode, { now: () => waitingClock }),
        { status: "not_found" },
      );
      const afterHostDelete = await createRoom(
        prisma,
        "alice",
        { mode: "rush", maxPlayers: 2 },
        { now: () => waitingClock },
      );
      assert.equal(afterHostDelete.status, "created");
    } finally {
      try {
        if (prisma) await prisma.$disconnect();
      } finally {
        try {
          if (created) await connection.query('DROP SCHEMA "' + schema + '" CASCADE');
        } finally {
          await connection.end();
        }
      }
    }
  },
);
