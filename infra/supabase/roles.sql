-- Phase 1 + Phase 2: Least-Privilege PostgreSQL Roles & RLS Isolation for Hybrid Outcode Deployment
-- (Supabase Free & Isolated Tests)
--
-- Creates two non-superuser, non-DDL database roles:
--   1. `outcode_online_practice` (Vercel Hobby Online Practice):
--        - Read/write ONLY on auth, profile, First Commit, practice-scoped drafts (enforced by RLS),
--          isolated `browser_practice_check`, and visitor analytics.
--        - `SELECT, INSERT, DELETE` ONLY (NO `UPDATE`) on `lan_auth_handoff` so Vercel can issue
--          and prune expired single-use LAN handoff codes without being able to redeem them.
--        - Read-ONLY (`SELECT`) on curriculum/problem catalog, public-only `problem_test_case` rows
--          (enforced by RLS — hidden test inputs and expected outputs return 0 rows), the aggregate
--          `problem_revision_hidden_counts` view (integer count only), `submission` (for server-verified
--          Solved badges), and public-only `submission_case_result` rows (enforced by RLS).
--        - ZERO privileges on `room`, `room_member`, `match`, `match_participant`, `match_problem`,
--          `execution_job`, and `integrity_event`.
--        - ZERO write privileges on `submission`, `submission_case_result`, `problem`,
--          `problem_revision`, and `problem_test_case`.
--        - ZERO DDL privileges (cannot alter tables, views, policies, constraints, or triggers).
--
--   2. `outcode_lan_host` (Authoritative LAN Multiplayer Host — @outcode/web, @outcode/realtime, @outcode/worker):
--        - Full DML (`SELECT, INSERT, UPDATE, DELETE`) on all runtime tables (auth, rooms, matches,
--          competitive submissions, execution jobs, drafts, analytics).
--        - `SELECT, UPDATE` ONLY (NO `INSERT`, NO `DELETE`) on `lan_auth_handoff` so the LAN host
--          can atomically consume codes issued online without being able to forge new handoff codes.
--        - Read-ONLY (`SELECT`) on problem/curriculum catalog, `problem_revision_hidden_counts`,
--          and `browser_practice_check` (catalog seeding and migrations run via owner `DIRECT_URL`).
--        - ZERO DDL privileges (cannot drop `match_final_standings_immutable_trigger` or CHECK constraints).
--
-- Manual Supabase Setup:
--   1. Run `pnpm db:migrate` and `pnpm db:seed` first using the owner `DIRECT_URL`.
--   2. Run this script in Supabase SQL Editor.
--   3. Immediately set two distinct 32+ char random passwords via `ALTER ROLE ... WITH PASSWORD '...'`.
--   4. Never commit real passwords to Git.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'outcode_online_practice') THEN
        CREATE ROLE outcode_online_practice
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOREPLICATION
            NOBYPASSRLS;
    ELSE
        ALTER ROLE outcode_online_practice
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOREPLICATION
            NOBYPASSRLS;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'outcode_lan_host') THEN
        CREATE ROLE outcode_lan_host
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOREPLICATION
            NOBYPASSRLS;
    ELSE
        ALTER ROLE outcode_lan_host
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOREPLICATION
            NOBYPASSRLS;
    END IF;
END
$$;

-- Tighten schema privileges: neither runtime role may create objects or alter DDL in `public`.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM outcode_online_practice;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM outcode_lan_host;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM outcode_online_practice;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM outcode_lan_host;

GRANT USAGE ON SCHEMA public TO outcode_online_practice;
GRANT USAGE ON SCHEMA public TO outcode_lan_host;

-- ============================================================================
-- 1. `outcode_online_practice` (Vercel Hobby — Online Practice)
-- ============================================================================

-- Read/write tables strictly scoped to authentication, profiles, placement, practice drafts,
-- isolated browser practice checks, and landing visitor analytics.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    "user",
    "session",
    "account",
    "verification",
    "rate_limit",
    "player_profile",
    "first_commit_attempt",
    "code_draft",
    "browser_practice_check",
    "visitor_counter",
    "visitor_daily_stat",
    "visitor_session",
    "visitor_rate_limit"
TO outcode_online_practice;

-- Online practice can issue and prune expired LAN handoff codes, but CANNOT UPDATE/redeem them.
GRANT SELECT, INSERT, DELETE ON TABLE "lan_auth_handoff" TO outcode_online_practice;

-- Read-only (`SELECT` ONLY) on curriculum catalog, public test cases (RLS-filtered),
-- hidden-test aggregate counts view, and user submission summaries (public case results only via RLS).
GRANT SELECT ON TABLE
    "problem",
    "problem_revision",
    "problem_test_case",
    "problem_revision_hidden_counts",
    "learning_track",
    "curriculum_module",
    "topic",
    "problem_track_placement",
    "problem_topic",
    "problem_prerequisite",
    "submission",
    "submission_case_result"
TO outcode_online_practice;

-- Explicitly ensure ZERO privileges on multiplayer room/match, worker queue, and audit tables.
REVOKE ALL ON TABLE
    "room",
    "room_member",
    "match",
    "match_participant",
    "match_problem",
    "execution_job",
    "integrity_event"
FROM outcode_online_practice;

-- ============================================================================
-- 2. `outcode_lan_host` (LAN Multiplayer Host — Web + Realtime + Worker)
-- ============================================================================

-- Full runtime DML for competitive rooms, matches, authoritative submissions, worker queue,
-- integrity events, auth, profiles, drafts, and analytics.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    "user",
    "session",
    "account",
    "verification",
    "rate_limit",
    "player_profile",
    "first_commit_attempt",
    "room",
    "room_member",
    "code_draft",
    "submission",
    "submission_case_result",
    "execution_job",
    "integrity_event",
    "match",
    "match_participant",
    "match_problem",
    "visitor_counter",
    "visitor_daily_stat",
    "visitor_session",
    "visitor_rate_limit"
TO outcode_lan_host;

-- LAN host can read and atomically consume handoff codes, but CANNOT INSERT/forge new codes.
GRANT SELECT, UPDATE ON TABLE "lan_auth_handoff" TO outcode_lan_host;

-- Read-only (`SELECT` ONLY) on immutable problem/curriculum catalog and browser practice checks.
GRANT SELECT ON TABLE
    "problem",
    "problem_revision",
    "problem_test_case",
    "problem_revision_hidden_counts",
    "learning_track",
    "curriculum_module",
    "topic",
    "problem_track_placement",
    "problem_topic",
    "problem_prerequisite",
    "browser_practice_check"
TO outcode_lan_host;

-- ============================================================================
-- 3. Row-Level Security Policies
-- ============================================================================
-- Table owners (local dev / migrations) bypass RLS naturally because FORCE ROW LEVEL SECURITY
-- is intentionally not enabled.

-- 3a. `code_draft`: Prevent `outcode_online_practice` from reading or mutating competitive match drafts.
ALTER TABLE "code_draft" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS code_draft_online_practice_only ON "code_draft";
CREATE POLICY code_draft_online_practice_only
    ON "code_draft"
    FOR ALL
    TO outcode_online_practice
    USING ("matchId" IS NULL AND "scopeKey" = 'practice')
    WITH CHECK ("matchId" IS NULL AND "scopeKey" = 'practice');

DROP POLICY IF EXISTS code_draft_lan_host_all ON "code_draft";
CREATE POLICY code_draft_lan_host_all
    ON "code_draft"
    FOR ALL
    TO outcode_lan_host
    USING (true)
    WITH CHECK (true);

-- 3b. `problem_test_case`: Make hidden test cases 100% invisible (0 rows) to `outcode_online_practice`.
ALTER TABLE "problem_test_case" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS problem_test_case_online_practice_public_only ON "problem_test_case";
CREATE POLICY problem_test_case_online_practice_public_only
    ON "problem_test_case"
    FOR SELECT
    TO outcode_online_practice
    USING ("isHidden" = false);

DROP POLICY IF EXISTS problem_test_case_lan_host_all ON "problem_test_case";
CREATE POLICY problem_test_case_lan_host_all
    ON "problem_test_case"
    FOR SELECT
    TO outcode_lan_host
    USING (true);

-- 3c. `submission_case_result`: Prevent `outcode_online_practice` from reading hidden test verdicts/outputs.
ALTER TABLE "submission_case_result" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS submission_case_result_online_practice_public_only ON "submission_case_result";
CREATE POLICY submission_case_result_online_practice_public_only
    ON "submission_case_result"
    FOR SELECT
    TO outcode_online_practice
    USING ("isHidden" = false);

DROP POLICY IF EXISTS submission_case_result_lan_host_all ON "submission_case_result";
CREATE POLICY submission_case_result_lan_host_all
    ON "submission_case_result"
    FOR ALL
    TO outcode_lan_host
    USING (true)
    WITH CHECK (true);

-- After running this script in Supabase SQL Editor, set strong unique passwords:
--   ALTER ROLE outcode_online_practice WITH PASSWORD '<generate-32+-char-random-password-1>';
--   ALTER ROLE outcode_lan_host WITH PASSWORD '<generate-32+-char-random-password-2>';
