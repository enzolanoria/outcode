-- Phase 2: Single-Use LAN Auth Handoff & Hidden-Test Count Isolation View
-- Additive and reversible migration. Does not alter or drop any existing tables.
--
-- Reversible rollback SQL (run manually only if rolling back Phase 2):
--   DROP VIEW IF EXISTS "problem_revision_hidden_counts";
--   DROP TABLE IF EXISTS "lan_auth_handoff";

-- CreateTable: single-use, short-lived LAN authentication handoff codes.
-- Stores ONLY an HMAC-SHA256 hex digest (64 chars) of the one-time code, never plaintext.
CREATE TABLE "lan_auth_handoff" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),

    CONSTRAINT "lan_auth_handoff_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lan_auth_handoff_code_hash_hex_check" CHECK (char_length("codeHash") = 64),
    CONSTRAINT "lan_auth_handoff_expires_after_created_check" CHECK ("expiresAt" > "createdAt")
);

CREATE UNIQUE INDEX "lan_auth_handoff_codeHash_key" ON "lan_auth_handoff"("codeHash");
CREATE INDEX "lan_auth_handoff_userId_createdAt_idx" ON "lan_auth_handoff"("userId", "createdAt");
CREATE INDEX "lan_auth_handoff_expiresAt_idx" ON "lan_auth_handoff"("expiresAt");

ALTER TABLE "lan_auth_handoff"
    ADD CONSTRAINT "lan_auth_handoff_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateView: exposes ONLY aggregate hidden test counts per problem revision.
-- Because PostgreSQL views run with the view owner's privileges by default, granting SELECT
-- on this view to `outcode_online_practice` lets online practice display accurate hidden-test
-- totals while RLS on `problem_test_case` keeps hidden inputs and expected outputs 100% invisible.
CREATE OR REPLACE VIEW "problem_revision_hidden_counts" AS
SELECT
    "problemRevisionId",
    COUNT(*)::integer AS "hiddenTestCount"
FROM "problem_test_case"
WHERE "isHidden" = true
GROUP BY "problemRevisionId";
