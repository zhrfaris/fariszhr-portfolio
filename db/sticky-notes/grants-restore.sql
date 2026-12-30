-- Only for an isolated, empty local restore drill. No application grants.
BEGIN;
GRANT USAGE ON SCHEMA sticky_notes TO sticky_notes_recovery;
GRANT SELECT, INSERT ON sticky_notes.notes TO sticky_notes_recovery;
GRANT SELECT, UPDATE (desktop_next, mobile_next) ON sticky_notes.allocator TO sticky_notes_recovery;
GRANT EXECUTE ON FUNCTION sticky_notes.footprint(float8, float8, float8, float8, float8)
  TO sticky_notes_recovery;
COMMIT;
