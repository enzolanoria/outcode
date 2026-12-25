BEGIN;

-- CreateEnum
CREATE TYPE "TrackStatus" AS ENUM ('active', 'upcoming');

-- Additive columns on problem (preserves all existing rows, revisions, test cases, and submissions)
ALTER TABLE "problem"
    ADD COLUMN "supportedLanguages" "Language"[] NOT NULL DEFAULT ARRAY['python', 'cpp', 'javascript']::"Language"[],
    ADD COLUMN "learningObjectives" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "conceptPracticeNote" TEXT;

ALTER TABLE "problem"
    ADD CONSTRAINT "problem_supported_languages_nonempty_check" CHECK (
        cardinality("supportedLanguages") >= 1
    );

-- CreateTable: learning_track
CREATE TABLE "learning_track" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "targetProblemCount" INTEGER NOT NULL DEFAULT 0,
    "status" "TrackStatus" NOT NULL DEFAULT 'active',
    "curriculumNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_track_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "learning_track_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length("slug") <= 40),
    CONSTRAINT "learning_track_order_check" CHECK ("orderIndex" >= 0),
    CONSTRAINT "learning_track_target_check" CHECK ("targetProblemCount" >= 0)
);

-- CreateTable: curriculum_module
CREATE TABLE "curriculum_module" (
    "id" TEXT NOT NULL,
    "trackId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "curriculum_module_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "curriculum_module_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length("slug") <= 64),
    CONSTRAINT "curriculum_module_order_check" CHECK ("orderIndex" >= 0)
);

-- CreateTable: topic
CREATE TABLE "topic" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "topic_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "topic_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length("slug") <= 64),
    CONSTRAINT "topic_order_check" CHECK ("orderIndex" >= 0)
);

-- CreateTable: problem_track_placement
CREATE TABLE "problem_track_placement" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "trackId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "problem_track_placement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "problem_track_placement_order_check" CHECK ("orderIndex" >= 0)
);

-- CreateTable: problem_topic
CREATE TABLE "problem_topic" (
    "problemId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,

    CONSTRAINT "problem_topic_pkey" PRIMARY KEY ("problemId", "topicId")
);

-- CreateTable: problem_prerequisite
CREATE TABLE "problem_prerequisite" (
    "problemId" TEXT NOT NULL,
    "prerequisiteProblemId" TEXT NOT NULL,

    CONSTRAINT "problem_prerequisite_pkey" PRIMARY KEY ("problemId", "prerequisiteProblemId"),
    CONSTRAINT "problem_prerequisite_no_self_check" CHECK ("problemId" <> "prerequisiteProblemId")
);

-- CreateIndex
CREATE UNIQUE INDEX "learning_track_slug_key" ON "learning_track"("slug");
CREATE UNIQUE INDEX "learning_track_code_key" ON "learning_track"("code");
CREATE INDEX "learning_track_orderIndex_idx" ON "learning_track"("orderIndex");

CREATE UNIQUE INDEX "curriculum_module_trackId_slug_key" ON "curriculum_module"("trackId", "slug");
CREATE UNIQUE INDEX "curriculum_module_id_trackId_key" ON "curriculum_module"("id", "trackId");
CREATE INDEX "curriculum_module_trackId_orderIndex_idx" ON "curriculum_module"("trackId", "orderIndex");

CREATE UNIQUE INDEX "topic_slug_key" ON "topic"("slug");
CREATE INDEX "topic_orderIndex_name_idx" ON "topic"("orderIndex", "name");

CREATE UNIQUE INDEX "problem_track_placement_problemId_moduleId_key" ON "problem_track_placement"("problemId", "moduleId");
CREATE INDEX "problem_track_placement_trackId_moduleId_orderIndex_idx" ON "problem_track_placement"("trackId", "moduleId", "orderIndex");
CREATE INDEX "problem_track_placement_problemId_idx" ON "problem_track_placement"("problemId");

CREATE INDEX "problem_topic_topicId_idx" ON "problem_topic"("topicId");
CREATE INDEX "problem_prerequisite_prerequisiteProblemId_idx" ON "problem_prerequisite"("prerequisiteProblemId");

-- AddForeignKey
ALTER TABLE "curriculum_module"
    ADD CONSTRAINT "curriculum_module_trackId_fkey"
    FOREIGN KEY ("trackId") REFERENCES "learning_track"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "problem_track_placement"
    ADD CONSTRAINT "problem_track_placement_problemId_fkey"
    FOREIGN KEY ("problemId") REFERENCES "problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "problem_track_placement"
    ADD CONSTRAINT "problem_track_placement_trackId_fkey"
    FOREIGN KEY ("trackId") REFERENCES "learning_track"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Composite FK guarantees every placement's module belongs to its declared track.
ALTER TABLE "problem_track_placement"
    ADD CONSTRAINT "problem_track_placement_moduleId_trackId_fkey"
    FOREIGN KEY ("moduleId", "trackId") REFERENCES "curriculum_module"("id", "trackId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "problem_topic"
    ADD CONSTRAINT "problem_topic_problemId_fkey"
    FOREIGN KEY ("problemId") REFERENCES "problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "problem_topic"
    ADD CONSTRAINT "problem_topic_topicId_fkey"
    FOREIGN KEY ("topicId") REFERENCES "topic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "problem_prerequisite"
    ADD CONSTRAINT "problem_prerequisite_problemId_fkey"
    FOREIGN KEY ("problemId") REFERENCES "problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "problem_prerequisite"
    ADD CONSTRAINT "problem_prerequisite_prerequisiteProblemId_fkey"
    FOREIGN KEY ("prerequisiteProblemId") REFERENCES "problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
