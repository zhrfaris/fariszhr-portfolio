-- Apply explicitly to a dedicated, empty notes database. Never run from a build.
BEGIN;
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
COMMIT;
