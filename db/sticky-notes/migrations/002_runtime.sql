-- Only in the dedicated database, after 001. Roles are provisioned separately.
BEGIN;
SET LOCAL ROLE studio_notes_owner;
SET LOCAL search_path = pg_catalog, pg_temp;
DO $$
BEGIN
  IF current_database() <> 'studio_notes' OR
    (SELECT count(*) FROM pg_roles r WHERE rolname IN
      ('studio_notes_runtime','studio_notes_moderator','studio_notes_backup')
     AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
     AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member = r.oid)) <> 3
  THEN RAISE EXCEPTION 'Invalid Studio roles or database'; END IF;
END $$;

-- Runtime never gets table privileges. Do not project request IDs, hidden copy
-- or rate markers, even when looking up a legitimate replay.
CREATE VIEW sticky_notes.visible AS
 SELECT id, message, name, desktop_x, desktop_y, desktop_angle, desktop_height,
        mobile_x, mobile_y, mobile_angle, mobile_height
 FROM sticky_notes.notes WHERE status='visible';

CREATE FUNCTION sticky_notes.in_window(small boolean, region box)
RETURNS SETOF sticky_notes.visible
LANGUAGE sql SECURITY DEFINER STABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
 SELECT id, message, name, desktop_x, desktop_y, desktop_angle, desktop_height,
        mobile_x, mobile_y, mobile_angle, mobile_height
 FROM sticky_notes.notes WHERE status='visible'
   AND width(region) <= 16384 AND height(region) <= 16384
   AND CASE WHEN small THEN mobile_area && region ELSE desktop_area && region END
 ORDER BY created_at, id
$$;

CREATE FUNCTION sticky_notes.lock_hall()
RETURNS TABLE(desktop_next int, mobile_next int)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
 SELECT a.desktop_next, a.mobile_next FROM sticky_notes.allocator a WHERE singleton FOR UPDATE
$$;

CREATE FUNCTION sticky_notes.replay(k uuid)
RETURNS TABLE(note sticky_notes.visible)
LANGUAGE sql SECURITY DEFINER STABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
 SELECT v FROM sticky_notes.notes n LEFT JOIN sticky_notes.visible v USING (id) WHERE n.request_id=k
$$;

CREATE FUNCTION sticky_notes.occupied(small boolean, region box)
RETURNS boolean LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
 SELECT CASE WHEN small THEN EXISTS (SELECT FROM sticky_notes.notes WHERE mobile_area && region)
                         ELSE EXISTS (SELECT FROM sticky_notes.notes WHERE desktop_area && region) END
$$;

-- All writes go through admission. A collision, a stale cursor or a failed
-- insert rolls back the admission and both reservations together.
CREATE FUNCTION sticky_notes.publish(
 k uuid, body text, author text, actor text, fingerprint text, net text, previous_net text,
 dx float8, dy float8, da float8, dh float8, mx float8, my float8, ma float8, mh float8,
 next_d int, next_m int)
RETURNS TABLE(note_id uuid, wait_seconds int, duplicate boolean)
LANGUAGE plpgsql STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 SELECT a.wait_seconds, a.duplicate INTO STRICT wait_seconds, duplicate
 FROM sticky_notes.reserve_submission(actor, fingerprint, net, previous_net) a;
 IF wait_seconds = 0 THEN
   UPDATE sticky_notes.allocator SET desktop_next=next_d, mobile_next=next_m
    WHERE singleton AND desktop_next < next_d AND mobile_next < next_m;
   IF NOT FOUND THEN RAISE EXCEPTION 'Invalid cursor'; END IF;
   INSERT INTO sticky_notes.notes(request_id, message, name, desktop_x, desktop_y, desktop_angle,
     desktop_height, mobile_x, mobile_y, mobile_angle, mobile_height)
   VALUES(k, body, author, dx, dy, da, dh, mx, my, ma, mh) RETURNING id INTO note_id;
 END IF;
 RETURN NEXT;
END $$;

CREATE FUNCTION sticky_notes.moderate(k uuid, action text)
RETURNS boolean LANGUAGE plpgsql STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 IF action NOT IN ('hidden','visible','deleted') THEN RAISE EXCEPTION 'Invalid status'; END IF;
 UPDATE sticky_notes.notes SET status=action,
   message=CASE WHEN action='deleted' THEN '' ELSE message END,
   name=CASE WHEN action='deleted' THEN '' ELSE name END
 WHERE id=k AND status<>'deleted';
 RETURN FOUND;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sticky_notes FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA sticky_notes FROM PUBLIC;
GRANT USAGE ON SCHEMA sticky_notes TO studio_notes_runtime, studio_notes_backup, studio_notes_moderator;
GRANT EXECUTE ON FUNCTION sticky_notes.in_window(boolean,box), sticky_notes.lock_hall(),
 sticky_notes.replay(uuid), sticky_notes.occupied(boolean,box),
 sticky_notes.publish(uuid,text,text,text,text,text,text,float8,float8,float8,float8,float8,float8,float8,float8,int,int)
 TO studio_notes_runtime;
GRANT SELECT (id, created_at, status, name, message) ON sticky_notes.notes TO studio_notes_moderator;
GRANT EXECUTE ON FUNCTION sticky_notes.moderate(uuid,text), sticky_notes.expire_submissions()
 TO studio_notes_moderator;
GRANT SELECT ON sticky_notes.notes, sticky_notes.allocator TO studio_notes_backup;
COMMIT;
