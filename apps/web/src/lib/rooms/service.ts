import "server-only";
import {
  pgRoomNotificationSchema,
  REALTIME_PG_CHANNEL,
  type PgRoomNotification,
} from "@outcode/realtime-contracts";
import type { PrismaClient, Room } from "@/generated/prisma/client";
import {
  defaultRoomName,
  evaluateRoomStart,
  formatRoomCode,
  isRoomExpired,
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_MODE_LIMITS,
  STAGED_ROOM_TTL_MS,
  WAITING_ROOM_TTL_MS,
  type RoomJoinPreview,
  type RoomMemberSnapshot,
  type RoomMode,
  type RoomSnapshot,
  type RoomStatus,
} from "../../config/rooms";
import {
  getActiveNonTerminalMatchInTx,
  hasActiveNonTerminalMatchInTx,
  POST_MATCH_ROOM_TTL_BUFFER_MS,
  resolveAuthoritativeTxNow,
  syncRoomMatchOnCloseInTx,
  syncRoomMatchOnLeaveInTx,
} from "../matches/service";
import { generateRoomCode } from "./codes";
import {
  createRoomSchema,
  joinRoomSchema,
  memberTargetSchema,
  roomCodeInputSchema,
  toggleReadySchema,
  updateRoomSettingsSchema,
} from "./validation";

type TxClient = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
type ServiceOptions = { now?: () => Date };
type CreateRoomOptions = ServiceOptions & { generateCode?: () => string };

const MAX_CODE_ATTEMPTS = 5;

class RoomCodeCollisionError extends Error {}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function resolveNow(options?: ServiceOptions): Date {
  return (options?.now ?? (() => new Date()))();
}

function nextWaitingExpiry(now: Date): Date {
  return new Date(now.getTime() + WAITING_ROOM_TTL_MS);
}

function nextStagedExpiry(now: Date): Date {
  return new Date(now.getTime() + STAGED_ROOM_TTL_MS);
}

// Lock hierarchy across all transactions:
//   1. Acting "user" row (FOR NO KEY UPDATE) — only in createRoom and joinRoom.
//   2. Involved "room" row(s) sorted by id ASC (FOR NO KEY UPDATE).
// FOR NO KEY UPDATE serializes mutations without conflicting with PostgreSQL FK KEY SHARE locks.
async function lockUserRow(tx: TxClient, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR NO KEY UPDATE`;
}

async function lockRoomRows(tx: TxClient, roomIds: readonly string[]): Promise<void> {
  const uniqueSorted = [...new Set(roomIds)].sort();
  for (const roomId of uniqueSorted) {
    await tx.$queryRaw`SELECT id FROM "room" WHERE id = ${roomId} FOR NO KEY UPDATE`;
  }
}

async function emitRoomNotification(
  tx: TxClient,
  event: Omit<PgRoomNotification, "emittedAtMs">,
  now: Date,
): Promise<void> {
  const parsed = pgRoomNotificationSchema.parse({
    ...event,
    emittedAtMs: now.getTime(),
  });
  const payload = JSON.stringify(parsed);
  // pg_notify inside a PostgreSQL transaction is transactional: delivered only on COMMIT,
  // automatically discarded on ROLLBACK.
  await tx.$executeRaw`SELECT pg_notify(${REALTIME_PG_CHANNEL}, ${payload})`;
}

async function closeRoomAndReleaseMembers(
  tx: TxClient,
  roomId: string,
  now: Date,
  reason: "room_closed" | "room_expired",
  actorUserId?: string,
): Promise<Room> {
  const roomMeta = await tx.room.findUnique({ where: { id: roomId }, select: { code: true } });
  if (roomMeta) {
    await syncRoomMatchOnCloseInTx(tx, roomId, roomMeta.code, now, reason);
  }
  await tx.roomMember.updateMany({
    where: { roomId, status: "active" },
    data: { status: "left", isReady: false },
  });
  const closed = await tx.room.update({
    where: { id: roomId },
    data: { status: "closed", closedAt: now, version: { increment: 1 } },
  });
  await emitRoomNotification(
    tx,
    {
      roomCode: closed.code,
      version: closed.version,
      type: reason,
      ...(actorUserId ? { actorUserId } : {}),
    },
    now,
  );
  return closed;
}

async function expireRoomIfNeeded(tx: TxClient, room: Room, now: Date): Promise<Room> {
  if (!isRoomExpired(room, now)) return room;

  // Never let room TTL prematurely expire a room while a competitive match is still
  // countdown/active/finalizing within its own timeline; extend room TTL past grace instead.
  if (room.status === "in_progress") {
    const activeMatch = await getActiveNonTerminalMatchInTx(tx, room.id, now);
    if (activeMatch) {
      const extendedExpiry = new Date(
        Math.max(
          room.expiresAt.getTime(),
          activeMatch.finalizationGraceEndsAt.getTime() + POST_MATCH_ROOM_TTL_BUFFER_MS,
        ),
      );
      if (extendedExpiry.getTime() > room.expiresAt.getTime()) {
        return tx.room.update({
          where: { id: room.id },
          data: { expiresAt: extendedExpiry },
        });
      }
      return room;
    }
  }

  return closeRoomAndReleaseMembers(tx, room.id, now, "room_expired");
}

async function expireRoomById(
  prisma: PrismaClient,
  roomId: string,
  now: Date,
): Promise<Room | null> {
  return prisma.$transaction(
    async (tx) => {
      await lockRoomRows(tx, [roomId]);
      const room = await tx.room.findUnique({ where: { id: roomId } });
      if (!room) return null;
      return expireRoomIfNeeded(tx, room, now);
    },
    { isolationLevel: "ReadCommitted" },
  );
}

async function loadRoomWithExpiry(
  prisma: PrismaClient,
  rawCode: string,
  now: Date,
): Promise<Room | null> {
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(code)) return null;

  const room = await prisma.room.findUnique({ where: { code } });
  if (!room) return null;
  if (!isRoomExpired(room, now)) return room;
  return expireRoomById(prisma, room.id, now);
}

async function buildSnapshot(
  db: PrismaClient | TxClient,
  room: Room,
  viewerUserId: string,
): Promise<RoomSnapshot> {
  const rows = await db.roomMember.findMany({
    where: { roomId: room.id, status: "active" },
    orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
    include: {
      player: {
        select: {
          username: true,
          displayName: true,
          avatar: true,
          avatarFile: true,
          language: true,
          skillClassification: true,
        },
      },
    },
  });

  const members: RoomMemberSnapshot[] = rows
    .map((row) => ({
      userId: row.userId,
      username: row.player.username,
      displayName: row.player.displayName,
      avatar: row.player.avatar,
      hasCustomAvatar: row.player.avatar === "custom" && Boolean(row.player.avatarFile),
      language: row.player.language,
      skillClassification: row.player.skillClassification,
      isHost: row.userId === room.hostUserId,
      isReady: row.isReady,
      joinedAt: row.joinedAt.toISOString(),
    }))
    .sort((a, b) => Number(b.isHost) - Number(a.isHost));

  const viewerMember = members.find((member) => member.userId === viewerUserId);
  const { canStart, startBlocker, minPlayers } = evaluateRoomStart(
    { status: room.status, mode: room.mode, hostUserId: room.hostUserId },
    members,
  );

  let activeMatchId: string | null = null;
  let activeMatchStatus: RoomSnapshot["activeMatchStatus"] = null;
  if (room.status === "in_progress") {
    const latestMatch = await db.match.findFirst({
      where: {
        roomId: room.id,
        ...(room.startedAt ? { startedAt: { gte: room.startedAt } } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
      select: { id: true, status: true },
    });
    if (latestMatch) {
      activeMatchId = latestMatch.id;
      activeMatchStatus = latestMatch.status;
    }
  }

  return {
    id: room.id,
    code: room.code,
    formattedCode: formatRoomCode(room.code),
    name: room.name,
    mode: room.mode,
    status: room.status,
    maxPlayers: room.maxPlayers,
    minPlayers,
    version: room.version,
    hostUserId: room.hostUserId,
    startedAt: room.startedAt ? room.startedAt.toISOString() : null,
    closedAt: room.closedAt ? room.closedAt.toISOString() : null,
    expiresAt: room.expiresAt.toISOString(),
    activeMatchId,
    activeMatchStatus,
    members,
    viewer: {
      userId: viewerUserId,
      isHost: room.hostUserId === viewerUserId,
      isReady: viewerMember?.isReady ?? false,
    },
    canStart,
    startBlocker,
  };
}

async function withMemberRoom<T>(
  prisma: PrismaClient,
  code: string,
  userId: string,
  options: ServiceOptions,
  rules: { hostOnly?: boolean; requireStatus?: "waiting" | "in_progress" },
  handler: (tx: TxClient, room: Room, now: Date) => Promise<T>,
) {
  const lookup = await prisma.room.findUnique({ where: { code }, select: { id: true } });
  if (!lookup) return { status: "not_found" as const };

  return prisma.$transaction(
    async (tx) => {
      await lockRoomRows(tx, [lookup.id]);
      const now = await resolveAuthoritativeTxNow(tx, options);
      const raw = await tx.room.findUnique({ where: { id: lookup.id } });
      if (!raw) return { status: "not_found" as const };

      const room = await expireRoomIfNeeded(tx, raw, now);
      const membership = await tx.roomMember.findUnique({
        where: { roomId_userId: { roomId: room.id, userId } },
        select: { status: true },
      });

      if (membership?.status === "kicked") {
        return { status: "kicked" as const } as { status: "kicked"; snapshot?: undefined };
      }
      if (!membership) return { status: "not_member" as const };
      if (room.status === "closed") return { status: "closed" as const };
      if (membership.status !== "active") return { status: "not_member" as const };
      if (rules.hostOnly && room.hostUserId !== userId) return { status: "forbidden" as const };
      if (rules.requireStatus === "waiting" && room.status !== "waiting") {
        return { status: "not_waiting" as const };
      }
      if (rules.requireStatus === "in_progress" && room.status !== "in_progress") {
        return { status: "not_in_progress" as const };
      }

      return handler(tx, room, now);
    },
    { isolationLevel: "ReadCommitted" },
  );
}

export async function createRoom(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: CreateRoomOptions = {},
) {
  const parsed = createRoomSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }

  const codeFn = options.generateCode ?? generateRoomCode;

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const candidateCode = normalizeRoomCode(codeFn());
    if (!isValidRoomCode(candidateCode)) return { status: "code_unavailable" as const };

    try {
      return await prisma.$transaction(
        async (tx) => {
          const now = resolveNow(options);
          await lockUserRow(tx, userId);

          const profile = await tx.playerProfile.findUnique({
            where: { userId },
            select: { displayName: true },
          });
          if (!profile) return { status: "profile_required" as const };

          const existingMembership = await tx.roomMember.findFirst({
            where: { userId, status: "active" },
            select: { roomId: true },
          });

          if (existingMembership) {
            await lockRoomRows(tx, [existingMembership.roomId]);
            const existingRoom = await tx.room.findUnique({
              where: { id: existingMembership.roomId },
            });
            if (existingRoom) {
              const resolved = await expireRoomIfNeeded(tx, existingRoom, now);
              if (resolved.status !== "closed") {
                const stillActive = await tx.roomMember.findUnique({
                  where: { roomId_userId: { roomId: resolved.id, userId } },
                  select: { status: true },
                });
                if (stillActive?.status === "active") {
                  return { status: "already_in_room" as const, activeRoomCode: resolved.code };
                }
              }
            }
          }

          let room: Room;
          try {
            room = await tx.room.create({
              data: {
                code: candidateCode,
                name: parsed.data.name ?? defaultRoomName(profile.displayName),
                mode: parsed.data.mode,
                status: "waiting",
                maxPlayers: parsed.data.maxPlayers,
                hostUserId: userId,
                expiresAt: nextWaitingExpiry(now),
              },
            });
          } catch (error) {
            if (isUniqueConstraintError(error)) throw new RoomCodeCollisionError();
            throw error;
          }

          await tx.roomMember.create({
            data: { roomId: room.id, userId, status: "active", isReady: false, joinedAt: now },
          });

          await emitRoomNotification(
            tx,
            {
              roomCode: room.code,
              version: room.version,
              type: "room_created",
              actorUserId: userId,
            },
            now,
          );

          return { status: "created" as const, snapshot: await buildSnapshot(tx, room, userId) };
        },
        { isolationLevel: "ReadCommitted" },
      );
    } catch (error) {
      if (error instanceof RoomCodeCollisionError) continue;
      throw error;
    }
  }

  return { status: "code_unavailable" as const };
}

export async function joinRoom(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: ServiceOptions = {},
) {
  const parsed = joinRoomSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }

  return prisma.$transaction(
    async (tx) => {
      const now = resolveNow(options);
      await lockUserRow(tx, userId);

      const profile = await tx.playerProfile.findUnique({
        where: { userId },
        select: { userId: true },
      });
      if (!profile) return { status: "profile_required" as const };

      const existingMembership = await tx.roomMember.findFirst({
        where: { userId, status: "active" },
        select: { roomId: true },
      });
      const targetLookup = await tx.room.findUnique({
        where: { code: parsed.data.code },
        select: { id: true },
      });

      const roomIdsToLock: string[] = [];
      if (existingMembership) roomIdsToLock.push(existingMembership.roomId);
      if (targetLookup) roomIdsToLock.push(targetLookup.id);
      if (roomIdsToLock.length > 0) await lockRoomRows(tx, roomIdsToLock);

      if (existingMembership) {
        const existingRoom = await tx.room.findUnique({
          where: { id: existingMembership.roomId },
        });
        if (existingRoom) await expireRoomIfNeeded(tx, existingRoom, now);
      }

      if (!targetLookup) return { status: "not_found" as const };
      const targetRaw = await tx.room.findUnique({ where: { id: targetLookup.id } });
      if (!targetRaw) return { status: "not_found" as const };

      const targetRoom = await expireRoomIfNeeded(tx, targetRaw, now);
      if (targetRoom.status === "closed") return { status: "closed" as const };

      const targetMembership = await tx.roomMember.findUnique({
        where: { roomId_userId: { roomId: targetRoom.id, userId } },
      });
      if (targetMembership?.status === "active") {
        return { status: "joined" as const, snapshot: await buildSnapshot(tx, targetRoom, userId) };
      }
      if (targetMembership?.status === "kicked") return { status: "kicked" as const };

      const remainingActive = await tx.roomMember.findFirst({
        where: { userId, status: "active" },
        include: { room: { select: { code: true } } },
      });
      if (remainingActive) {
        return { status: "already_in_room" as const, activeRoomCode: remainingActive.room.code };
      }

      if (targetRoom.status !== "waiting") return { status: "in_progress" as const };

      const activeCount = await tx.roomMember.count({
        where: { roomId: targetRoom.id, status: "active" },
      });
      if (activeCount >= targetRoom.maxPlayers) return { status: "full" as const };

      await tx.roomMember.upsert({
        where: { roomId_userId: { roomId: targetRoom.id, userId } },
        create: { roomId: targetRoom.id, userId, status: "active", isReady: false, joinedAt: now },
        update: { status: "active", isReady: false, joinedAt: now },
      });

      const updatedRoom = await tx.room.update({
        where: { id: targetRoom.id },
        data: { expiresAt: nextWaitingExpiry(now), version: { increment: 1 } },
      });

      await emitRoomNotification(
        tx,
        {
          roomCode: updatedRoom.code,
          version: updatedRoom.version,
          type: "member_joined",
          actorUserId: userId,
        },
        now,
      );

      return { status: "joined" as const, snapshot: await buildSnapshot(tx, updatedRoom, userId) };
    },
    { isolationLevel: "ReadCommitted" },
  );
}

export async function leaveRoom(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: ServiceOptions = {},
) {
  const parsed = roomCodeInputSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }
  return withMemberRoom(prisma, parsed.data.code, userId, options, {}, async (tx, room, now) => {
    const matchLeaveSync = await syncRoomMatchOnLeaveInTx(tx, room.id, room.code, userId, now);

    await tx.roomMember.update({
      where: { roomId_userId: { roomId: room.id, userId } },
      data: { status: "left", isReady: false },
    });

    const remaining = await tx.roomMember.findMany({
      where: { roomId: room.id, status: "active" },
      orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      select: { userId: true },
    });

    if (remaining.length === 0) {
      const closed = await tx.room.update({
        where: { id: room.id },
        data: { status: "closed", closedAt: now, version: { increment: 1 } },
      });
      await emitRoomNotification(
        tx,
        {
          roomCode: closed.code,
          version: closed.version,
          type: "room_closed",
          actorUserId: userId,
        },
        now,
      );
      return { status: "left" as const, roomClosed: true, promotedHostUserId: null };
    }

    let promotedHostUserId: string | null = null;
    let nextHostUserId = room.hostUserId;
    if (room.hostUserId === userId) {
      promotedHostUserId = remaining[0].userId;
      nextHostUserId = promotedHostUserId;
      await tx.roomMember.update({
        where: { roomId_userId: { roomId: room.id, userId: promotedHostUserId } },
        data: { isReady: false },
      });
    }

    const minPlayers = ROOM_MODE_LIMITS[room.mode].minPlayers;
    let updatedRoom: Room;
    if (
      room.status === "in_progress" &&
      remaining.length < minPlayers &&
      !matchLeaveSync.matchStillNonTerminal
    ) {
      await tx.roomMember.updateMany({
        where: { roomId: room.id, status: "active" },
        data: { isReady: false },
      });
      updatedRoom = await tx.room.update({
        where: { id: room.id },
        data: {
          hostUserId: nextHostUserId,
          status: "waiting",
          startedAt: null,
          expiresAt: nextWaitingExpiry(now),
          version: { increment: 1 },
        },
      });
    } else {
      updatedRoom = await tx.room.update({
        where: { id: room.id },
        data: {
          hostUserId: nextHostUserId,
          expiresAt: room.status === "waiting" ? nextWaitingExpiry(now) : room.expiresAt,
          version: { increment: 1 },
        },
      });
    }

    await emitRoomNotification(
      tx,
      {
        roomCode: updatedRoom.code,
        version: updatedRoom.version,
        type: "member_left",
        actorUserId: userId,
        ...(promotedHostUserId ? { targetUserId: promotedHostUserId } : {}),
      },
      now,
    );

    return { status: "left" as const, roomClosed: false, promotedHostUserId };
  });
}

export async function toggleReady(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: ServiceOptions = {},
) {
  const parsed = toggleReadySchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }
  return withMemberRoom(
    prisma,
    parsed.data.code,
    userId,
    options,
    { requireStatus: "waiting" },
    async (tx, room, now) => {
      if (room.hostUserId === userId) return { status: "forbidden" as const };

      const current = await tx.roomMember.findUnique({
        where: { roomId_userId: { roomId: room.id, userId } },
        select: { isReady: true },
      });
      if (current?.isReady === parsed.data.isReady) {
        return { status: "updated" as const, snapshot: await buildSnapshot(tx, room, userId) };
      }

      await tx.roomMember.update({
        where: { roomId_userId: { roomId: room.id, userId } },
        data: { isReady: parsed.data.isReady },
      });

      const updatedRoom = await tx.room.update({
        where: { id: room.id },
        data: { expiresAt: nextWaitingExpiry(now), version: { increment: 1 } },
      });

      await emitRoomNotification(
        tx,
        {
          roomCode: updatedRoom.code,
          version: updatedRoom.version,
          type: "ready_changed",
          actorUserId: userId,
        },
        now,
      );

      return { status: "updated" as const, snapshot: await buildSnapshot(tx, updatedRoom, userId) };
    },
  );
}

export async function updateRoomSettings(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: ServiceOptions = {},
) {
  const parsed = updateRoomSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }
  return withMemberRoom(
    prisma,
    parsed.data.code,
    userId,
    options,
    { hostOnly: true, requireStatus: "waiting" },
    async (tx, room, now) => {
      const activeCount = await tx.roomMember.count({
        where: { roomId: room.id, status: "active" },
      });
      if (parsed.data.maxPlayers < activeCount) {
        return { status: "capacity_too_small" as const, activeCount };
      }

      if (
        parsed.data.name === room.name &&
        parsed.data.mode === room.mode &&
        parsed.data.maxPlayers === room.maxPlayers
      ) {
        return { status: "updated" as const, snapshot: await buildSnapshot(tx, room, userId) };
      }

      if (parsed.data.mode !== room.mode) {
        await tx.roomMember.updateMany({
          where: { roomId: room.id, status: "active" },
          data: { isReady: false },
        });
      }

      const updatedRoom = await tx.room.update({
        where: { id: room.id },
        data: {
          name: parsed.data.name,
          mode: parsed.data.mode,
          maxPlayers: parsed.data.maxPlayers,
          expiresAt: nextWaitingExpiry(now),
          version: { increment: 1 },
        },
      });

      await emitRoomNotification(
        tx,
        {
          roomCode: updatedRoom.code,
          version: updatedRoom.version,
          type: "settings_updated",
          actorUserId: userId,
        },
        now,
      );

      return { status: "updated" as const, snapshot: await buildSnapshot(tx, updatedRoom, userId) };
    },
  );
}

export async function kickMember(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: ServiceOptions = {},
) {
  const parsed = memberTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }
  if (parsed.data.targetUserId === userId) {
    return { status: "invalid" as const, error: "You cannot kick yourself from the room." };
  }
  return withMemberRoom(
    prisma,
    parsed.data.code,
    userId,
    options,
    { hostOnly: true, requireStatus: "waiting" },
    async (tx, room, now) => {
      const target = await tx.roomMember.findUnique({
        where: { roomId_userId: { roomId: room.id, userId: parsed.data.targetUserId } },
        select: { status: true },
      });
      if (target?.status !== "active") return { status: "target_not_member" as const };

      await tx.roomMember.update({
        where: { roomId_userId: { roomId: room.id, userId: parsed.data.targetUserId } },
        data: { status: "kicked", isReady: false },
      });

      const updatedRoom = await tx.room.update({
        where: { id: room.id },
        data: { expiresAt: nextWaitingExpiry(now), version: { increment: 1 } },
      });

      await emitRoomNotification(
        tx,
        {
          roomCode: updatedRoom.code,
          version: updatedRoom.version,
          type: "member_kicked",
          actorUserId: userId,
          targetUserId: parsed.data.targetUserId,
        },
        now,
      );

      return { status: "kicked" as const, snapshot: await buildSnapshot(tx, updatedRoom, userId) };
    },
  );
}

export async function transferHost(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: ServiceOptions = {},
) {
  const parsed = memberTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }
  if (parsed.data.targetUserId === userId) {
    return { status: "invalid" as const, error: "You are already the host of this room." };
  }
  return withMemberRoom(
    prisma,
    parsed.data.code,
    userId,
    options,
    { hostOnly: true, requireStatus: "waiting" },
    async (tx, room, now) => {
      const target = await tx.roomMember.findUnique({
        where: { roomId_userId: { roomId: room.id, userId: parsed.data.targetUserId } },
        select: { status: true },
      });
      if (target?.status !== "active") return { status: "target_not_member" as const };

      await tx.roomMember.updateMany({
        where: {
          roomId: room.id,
          userId: { in: [userId, parsed.data.targetUserId] },
          status: "active",
        },
        data: { isReady: false },
      });

      const updatedRoom = await tx.room.update({
        where: { id: room.id },
        data: {
          hostUserId: parsed.data.targetUserId,
          expiresAt: nextWaitingExpiry(now),
          version: { increment: 1 },
        },
      });

      await emitRoomNotification(
        tx,
        {
          roomCode: updatedRoom.code,
          version: updatedRoom.version,
          type: "host_transferred",
          actorUserId: userId,
          targetUserId: parsed.data.targetUserId,
        },
        now,
      );

      return {
        status: "transferred" as const,
        snapshot: await buildSnapshot(tx, updatedRoom, userId),
      };
    },
  );
}

export async function startRoom(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: ServiceOptions = {},
) {
  const parsed = roomCodeInputSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }
  return withMemberRoom(
    prisma,
    parsed.data.code,
    userId,
    options,
    { hostOnly: true, requireStatus: "waiting" },
    async (tx, room, now) => {
      if (await hasActiveNonTerminalMatchInTx(tx, room.id, now)) {
        return { status: "match_in_progress" as const };
      }

      const activeMembers = await tx.roomMember.findMany({
        where: { roomId: room.id, status: "active" },
        select: { userId: true, isReady: true },
      });
      const gate = evaluateRoomStart(
        { status: room.status, mode: room.mode, hostUserId: room.hostUserId },
        activeMembers,
      );
      if (!gate.canStart) {
        if (gate.startBlocker === "not_enough_players") {
          return { status: "not_enough_players" as const, minPlayers: gate.minPlayers };
        }
        return { status: "players_not_ready" as const };
      }

      const updatedRoom = await tx.room.update({
        where: { id: room.id },
        data: {
          status: "in_progress",
          startedAt: now,
          expiresAt: nextStagedExpiry(now),
          version: { increment: 1 },
        },
      });

      await emitRoomNotification(
        tx,
        {
          roomCode: updatedRoom.code,
          version: updatedRoom.version,
          type: "match_started",
          actorUserId: userId,
        },
        now,
      );

      return { status: "started" as const, snapshot: await buildSnapshot(tx, updatedRoom, userId) };
    },
  );
}

export async function returnToLobby(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: ServiceOptions = {},
) {
  const parsed = roomCodeInputSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }
  return withMemberRoom(
    prisma,
    parsed.data.code,
    userId,
    options,
    { hostOnly: true, requireStatus: "in_progress" },
    async (tx, room, now) => {
      if (await hasActiveNonTerminalMatchInTx(tx, room.id, now)) {
        return { status: "match_in_progress" as const };
      }

      await tx.roomMember.updateMany({
        where: { roomId: room.id, status: "active" },
        data: { isReady: false },
      });

      const updatedRoom = await tx.room.update({
        where: { id: room.id },
        data: {
          status: "waiting",
          startedAt: null,
          expiresAt: nextWaitingExpiry(now),
          version: { increment: 1 },
        },
      });

      await emitRoomNotification(
        tx,
        {
          roomCode: updatedRoom.code,
          version: updatedRoom.version,
          type: "returned_to_lobby",
          actorUserId: userId,
        },
        now,
      );

      return {
        status: "returned" as const,
        snapshot: await buildSnapshot(tx, updatedRoom, userId),
      };
    },
  );
}

export async function closeRoom(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  options: ServiceOptions = {},
) {
  const parsed = roomCodeInputSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" as const, error: parsed.error.issues[0].message };
  }
  return withMemberRoom(
    prisma,
    parsed.data.code,
    userId,
    options,
    { hostOnly: true },
    async (tx, room, now) => {
      const activeMatch = await getActiveNonTerminalMatchInTx(tx, room.id, now);
      if (activeMatch && activeMatch.status !== "countdown") {
        return { status: "match_in_progress" as const };
      }
      await closeRoomAndReleaseMembers(tx, room.id, now, "room_closed", userId);
      return { status: "closed" as const };
    },
  );
}

export async function getActiveRoomForUser(
  prisma: PrismaClient,
  userId: string,
  options: ServiceOptions = {},
): Promise<{
  code: string;
  formattedCode: string;
  name: string;
  mode: RoomMode;
  status: RoomStatus;
} | null> {
  const now = resolveNow(options);
  const membership = await prisma.roomMember.findFirst({
    where: { userId, status: "active" },
    include: { room: true },
  });
  if (!membership) return null;

  if (isRoomExpired(membership.room, now)) {
    await expireRoomById(prisma, membership.room.id, now);
    return null;
  }
  if (membership.room.status === "closed") return null;

  return {
    code: membership.room.code,
    formattedCode: formatRoomCode(membership.room.code),
    name: membership.room.name,
    mode: membership.room.mode,
    status: membership.room.status,
  };
}

export async function getRoomSnapshot(
  prisma: PrismaClient,
  userId: string,
  rawCode: string,
  options: ServiceOptions = {},
) {
  const now = resolveNow(options);
  const room = await loadRoomWithExpiry(prisma, rawCode, now);
  if (!room) return { status: "not_found" as const };

  const membership = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId: room.id, userId } },
    select: { status: true },
  });

  if (membership?.status === "kicked") return { status: "kicked" as const };
  if (!membership) return { status: "not_member" as const };
  if (room.status === "closed") {
    return {
      status: "closed" as const,
      room: {
        code: room.code,
        formattedCode: formatRoomCode(room.code),
        name: room.name,
        mode: room.mode,
        closedAt: room.closedAt ? room.closedAt.toISOString() : null,
      },
    };
  }
  if (membership.status !== "active") return { status: "not_member" as const };

  return { status: "ok" as const, snapshot: await buildSnapshot(prisma, room, userId) };
}

export async function getRoomJoinPreview(
  prisma: PrismaClient,
  userId: string,
  rawCode: string,
  options: ServiceOptions = {},
) {
  const now = resolveNow(options);
  const room = await loadRoomWithExpiry(prisma, rawCode, now);
  if (!room) return { status: "not_found" as const };

  const membership = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId: room.id, userId } },
    select: { status: true },
  });

  if (membership?.status === "kicked") return { status: "kicked" as const };
  if (room.status === "closed") return { status: "closed" as const };
  if (membership?.status === "active") {
    return { status: "already_member" as const, code: room.code };
  }

  const [activeCount, viewerActiveRoom] = await Promise.all([
    prisma.roomMember.count({ where: { roomId: room.id, status: "active" } }),
    getActiveRoomForUser(prisma, userId, options),
  ]);

  const preview: RoomJoinPreview = {
    code: room.code,
    formattedCode: formatRoomCode(room.code),
    name: room.name,
    mode: room.mode,
    status: room.status,
    activeCount,
    maxPlayers: room.maxPlayers,
    viewerActiveRoomCode: viewerActiveRoom?.code ?? null,
  };

  return { status: "preview" as const, preview };
}

export async function getAuthorizedRoomMemberAvatarFile(
  prisma: PrismaClient,
  viewerUserId: string,
  rawCode: string,
  targetUserId: string,
  options: ServiceOptions = {},
): Promise<string | null> {
  const trimmedTarget = targetUserId.trim();
  if (!trimmedTarget || trimmedTarget.length > 128) return null;

  const now = resolveNow(options);
  const room = await loadRoomWithExpiry(prisma, rawCode, now);
  if (!room || room.status === "closed") return null;

  const userIds = viewerUserId === trimmedTarget ? [viewerUserId] : [viewerUserId, trimmedTarget];
  const activeMembers = await prisma.roomMember.findMany({
    where: { roomId: room.id, status: "active", userId: { in: userIds } },
    select: {
      userId: true,
      player: { select: { avatar: true, avatarFile: true } },
    },
  });

  const viewerActive = activeMembers.some((member) => member.userId === viewerUserId);
  const targetMember = activeMembers.find((member) => member.userId === trimmedTarget);
  if (!viewerActive || !targetMember) return null;
  if (targetMember.player.avatar !== "custom" || !targetMember.player.avatarFile) return null;

  return targetMember.player.avatarFile;
}

export async function authorizeRealtimeConnection(
  prisma: PrismaClient,
  userId: string,
  rawCode: string,
  options: ServiceOptions = {},
) {
  const now = resolveNow(options);
  const room = await loadRoomWithExpiry(prisma, rawCode, now);
  if (!room) return { status: "not_found" as const };

  const membership = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId: room.id, userId } },
    select: { status: true },
  });

  if (membership?.status === "kicked") return { status: "kicked" as const };
  if (room.status === "closed") return { status: "closed" as const };
  if (membership?.status !== "active") return { status: "not_member" as const };

  return { status: "ok" as const, roomCode: room.code, version: room.version };
}
