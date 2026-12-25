-- Phase 07B: Competitive Match Scoring & Immutable Final Standings (strictly additive migration).
-- Adds nullable `finalStandings` JSONB snapshot on `match`, enforces presence on `completed`
-- matches, and prevents any mutation of persisted `finalStandings` once written.

ALTER TABLE "match"
    ADD COLUMN "finalStandings" JSONB;

ALTER TABLE "match"
    ADD CONSTRAINT "match_completed_final_standings_check" CHECK (
        "status" <> 'completed' OR "finalStandings" IS NOT NULL
    ) NOT VALID;

CREATE OR REPLACE FUNCTION prevent_match_final_standings_mutation()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD."finalStandings" IS NOT NULL AND NEW."finalStandings" IS DISTINCT FROM OLD."finalStandings" THEN
        RAISE EXCEPTION 'Match finalStandings are immutable once persisted';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER match_final_standings_immutable_trigger
BEFORE UPDATE ON "match"
FOR EACH ROW
EXECUTE FUNCTION prevent_match_final_standings_mutation();
