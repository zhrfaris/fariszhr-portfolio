-- Explicitly apply once, after 001_hall.sql. No visitor data is backfilled.
BEGIN;
CREATE TABLE sticky_notes.limits (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  sender_minute integer NOT NULL DEFAULT 3 CHECK (sender_minute > 0),
  sender_hour integer NOT NULL DEFAULT 20 CHECK (sender_hour > 0),
  global_minute integer NOT NULL DEFAULT 60 CHECK (global_minute > 0),
  global_hour integer NOT NULL DEFAULT 600 CHECK (global_hour > 0)
);
INSERT INTO sticky_notes.limits DEFAULT VALUES;

-- Deliberately separate from the public notes. No IP, cookie, note ID or text.
CREATE TABLE sticky_notes.recent_submissions (
  accepted_at timestamptz NOT NULL,
  sender_tag text NOT NULL CHECK (sender_tag ~ '^[0-9a-f]{64}$'),
  message_tag text NOT NULL CHECK (message_tag ~ '^[0-9a-f]{64}$')
);
CREATE INDEX submissions_time ON sticky_notes.recent_submissions (accepted_at DESC);
CREATE INDEX submissions_sender ON sticky_notes.recent_submissions (sender_tag, accepted_at DESC);
REVOKE ALL ON sticky_notes.recent_submissions, sticky_notes.limits FROM PUBLIC;

-- Called after replay lookup, inside the placement transaction. Pin the
-- search path and expose only the admission result to the unprivileged role.
CREATE FUNCTION sticky_notes.reserve_submission(actor text, fingerprint text)
RETURNS TABLE(wait_seconds integer, duplicate boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  at_time timestamptz;
  policy sticky_notes.limits%ROWTYPE;
  retry_at timestamptz;
  repeat_until timestamptz;
BEGIN
  PERFORM 1 FROM sticky_notes.allocator WHERE singleton FOR UPDATE;
  SELECT * INTO STRICT policy FROM sticky_notes.limits WHERE singleton;
  at_time := clock_timestamp();
  DELETE FROM sticky_notes.recent_submissions WHERE accepted_at <= at_time - interval '1 hour';

  SELECT max(accepted_at) + interval '1 minute' INTO repeat_until
    FROM sticky_notes.recent_submissions
    WHERE sender_tag = actor AND message_tag = fingerprint
      AND accepted_at > at_time - interval '1 minute';

  -- The Nth newest accepted submission determines when each sliding
  -- window frees a slot, even if a limit was just lowered.
  SELECT greatest(repeat_until,
    (SELECT accepted_at + interval '1 minute' FROM sticky_notes.recent_submissions
     WHERE sender_tag = actor AND accepted_at > at_time - interval '1 minute'
     ORDER BY accepted_at DESC OFFSET policy.sender_minute - 1 LIMIT 1),
    (SELECT accepted_at + interval '1 hour' FROM sticky_notes.recent_submissions
     WHERE sender_tag = actor ORDER BY accepted_at DESC OFFSET policy.sender_hour - 1 LIMIT 1),
    (SELECT accepted_at + interval '1 minute' FROM sticky_notes.recent_submissions
     WHERE accepted_at > at_time - interval '1 minute'
     ORDER BY accepted_at DESC OFFSET policy.global_minute - 1 LIMIT 1),
    (SELECT accepted_at + interval '1 hour' FROM sticky_notes.recent_submissions
     ORDER BY accepted_at DESC OFFSET policy.global_hour - 1 LIMIT 1))
    INTO retry_at;

  IF retry_at IS NULL THEN
    INSERT INTO sticky_notes.recent_submissions VALUES (at_time, actor, fingerprint);
    RETURN QUERY SELECT 0, false;
  ELSE
    RETURN QUERY SELECT greatest(1, ceil(extract(epoch FROM retry_at - at_time))::integer),
                        repeat_until IS NOT NULL;
  END IF;
END
$$;
REVOKE ALL ON FUNCTION sticky_notes.reserve_submission(text,text) FROM PUBLIC;

-- Also usable on a quiet Hall through the operator CLI.
CREATE FUNCTION sticky_notes.expire_submissions() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  DELETE FROM sticky_notes.recent_submissions WHERE accepted_at <= statement_timestamp() - interval '1 hour'
$$;
REVOKE ALL ON FUNCTION sticky_notes.expire_submissions() FROM PUBLIC;
COMMIT;
