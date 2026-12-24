BEGIN;

ALTER TABLE "room" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "room" ADD CONSTRAINT "room_version_positive" CHECK ("version" >= 1);

COMMIT;
