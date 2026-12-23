BEGIN;

-- Preserve preset avatars while permitting an initials fallback and an owned image.
CREATE TYPE "Avatar_new" AS ENUM ('robot', 'fox', 'initials', 'custom');

ALTER TABLE "player_profile" ALTER COLUMN "avatar" TYPE "Avatar_new"
    USING ("avatar"::text::"Avatar_new");

DROP TYPE "Avatar";
ALTER TYPE "Avatar_new" RENAME TO "Avatar";

ALTER TABLE "player_profile" ADD COLUMN "avatarFile" TEXT;
CREATE UNIQUE INDEX "player_profile_avatarFile_key" ON "player_profile"("avatarFile");

ALTER TABLE "player_profile" ADD CONSTRAINT "player_profile_avatar_file_check"
    CHECK (("avatar" = 'custom' AND "avatarFile" IS NOT NULL)
        OR ("avatar" <> 'custom' AND "avatarFile" IS NULL));

-- Self-reported experience does not carry forward as a verified classification.
CREATE TYPE "SkillClassification" AS ENUM ('unranked', 'beginner', 'intermediate', 'advanced', 'expert');

ALTER TABLE "player_profile" ADD COLUMN "skillClassification" "SkillClassification" NOT NULL DEFAULT 'unranked';
ALTER TABLE "player_profile" DROP COLUMN "experience";
DROP TYPE "Experience";

COMMIT;
