-- Apply explicitly to a dedicated, empty notes database. Never run from a build.
BEGIN;
SET LOCAL ROLE studio_notes_owner;
SET LOCAL search_path = pg_catalog, pg_temp;
DO $$
BEGIN
  IF current_database() <> 'studio_notes' OR EXISTS (
    SELECT FROM pg_roles WHERE rolname = current_user AND
      (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
  ) THEN RAISE EXCEPTION 'Wrong Studio target or owner'; END IF;
END $$;
CREATE SCHEMA sticky_notes;
REVOKE ALL ON SCHEMA sticky_notes FROM PUBLIC;

-- The lock is scoped to the single Hall. No extensions or other schemas required.
CREATE TABLE sticky_notes.allocator (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  desktop_next integer NOT NULL DEFAULT 0 CHECK (desktop_next >= 0),
  mobile_next integer NOT NULL DEFAULT 0 CHECK (mobile_next >= 0)
);
INSERT INTO sticky_notes.allocator DEFAULT VALUES;

-- The rendered paper rotates around its centre. Reserve half of the 4px gap
-- on either side. The GiST exclusions also guard against competing writers.
CREATE FUNCTION sticky_notes.footprint(
  x float8, y float8, angle float8, width float8, height float8
) RETURNS box LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT box(point(x - dx, y - dy), point(x + dx, y + dy))
  FROM (SELECT
    (abs(cos(radians(angle))) * width + abs(sin(radians(angle))) * height) / 2 + 2 AS dx,
    (abs(sin(radians(angle))) * width + abs(cos(radians(angle))) * height) / 2 + 2 AS dy
  ) AS rotated
$$;

CREATE TABLE sticky_notes.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden','deleted')),
  message text NOT NULL CHECK (octet_length(message) <= 8192),
  name text NOT NULL DEFAULT '' CHECK (octet_length(name) <= 2048),
  layout_version smallint NOT NULL DEFAULT 1 CHECK (layout_version > 0),
  desktop_x float8 NOT NULL,
  desktop_y float8 NOT NULL,
  desktop_angle float8 NOT NULL CHECK (desktop_angle BETWEEN -180 AND 180),
  desktop_height float8 NOT NULL CHECK (desktop_height BETWEEN 174 AND 4096),
  mobile_x float8 NOT NULL,
  mobile_y float8 NOT NULL,
  mobile_angle float8 NOT NULL CHECK (mobile_angle BETWEEN -180 AND 180),
  mobile_height float8 NOT NULL CHECK (mobile_height BETWEEN 144 AND 4096),
  desktop_area box GENERATED ALWAYS AS
    (sticky_notes.footprint(desktop_x, desktop_y, desktop_angle, 212, desktop_height)) STORED,
  mobile_area box GENERATED ALWAYS AS
    (sticky_notes.footprint(mobile_x, mobile_y, mobile_angle, 158, mobile_height)) STORED,
  CHECK (CASE WHEN status = 'deleted' THEN message = '' AND name = ''
              ELSE message ~ '[^[:space:]]' END),
  CHECK (length(message) - length(replace(message, E'\n','')) <= 2),
  CHECK (position(E'\r' in message) = 0 AND name !~ E'[\r\n]'),
  EXCLUDE USING gist (desktop_area WITH &&),
  EXCLUDE USING gist (mobile_area WITH &&)
);
CREATE INDEX notes_visible_created ON sticky_notes.notes (created_at, id) WHERE status = 'visible';
REVOKE ALL ON ALL TABLES IN SCHEMA sticky_notes FROM PUBLIC;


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

-- Moderator cleanup for quiet periods.
CREATE FUNCTION sticky_notes.expire_submissions() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  DELETE FROM sticky_notes.recent_submissions WHERE accepted_at <= statement_timestamp() - interval '1 hour'
$$;
REVOKE ALL ON FUNCTION sticky_notes.expire_submissions() FROM PUBLIC;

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
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sticky_notes FROM PUBLIC;
COMMIT;
