import "server-only";
import type { Query } from "./native";
import type { Target } from "./config";

// Check the actual connection on every transaction, including pooled sessions.
export async function verify(tx: Query, target: Target, role: "studio_notes_runtime" | "studio_notes_moderator" | "studio_notes_expiry" = "studio_notes_runtime") {
  await tx`SET LOCAL search_path = pg_catalog, pg_temp`;
  await tx`SET LOCAL statement_timeout = 5000`;
  await tx`SET LOCAL lock_timeout = 3000`;
  // TLS and mandatory binding are verified by libpq against the direct host.
  // A proxy's server-side pg_stat_ssl row describes a different connection.
  const local = target.kind === "local";
  const [row] = await tx`WITH expected AS (
    SELECT CASE WHEN current_user='studio_notes_runtime' THEN ARRAY[
      'sticky_notes.in_window(boolean,box)'::regprocedure,
      'sticky_notes.lock_hall()'::regprocedure,
      'sticky_notes.replay(uuid)'::regprocedure,
      'sticky_notes.occupied(boolean,box)'::regprocedure,
      'sticky_notes.publish(uuid,text,text,text,text,text,text,float8,float8,float8,float8,float8,float8,float8,float8,int,int)'::regprocedure
    ] WHEN current_user='studio_notes_expiry' THEN ARRAY['sticky_notes.expire_submissions()'::regprocedure]
    ELSE ARRAY['sticky_notes.expire_submissions()'::regprocedure,
                 'sticky_notes.moderate(uuid,text)'::regprocedure] END AS ids
  )
  SELECT (CASE WHEN ${local}::boolean THEN
      inet_server_addr() IS NULL AND current_setting('cluster_name') = 'studio_local'
    ELSE current_setting('neon.branch_id', true) = ${local ? "" : target.branch}
      AND current_setting('neon.endpoint_id', true) = ${local ? "" : target.endpoint}
      AND current_setting('server_version_num')::int / 10000 = 18
      AND current_setting('server_encoding') = 'UTF8'
      AND coalesce(nullif(current_setting('neon.project_id', true), ''), 'super-heart-28892278') = 'super-heart-28892278'
    END) AND current_database() = 'studio_notes'
    AND current_user = ${role} AND session_user = current_user AND r.rolcanlogin
    AND NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
    AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member IN (r.oid, o.oid))
    AND NOT (o.rolcanlogin OR o.rolsuper OR o.rolcreaterole OR o.rolcreatedb OR o.rolreplication OR o.rolbypassrls)
    AND (${local}::boolean OR NOT (r.rolinherit OR o.rolinherit))
    AND NOT EXISTS (SELECT FROM pg_database WHERE datdba IN (r.oid,o.oid))
    AND has_database_privilege(current_database(), 'CONNECT')
    AND NOT has_database_privilege(current_database(), 'CREATE,TEMP,CONNECT WITH GRANT OPTION')
    AND NOT has_schema_privilege('public','CREATE,USAGE')
    AND n.nspowner = o.oid AND has_schema_privilege(n.oid,'USAGE')
    AND NOT has_schema_privilege(n.oid,'CREATE,USAGE WITH GRANT OPTION')
    AND NOT EXISTS (SELECT FROM pg_class c WHERE c.relnamespace=n.oid
      AND c.relkind IN ('r','v','p','m','f') AND (c.relowner<>o.oid OR
        has_any_column_privilege(c.oid,'INSERT,UPDATE,REFERENCES') OR
        has_table_privilege(c.oid,'SELECT,DELETE,TRUNCATE,TRIGGER,MAINTAIN') OR
        (has_any_column_privilege(c.oid,'SELECT') AND
          (current_user<>'studio_notes_moderator' OR c.relname<>'notes'))))
    AND (current_user<>'studio_notes_moderator' OR NOT EXISTS (
      SELECT FROM pg_attribute a WHERE a.attrelid='sticky_notes.notes'::regclass AND a.attnum>0 AND NOT a.attisdropped
        AND (has_column_privilege(a.attrelid,a.attnum,'SELECT WITH GRANT OPTION') OR
             has_column_privilege(a.attrelid,a.attnum,'SELECT') <>
             (a.attname IN ('id','created_at','status','message','name')))))
    AND NOT EXISTS (SELECT FROM pg_proc f WHERE f.pronamespace=n.oid AND (
       has_function_privilege(f.oid,'EXECUTE') <> (f.oid = ANY(expected.ids)) OR
       (f.oid = ANY(expected.ids) AND (NOT f.prosecdef OR f.proowner <> o.oid OR
         has_function_privilege(f.oid,'EXECUTE WITH GRANT OPTION') OR
         f.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, pg_temp'])))) AS ok
    FROM pg_roles r CROSS JOIN pg_roles o CROSS JOIN pg_namespace n CROSS JOIN expected
    WHERE r.rolname=current_user AND o.rolname='studio_notes_owner' AND n.nspname='sticky_notes'`;
  if (row?.ok !== true) throw Error("Unverified Notes session");
}
