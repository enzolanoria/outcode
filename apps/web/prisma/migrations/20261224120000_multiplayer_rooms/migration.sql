BEGIN;

CREATE TYPE "GameMode" AS ENUM ('rush', 'hunt', 'relay', 'blind', 'oracle', 'pixel');
CREATE TYPE "RoomStatus" AS ENUM ('waiting', 'in_progress', 'closed');
CREATE TYPE "RoomMemberStatus" AS ENUM ('active', 'left', 'kicked');

CREATE TABLE "room" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mode" "GameMode" NOT NULL DEFAULT 'rush',
    "status" "RoomStatus" NOT NULL DEFAULT 'waiting',
    "maxPlayers" INTEGER NOT NULL DEFAULT 4,
    "hostUserId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "room_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "room_code_format" CHECK ("code" ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
    CONSTRAINT "room_name_length" CHECK (char_length(btrim("name")) BETWEEN 1 AND 40),
    CONSTRAINT "room_max_players_range" CHECK ("maxPlayers" BETWEEN 2 AND 8),
    CONSTRAINT "room_lifecycle_check" CHECK (
        ("status" = 'waiting' AND "startedAt" IS NULL AND "closedAt" IS NULL)
        OR ("status" = 'in_progress' AND "startedAt" IS NOT NULL AND "closedAt" IS NULL)
        OR ("status" = 'closed' AND "closedAt" IS NOT NULL)
    )
);

CREATE TABLE "room_member" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "RoomMemberStatus" NOT NULL DEFAULT 'active',
    "isReady" BOOLEAN NOT NULL DEFAULT false,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "room_member_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "room_member_ready_active_check" CHECK ("status" = 'active' OR "isReady" = false)
);

CREATE UNIQUE INDEX "room_code_key" ON "room"("code");
CREATE INDEX "room_status_expiresAt_idx" ON "room"("status", "expiresAt");
CREATE INDEX "room_hostUserId_idx" ON "room"("hostUserId");

CREATE UNIQUE INDEX "room_member_roomId_userId_key" ON "room_member"("roomId", "userId");
CREATE INDEX "room_member_roomId_status_idx" ON "room_member"("roomId", "status");
CREATE INDEX "room_member_userId_status_idx" ON "room_member"("userId", "status");

-- A player may hold at most one active room membership at a time.
-- Expired rooms must release active memberships when closed so players are never trapped.
CREATE UNIQUE INDEX "room_member_active_user_key" ON "room_member"("userId") WHERE "status" = 'active';

ALTER TABLE "room" ADD CONSTRAINT "room_hostUserId_fkey"
    FOREIGN KEY ("hostUserId") REFERENCES "player_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "room_member" ADD CONSTRAINT "room_member_roomId_fkey"
    FOREIGN KEY ("roomId") REFERENCES "room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "room_member" ADD CONSTRAINT "room_member_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "player_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
