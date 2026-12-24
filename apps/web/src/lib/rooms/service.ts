import "server-only";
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

type ServiceOptions = {
  now?: () => Date;
};

type CreateRoomOptions = ServiceOptions & {
  generateCode?: () => string;
};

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

async function closeRoomAndReleaseMembers(
  tx: TxClient,
  roomId: string,
  now: Date,
): Promise<Room> {
  await tx.roomMember.updateMany({
    where: { roomId, status: "active" },
    data: { status: "left", isReady: false },
  });
  return tx.room.update({
    where: { id: roomId },
    data: { status: "closed", closedAt: now },
  });
}

async function expireRoomIfNeeded(tx: TxClient, room: Room, now: Date): Promise<Room> {
  if (!isRoomExpired(room, now)) return room;
  return closeRoomAndReleaseMembers(tx, room.id, now);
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

  return {
    id: room.id,
    code: room.code,
    formattedCode: formatRoomCode(room.code),
    name: room.name,
    mode: room.mode,
    status: room.status,
    maxPlayers: room.maxPlayers,
    minPlayers,
    hostUserId: room.hostUserId,
    startedAt: room.startedAt ? room.startedAt.toISOString() : null,
    closedAt: room.closedAt ? room.closedAt.toISOString() : null,
    expiresAt: room.expiresAt.toISOString(),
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

  const nowFn = options.now ?? (() => new Date());
  const codeFn = options.generateCode ?? generateRoomCode;

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const candidateCode = normalizeRoomCode(codeFn());
    if (!isValidRoomCode(candidateCode)) {
      return { status: "code_unavailable" as const };
    }

    try {
      return await prisma.$transaction(
        async (tx) => {
          const now = nowFn();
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
            data: {
              roomId: room.id,
              userId,
              status: "active",
              isReady: false,
              joinedAt: now,
            },
          });

          const snapshot = await buildSnapshot(tx, room, userId);
          return { status: "created" as const, snapshot };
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

  const nowFn = options.now ?? (() => new Date());

  return prisma.$transaction(
    async (tx) => {
      const now = nowFn();
      await lockUserRow(tx, userId);

      const profile = await tx.playerProfile.findUnique({
        where: { userId },
        select: { userId: true },
      });
      if (!profile) return { status: "profile_required" as const };

      const [existingMembership, targetLookup] = await Promise.all([
        tx.roomMember.findFirst({
          where: { userId, status: "active" },
          select: { roomId: true },
        }),
        tx.room.findUnique({
          where: { code: parsed.data.code },
          select: { id: true },
        }),
      ]);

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

      const existingTargetMembership = await tx.roomMember.findUnique({
        where: { roomId_userId: { roomId: targetRoom.id, userId } },
      });

      if (existingTargetMembership?.status === "active") {
        const snapshot = await buildSnapshot(tx, targetRoom, userId);
        return { status: "joined" as const, snapshot };
      }
      if (existingTargetMembership?.status === "kicked") {
        return { status: "kicked" as const };
      }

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
        create: {
          roomId: targetRoom.id,
          userId,
          status: "active",
          isReady: false,
          joinedAt: now,
        },
        update: {
          status: "active",
          isReady: false,
          joinedAt: now,
        },
      });

      const updatedRoom = await tx.room.update({
        where: { id: targetRoom.id },
        data: { expiresAt: nextWaitingExpiry(now) },
      });

      const snapshot = await buildSnapshot(tx, updatedRoom, userId);
      return { status: "joined" as const, snapshot };
    },
    { isolationLevel: "ReadCommitted" },
  );
}

async function withLockedRoom<T>(
  prisma: PrismaClient,
  code: string,
  now: Date,
  handler: (tx: TxClient, room: Room) => Promise<T>,
): Promise<T | { status: "not_found" } | { status: "closed" }> {
  const lookup = await prisma.room.findUnique({ where: { code }, select: { id: true } });
  if (!lookup) return { status: "not_found" as const };

  return prisma.$transaction(
    async (tx) => {
      await lockRoomRows(tx, [lookup.id]);
      const raw = await tx.room.findUnique({ where: { id: lookup.id } });
      if (!raw) return { status: "not_found" as const };

      const room = await expireRoomIfNeeded(tx, raw, now);
      if (room.status === "closed") return { status: "closed" as const };

      return handler(tx, room);
    },
    { isolationLevel: "ReadCommitted" },
  );
}

async function requireActiveMember(tx: TxClient, roomId: string, userId: string): Promise<boolean> {
  const member = await tx.roomMember.findUnique({
    where: { roomId_userId: { roomId, userId } },
    select: { status: true },
  });
  return member?.status === "active";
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
  const now = (options.now ?? (() => new Date()))();

  return withLockedRoom(prisma, parsed.data.code, now, async (tx, room) => {
    if (!(await requireActiveMember(tx, room.id, userId))) {
      return { status: "not_member" as const };
    }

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
      await tx.room.update({
        where: { id: room.id },
        data: { status: "closed", closedAt: now },
      });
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
    if (room.status === "in_progress" && remaining.length < minPlayers) {
      await tx.roomMember.updateMany({
        where: { roomId: room.id, status: "active" },
        data: { isReady: false },
      });
      await tx.room.update({
        where: { id: room.id },
        data: {
          hostUserId: nextHostUserId,
          status: "waiting",
          startedAt: null,
          expiresAt: nextWaitingExpiry(now),
        },
      });
    } else {
      await tx.room.update({
        where: { id: room.id },
        data: {
          hostUserId: nextHostUserId,
          expiresAt: room.status === "waiting" ? nextWaitingExpiry(now) : room.expiresAt,
        },
      });
    }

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
  const now = (options.now ?? (() => new Date()))();

  return withLockedRoom(prisma, parsed.data.code, now, async (tx, room) => {
    if (!(await requireActiveMember(tx, room.id, userId))) {
      return { status: "not_member" as const };
    }
    if (room.hostUserId === userId) return { status: "forbidden" as const };
    if (room.status !== "waiting") return { status: "not_waiting" as const };

    await tx.roomMember.update({
      where: { roomId_userId: { roomId: room.id, userId } },
      data: { isReady: parsed.data.isReady },
    });

    const updatedRoom = await tx.room.update({
      where: { id: room.id },
      data: { expiresAt: nextWaitingExpiry(now) },
    });

    const snapshot = await buildSnapshot(tx, updatedRoom, userId);
    return { status: "updated" as const, snapshot };
  });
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
  const now = (options.now ?? (() => new Date()))();

  return withLockedRoom(prisma, parsed.data.code, now, async (tx, room) => {
    if (!(await requireActiveMember(tx, room.id, userId))) {
      return { status: "not_member" as const };
    }
    if (room.hostUserId !== userId) return { status: "forbidden" as const };
    if (room.status !== "waiting") return { status: "not_waiting" as const };

    const activeCount = await tx.roomMember.count({
      where: { roomId: room.id, status: "active" },
    });
    if (parsed.data.maxPlayers < activeCount) {
      return { status: "capacity_too_small" as const, activeCount };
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
      },
    });

    const snapshot = await buildSnapshot(tx, updatedRoom, userId);
    return { status: "updated" as const, snapshot };
  });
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
  const now = (options.now ?? (() => new Date()))();

  return withLockedRoom(prisma, parsed.data.code, now, async (tx, room) => {
    if (!(await requireActiveMember(tx, room.id, userId))) {
      return { status: "not_member" as const };
    }
    if (room.hostUserId !== userId) return { status: "forbidden" as const };
    if (room.status !== "waiting") return { status: "not_waiting" as const };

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
      data: { expiresAt: nextWaitingExpiry(now) },
    });

    const snapshot = await buildSnapshot(tx, updatedRoom, userId);
    return { status: "kicked" as const, snapshot };
  });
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
  const now = (options.now ?? (() => new Date()))();

  return withLockedRoom(prisma, parsed.data.code, now, async (tx, room) => {
    if (!(await requireActiveMember(tx, room.id, userId))) {
      return { status: "not_member" as const };
    }
    if (room.hostUserId !== userId) return { status: "forbidden" as const };
    if (room.status !== "waiting") return { status: "not_waiting" as const };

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
      },
    });

    const snapshot = await buildSnapshot(tx, updatedRoom, userId);
    return { status: "transferred" as const, snapshot };
  });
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
  const now = (options.now ?? (() => new Date()))();

  return withLockedRoom(prisma, parsed.data.code, now, async (tx, room) => {
    if (!(await requireActiveMember(tx, room.id, userId))) {
      return { status: "not_member" as const };
    }
    if (room.hostUserId !== userId) return { status: "forbidden" as const };
    if (room.status !== "waiting") return { status: "not_waiting" as const };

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
      },
    });

    const snapshot = await buildSnapshot(tx, updatedRoom, userId);
    return { status: "started" as const, snapshot };
  });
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
  const now = (options.now ?? (() => new Date()))();

  return withLockedRoom(prisma, parsed.data.code, now, async (tx, room) => {
    if (!(await requireActiveMember(tx, room.id, userId))) {
      return { status: "not_member" as const };
    }
    if (room.hostUserId !== userId) return { status: "forbidden" as const };
    if (room.status !== "in_progress") return { status: "not_in_progress" as const };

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
      },
    });

    const snapshot = await buildSnapshot(tx, updatedRoom, userId);
    return { status: "returned" as const, snapshot };
  });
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
  const now = (options.now ?? (() => new Date()))();

  return withLockedRoom(prisma, parsed.data.code, now, async (tx, room) => {
    if (!(await requireActiveMember(tx, room.id, userId))) {
      return { status: "not_member" as const };
    }
    if (room.hostUserId !== userId) return { status: "forbidden" as const };

    await closeRoomAndReleaseMembers(tx, room.id, now);
    return { status: "closed" as const };
  });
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
  const now = (options.now ?? (() => new Date()))();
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
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(code)) return { status: "not_found" as const };
  const now = (options.now ?? (() => new Date()))();

  let room = await prisma.room.findUnique({ where: { code } });
  if (!room) return { status: "not_found" as const };

  if (isRoomExpired(room, now)) {
    room = await expireRoomById(prisma, room.id, now);
    if (!room) return { status: "not_found" as const };
  }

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

  const snapshot = await buildSnapshot(prisma, room, userId);
  return { status: "ok" as const, snapshot };
}

export async function getRoomJoinPreview(
  prisma: PrismaClient,
  userId: string,
  rawCode: string,
  options: ServiceOptions = {},
) {
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(code)) return { status: "not_found" as const };
  const now = (options.now ?? (() => new Date()))();

  let room = await prisma.room.findUnique({ where: { code } });
  if (!room) return { status: "not_found" as const };

  if (isRoomExpired(room, now)) {
    room = await expireRoomById(prisma, room.id, now);
    if (!room) return { status: "not_found" as const };
  }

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
