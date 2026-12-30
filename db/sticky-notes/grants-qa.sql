-- Apply as schema owner after migrations 001–003. Provision the application
-- moderator and backup roles as separate ordinary logins without administrative rights.
BEGIN;
GRANT USAGE ON SCHEMA sticky_notes TO sticky_notes_qa;
GRANT EXECUTE ON FUNCTION sticky_notes.footprint(float8, float8, float8, float8, float8)
  TO sticky_notes_qa;
GRANT SELECT, UPDATE (desktop_next, mobile_next)
  ON sticky_notes.allocator TO sticky_notes_qa;
GRANT SELECT, INSERT (request_id, message, name, desktop_x, desktop_y, desktop_angle,
  desktop_height, mobile_x, mobile_y, mobile_angle, mobile_height)
  ON sticky_notes.notes TO sticky_notes_qa;

GRANT EXECUTE ON FUNCTION sticky_notes.reserve_submission(text,text),
  sticky_notes.reserve_submission(text,text,text,text) TO sticky_notes_qa;
GRANT USAGE ON SCHEMA sticky_notes TO sticky_notes_moderator;
GRANT SELECT (id, created_at, status, name, message), UPDATE (status, name, message)
  ON sticky_notes.notes TO sticky_notes_moderator;
GRANT EXECUTE ON FUNCTION sticky_notes.expire_submissions() TO sticky_notes_moderator;
GRANT USAGE ON SCHEMA sticky_notes TO sticky_notes_backup;
GRANT SELECT ON sticky_notes.notes, sticky_notes.allocator TO sticky_notes_backup;
COMMIT;
