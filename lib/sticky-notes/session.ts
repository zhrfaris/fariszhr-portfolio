import "server-only";
import type { Query } from "./native";
import type { Target } from "./config";

// Check the actual connection on every transaction, including pooled sessions.
export async function verify(tx: Query, target: Target) {
  await tx`SET LOCAL search_path = pg_catalog, pg_temp`;
  await tx`SET LOCAL statement_timeout = 5000`;
  await tx`SET LOCAL lock_timeout = 3000`;
  // TLS and mandatory binding are verified by libpq against the direct host.
  // A proxy's server-side pg_stat_ssl row describes a different connection.
  const local = target.kind === "local";
  const [row] = await tx`SELECT (CASE WHEN ${local}::boolean THEN
      inet_server_addr() IS NULL AND current_setting('cluster_name') = 'studio_local'
    ELSE current_setting('neon.branch_id', true) = ${local ? "" : target.branch}
      AND current_setting('neon.endpoint_id', true) = ${local ? "" : target.endpoint}
      AND current_setting('server_version_num')::int / 10000 = 18
      AND current_setting('server_encoding') = 'UTF8'
      AND coalesce(nullif(current_setting('neon.project_id', true), ''), 'super-heart-28892278') = 'super-heart-28892278'
    END) AND current_database() = 'studio_notes'
    AND current_user = 'studio_notes_runtime' AND session_user = current_user
    AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
    AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
    AND NOT has_database_privilege(current_database(), 'CREATE,TEMP')
    AND NOT has_schema_privilege('sticky_notes','CREATE')
    AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace='sticky_notes'::regnamespace
      AND relkind IN ('r','v') AND (has_any_column_privilege(oid,'SELECT,INSERT,UPDATE,REFERENCES')
        OR has_table_privilege(oid,'DELETE,TRUNCATE,TRIGGER')))
    AND NOT EXISTS (SELECT FROM pg_proc f WHERE pronamespace='sticky_notes'::regnamespace
      AND has_function_privilege(f.oid,'EXECUTE') AND
      (proname NOT IN ('lock_hall','in_window','replay','occupied','publish') OR NOT prosecdef
       OR proowner <> 'studio_notes_owner'::regrole OR
       proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, pg_temp'])) AS ok
    FROM pg_roles r WHERE rolname=current_user`;
  if (row?.ok !== true) throw Error("Unverified Notes session");
}
