-- Reversible teardown script for Phase 1 + Phase 2 least-privilege PostgreSQL roles & RLS policies.
-- Run as the database owner (`postgres` / `DIRECT_URL`) only if rolling back roles.

DROP POLICY IF EXISTS code_draft_online_practice_only ON "code_draft";
DROP POLICY IF EXISTS code_draft_lan_host_all ON "code_draft";
ALTER TABLE "code_draft" DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS problem_test_case_online_practice_public_only ON "problem_test_case";
DROP POLICY IF EXISTS problem_test_case_lan_host_all ON "problem_test_case";
ALTER TABLE "problem_test_case" DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS submission_case_result_online_practice_public_only ON "submission_case_result";
DROP POLICY IF EXISTS submission_case_result_lan_host_all ON "submission_case_result";
ALTER TABLE "submission_case_result" DISABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'outcode_online_practice') THEN
        REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM outcode_online_practice;
        REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM outcode_online_practice;
        REVOKE USAGE ON SCHEMA public FROM outcode_online_practice;
        DROP ROLE outcode_online_practice;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'outcode_lan_host') THEN
        REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM outcode_lan_host;
        REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM outcode_lan_host;
        REVOKE USAGE ON SCHEMA public FROM outcode_lan_host;
        DROP ROLE outcode_lan_host;
    END IF;
END
$$;
