-- Explicit operator migration. No change to notes, positions or visitor copy.
BEGIN;
ALTER TABLE sticky_notes.limits
  ADD COLUMN network_minute integer NOT NULL DEFAULT 36 CHECK (network_minute > 0),
  ADD COLUMN network_hour integer NOT NULL DEFAULT 180 CHECK (network_hour > 0);
-- Pre-upgrade markers are left anonymous until they expire.
ALTER TABLE sticky_notes.recent_submissions
  ADD COLUMN network_tag text CHECK (network_tag ~ '^[0-9a-f]{64}$');
CREATE INDEX submissions_network ON sticky_notes.recent_submissions (network_tag, accepted_at DESC);

CREATE FUNCTION sticky_notes.reserve_submission(actor text, fingerprint text, current_net text, previous_net text)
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
  SELECT greatest(
    (SELECT accepted_at + interval '1 minute' FROM sticky_notes.recent_submissions
     WHERE sender_tag = actor AND accepted_at > at_time - interval '1 minute'
     ORDER BY accepted_at DESC OFFSET policy.sender_minute - 1 LIMIT 1),
    (SELECT accepted_at + interval '1 hour' FROM sticky_notes.recent_submissions
     WHERE sender_tag = actor ORDER BY accepted_at DESC OFFSET policy.sender_hour - 1 LIMIT 1),
    (SELECT accepted_at + interval '1 minute' FROM sticky_notes.recent_submissions
     WHERE network_tag IN (current_net, previous_net) AND accepted_at > at_time - interval '1 minute'
     ORDER BY accepted_at DESC OFFSET policy.network_minute - 1 LIMIT 1),
    (SELECT accepted_at + interval '1 hour' FROM sticky_notes.recent_submissions
     WHERE network_tag IN (current_net, previous_net)
     ORDER BY accepted_at DESC OFFSET policy.network_hour - 1 LIMIT 1),
    (SELECT accepted_at + interval '1 minute' FROM sticky_notes.recent_submissions
     WHERE accepted_at > at_time - interval '1 minute'
     ORDER BY accepted_at DESC OFFSET policy.global_minute - 1 LIMIT 1),
    (SELECT accepted_at + interval '1 hour' FROM sticky_notes.recent_submissions
     ORDER BY accepted_at DESC OFFSET policy.global_hour - 1 LIMIT 1))
    INTO retry_at;

  -- A real quota must take precedence over any editable duplicate warning.
  IF retry_at IS NOT NULL THEN
    RETURN QUERY SELECT greatest(1, ceil(extract(epoch FROM retry_at - at_time))::integer), false;
  ELSIF repeat_until IS NOT NULL THEN
    RETURN QUERY SELECT greatest(1, ceil(extract(epoch FROM repeat_until - at_time))::integer), true;
  ELSE
    INSERT INTO sticky_notes.recent_submissions (accepted_at, sender_tag, message_tag, network_tag)
      VALUES (at_time, actor, fingerprint, current_net);
    RETURN QUERY SELECT 0, false;
  END IF;
END
$$;
REVOKE ALL ON FUNCTION sticky_notes.reserve_submission(text,text,text,text) FROM PUBLIC;

-- Keep the previous signature for rollback. Older servers have no network
-- identity and share one conservative fallback bucket. Existing grants persist.
CREATE OR REPLACE FUNCTION sticky_notes.reserve_submission(actor text, fingerprint text)
RETURNS TABLE(wait_seconds integer, duplicate boolean)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM sticky_notes.reserve_submission(actor, fingerprint, repeat('0',64), repeat('0',64))
$$;
COMMIT;
