import type pg from "pg";

export type RealtimeAuthzResult =
  | {
      ok: true;
      roomId: string;
      roomCode: string;
      version: number;
      activeMemberIds: string[];
    }
  | {
      ok: false;
      reason:
        "session_invalid" | "not_found" | "room_closed" | "room_expired" | "kicked" | "not_member";
      version?: number;
    };

type RoomRow = {
  id: string;
  code: string;
  status: string;
  version: number;
  isExpired: boolean;
};

type MemberRow = {
  userId: string;
  status: string;
};

/**
 * Verifies that the ticket's session is still active/unexpired in PostgreSQL and that
 * the user is an active member of an open, unexpired room.
 * Prisma stores TIMESTAMP(3) columns in UTC, so expiry comparisons use (NOW() AT TIME ZONE 'UTC').
 */
export async function verifyActiveSessionAndMembership(
  pool: pg.Pool,
  {
    userId,
    sessionId,
    roomCode,
  }: {
    userId: string;
    sessionId: string;
    roomCode: string;
  },
): Promise<RealtimeAuthzResult> {
  const sessionResult = await pool.query<{ id: string }>(
    'SELECT "id" FROM "session" WHERE "id" = $1 AND "userId" = $2 AND "expiresAt" > (NOW() AT TIME ZONE \'UTC\') LIMIT 1',
    [sessionId, userId],
  );
  if (sessionResult.rowCount === 0) {
    return { ok: false, reason: "session_invalid" };
  }

  const roomResult = await pool.query<RoomRow>(
    'SELECT "id", "code", "status", "version", ("expiresAt" <= (NOW() AT TIME ZONE \'UTC\')) AS "isExpired" FROM "room" WHERE "code" = $1 LIMIT 1',
    [roomCode],
  );
  const room = roomResult.rows[0];
  if (!room) {
    return { ok: false, reason: "not_found" };
  }
  if (room.status === "closed") {
    return { ok: false, reason: "room_closed", version: room.version };
  }
  if (room.isExpired) {
    return { ok: false, reason: "room_expired", version: room.version };
  }

  const membersResult = await pool.query<MemberRow>(
    'SELECT "userId", "status" FROM "room_member" WHERE "roomId" = $1',
    [room.id],
  );

  const viewerMembership = membersResult.rows.find((row) => row.userId === userId);
  if (!viewerMembership) {
    return { ok: false, reason: "not_member", version: room.version };
  }
  if (viewerMembership.status === "kicked") {
    return { ok: false, reason: "kicked", version: room.version };
  }
  if (viewerMembership.status !== "active") {
    return { ok: false, reason: "not_member", version: room.version };
  }

  const activeMemberIds = membersResult.rows
    .filter((row) => row.status === "active")
    .map((row) => row.userId);

  return {
    ok: true,
    roomId: room.id,
    roomCode: room.code,
    version: room.version,
    activeMemberIds,
  };
}

export type UserRealtimeAuthzResult =
  { ok: true } | { ok: false; reason: "session_invalid" | "profile_required" };

/**
 * Verifies that a user-scoped realtime ticket's session is still active/unexpired in PostgreSQL
 * and that the user has a completed PlayerProfile.
 */
export async function verifyActiveSessionOnly(
  pool: pg.Pool,
  {
    userId,
    sessionId,
  }: {
    userId: string;
    sessionId: string;
  },
): Promise<UserRealtimeAuthzResult> {
  const sessionResult = await pool.query<{ id: string }>(
    'SELECT "id" FROM "session" WHERE "id" = $1 AND "userId" = $2 AND "expiresAt" > (NOW() AT TIME ZONE \'UTC\') LIMIT 1',
    [sessionId, userId],
  );
  if (sessionResult.rowCount === 0) {
    return { ok: false, reason: "session_invalid" };
  }

  const profileResult = await pool.query<{ userId: string }>(
    'SELECT "userId" FROM "player_profile" WHERE "userId" = $1 LIMIT 1',
    [userId],
  );
  if (profileResult.rowCount === 0) {
    return { ok: false, reason: "profile_required" };
  }

  return { ok: true };
}

export async function getActiveRoomMemberIds(pool: pg.Pool, roomCode: string): Promise<string[]> {
  const result = await pool.query<{ userId: string }>(
    `SELECT rm."userId"
     FROM "room_member" rm
     INNER JOIN "room" r ON r."id" = rm."roomId"
     WHERE r."code" = $1
       AND r."status" <> 'closed'
       AND r."expiresAt" > (NOW() AT TIME ZONE 'UTC')
       AND rm."status" = 'active'`,
    [roomCode],
  );
  return result.rows.map((row) => row.userId);
}
